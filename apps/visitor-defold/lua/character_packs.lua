-- The characters' own downloads: one pack for each body but the default bunny's, and one for each costume on each
-- body (tools/split-characters.mjs, scripts/split-liveupdate-pack.mjs). Pure Lua, like lua/pack.lua: every engine
-- call goes through M.driver (main/pack_driver.lua).
--
-- A figure says what it needs every frame it is still waiting (M.want) and is told whether that is mounted yet.
-- The work is done from main/pack.script (M.step), which outlives every room, so leaving a room in the middle of a
-- download loses nothing and two figures in the same clothes share one. Nothing here is ever given up: a download
-- that fails is tried again, further and further apart, for as long as somebody still wants it.
local M = {
  FORMAT = 1,
  AT_ONCE = 4,
  BACKOFF = { 1, 3, 8, 20, 30 }, -- seconds before each new try; the last one repeats
  STILL_WANTED = 1, -- seconds since a figure last asked
  enabled = false,
  driver = nil,
  now = 0,
  state = {}, -- pack name -> { status = idle | download | mount | ready, fails, at, asked, near }
  lists = {}, -- character -> { status, doc, fails, at }
}

function M.configure(driver, enabled)
  M.driver, M.enabled, M.now, M.state, M.lists = driver, enabled == true, 0, {}, {}
end

local function tell(line) if M.driver and M.driver.log then M.driver.log(line) end end
local function wait_for(fails) return M.BACKOFF[math.min(fails, #M.BACKOFF)] end
local function busted(url, fails) return fails > 0 and ("%s?r=%d-%d"):format(url, os.time(), fails) or url end

-- One character's packs. In a staged build a pack is a list of pieces (counted from 0), which packs share.
function M.parse(raw, engine)
  local ok, doc = pcall(M.driver.decode, raw or "")
  if not ok or type(doc) ~= "table" or doc.format ~= M.FORMAT or type(doc.packs) ~= "table" then return nil, "not a character list" end
  if doc.engine ~= engine then return nil, "list for engine " .. tostring(doc.engine) end
  for name, p in pairs(doc.packs) do
    if type(p) ~= "table" or type(p.bytes) ~= "number" or type(p.digest) ~= "string" then return nil, "bad pack " .. tostring(name) end
    if p.parts then
      p.urls = {}
      for i, at in ipairs(p.parts) do
        local file = type(doc.pieces) == "table" and doc.pieces[at + 1]
        if type(file) ~= "string" or not file:match("^immutable/raw/%x+/[%w%-]+%.bin$") then return nil, "bad piece in " .. name end
        p.urls[i] = file
      end
    elseif type(p.file) ~= "string" or not p.file:match("^packs/characters/[%w%-]+%.zip$") then return nil, "bad file for " .. name end
  end
  return doc
end

-- "ready" once `name` is mounted; "failed" while a pack that has failed is being tried again; else "loading".
-- remote: for another visitor's figure, which waits behind the player's own.
function M.want(name, remote)
  if not M.enabled then return "ready" end
  local e = M.state[name]
  if not e then
    e = { status = "idle", fails = 0, at = 0, near = -math.huge }
    M.state[name] = e
  end
  if e.status == "ready" then return "ready" end
  e.asked = M.now
  if not remote then e.near = M.now end
  local list = M.lists[name:match("^%a+")]
  return (e.fails > 0 or (list and list.fails > 0 and not list.doc)) and "failed" or "loading"
end

function M.busy()
  for _, e in pairs(M.state) do if e.status == "download" or e.status == "mount" then return true end end
  return false
end

local function failed(name, e, why)
  e.status, e.fails = "idle", e.fails + 1
  e.at = M.now + wait_for(e.fails)
  tell(("TM_CHARACTER fail %s %s"):format(name, tostring(why)))
end

-- The character's list, asking for it when it is not here yet.
local function list_for(kind)
  local list = M.lists[kind]
  if not list then
    list = { status = "idle", fails = 0, at = 0 }
    M.lists[kind] = list
  end
  if list.doc or list.status == "loading" or M.now < list.at then return list.doc end
  list.status = "loading"
  M.driver.fetch_manifest(busted("packs/characters-" .. kind .. ".json", list.fails), function(raw, err)
    local doc, why
    if raw then doc, why = M.parse(raw, M.driver.engine_version()) end
    list.status, list.doc = "idle", doc
    if doc then list.fails = 0 return end
    list.fails = list.fails + 1
    list.at = M.now + wait_for(list.fails)
    tell(("TM_CHARACTER fail list %s %s"):format(kind, tostring(why or err)))
  end)
  return list.doc
end

local function whole(p, path)
  local n, hex = M.driver.digest_file(path)
  return n == p.bytes and type(hex) == "string" and p.digest:lower() == "murmur2a64-nul1:" .. hex:lower()
end

local function mount(name, e, path)
  e.status = "mount"
  M.driver.mount("character-" .. name, path, function(ok)
    if e.status ~= "mount" then return end
    if not ok then return failed(name, e, "mount") end
    e.status = "ready"
    tell("TM_CHARACTER ready " .. name)
  end)
end

local function start(name, e, p)
  local path = M.driver.save_path("character-" .. name)
  if M.driver.exists(path) then
    if whole(p, path) then return mount(name, e, path) end
    M.driver.remove(path)
  end
  e.status = "download"
  tell(("TM_CHARACTER download %s %d"):format(name, p.bytes))
  local url
  if p.urls then
    url = {}
    for i, file in ipairs(p.urls) do url[i] = busted(file, e.fails) end
  else url = busted(p.file, e.fails) end
  M.driver.download(url, path, function() end, function(ok, err)
    if e.status ~= "download" then return end
    if ok and whole(p, path) then return mount(name, e, path) end
    M.driver.remove(path)
    -- A release may have replaced this build's packs under a page still open: read the list again too.
    local list = M.lists[name:match("^%a+")]
    if list and (ok or tostring(err):find("404", 1, true)) then list.doc, list.fails = nil, list.fails + 1 end
    failed(name, e, ok and "digest" or err)
  end, p.bytes)
end

function M.step(now)
  M.now = now
  if not M.enabled then return end
  local active, waiting = 0, {}
  for name, e in pairs(M.state) do
    if e.status == "download" or e.status == "mount" then active = active + 1
    elseif e.status == "idle" and e.asked and now - e.asked <= M.STILL_WANTED and now >= e.at then waiting[#waiting + 1] = name end
  end
  table.sort(waiting, function(a, b)
    local near_a, near_b = now - M.state[a].near <= M.STILL_WANTED, now - M.state[b].near <= M.STILL_WANTED
    if near_a ~= near_b then return near_a end
    return a < b
  end)
  for _, name in ipairs(waiting) do
    if active >= M.AT_ONCE then return end
    local e, doc = M.state[name], list_for(name:match("^%a+"))
    if doc then
      active = active + 1
      if doc.packs[name] then start(name, e, doc.packs[name]) else failed(name, e, "not in the list") end
    end
  end
end

return M

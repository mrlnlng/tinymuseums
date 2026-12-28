-- The live-update pack state machine (Line A). Pure Lua: every engine call goes through M.driver, so
-- test/pack_test.lua runs it under plain LuaJIT and main/pack_driver.lua binds http/liveupdate/io.
--
-- A pack is downloaded when its room is first entered (or fetched during the walk to its door), verified
-- against the manifest digest, mounted, and only then may main/rooms.script post async_load to the
-- room's excluded proxy. A failure keeps the visitor in the hall and offers Retry; a retry never mounts
-- the same pack twice, and every callback carries the attempt token so a late answer from an older
-- attempt changes nothing. One pack serves one or more rooms (pond alone; the atelier alone; member room and
-- studio together), and a pack mounted for one room is reused by the others.
local M = {
  FORMAT = 1,
  -- Room -> pack. Keep in step with scripts/pack-shape.mjs.
  PACKED = { pond = "pond", atelier = "atelier", personal = "rooms", studio = "rooms", landing = "landing", odyssey = "odyssey", bakery = "bakery" },
  -- Known pack names, shared with the web bundle builder.
  PACK_ORDER = { "pond", "atelier", "rooms", "odyssey", "bakery", "landing" },
  LABELS = { pond = "the pond", atelier = "the atelier", rooms = "the room", odyssey = "The Odyssey Dash", bakery = "Icing on Top", landing = "the entrance" },
  manifest_url = "packs/manifest.json",
  enabled = false,
  manifest = nil,
  manifest_status = "idle",
  manifest_token = 0,
  state = {},
  waiters = {},
  on_ready = nil,
  driver = nil,
}

local function lower(s) return type(s) == "string" and s:lower() or s end
local function tell(line) if M.driver and M.driver.log then M.driver.log(line) end end
local function label(name) return M.LABELS[name] or name end

function M.configure(driver)
  M.driver = driver
  M.enabled = driver ~= nil
end

-- Test hook: a clean machine with the same driver.
function M.reset()
  M.manifest, M.manifest_status, M.state, M.waiters, M.on_ready = nil, "idle", {}, {}, nil
  M.manifest_token = 0
end

function M.set_enabled(on) M.enabled = on == true end

-- A room name, a pack name, or nil. A manifest may rename nothing here; the mapping is the build's.
function M.pack_for(name)
  if name == nil then return nil end
  if M.PACKED[name] then return M.PACKED[name] end
  for _, pack in ipairs(M.PACK_ORDER) do if pack == name then return name end end
  return nil
end

function M.needs(room) return M.enabled and M.PACKED[room] ~= nil end

local function entry(name)
  local e = M.state[name]
  if not e then
    e = { name = name, status = "idle", received = 0, total = 0, token = 0 }
    M.state[name] = e
  end
  return e
end

-- The manifest is page data, not a Defold resource: format identifies these rules, engine must be the
-- running engine so a pack from another engine is never mounted, and each pack needs a relative file,
-- exact byte count and a digest the client can recompute.
function M.validate(doc, engine)
  if type(doc) ~= "table" then return nil, "manifest is not an object" end
  if doc.format ~= M.FORMAT then return nil, "manifest format " .. tostring(doc.format) end
  if type(engine) ~= "string" or doc.engine ~= engine then
    return nil, "manifest engine " .. tostring(doc.engine) .. " != " .. tostring(engine)
  end
  if type(doc.packs) ~= "table" then return nil, "manifest has no packs" end
  for name, p in pairs(doc.packs) do
    if type(name) ~= "string" or name == "" then return nil, "pack name" end
    if type(p) ~= "table" then return nil, "pack " .. name .. " is not an object" end
    if type(p.file) ~= "string" or p.file == "" or p.file:sub(1, 1) == "/" or p.file:find("..", 1, true) then
      return nil, "pack " .. name .. " has a bad file"
    end
    if type(p.bytes) ~= "number" or p.bytes <= 0 or p.bytes % 1 ~= 0 then
      return nil, "pack " .. name .. " has a bad size"
    end
    if type(p.digest) ~= "string" or not p.digest:match("^murmur2a64%-nul1:[0-9a-fA-F]+$") then
      return nil, "pack " .. name .. " has a bad digest"
    end
    -- The same bytes in pieces, in order (scripts/stable-pieces.mjs): optional.
    local sum = 0
    for _, part in ipairs(p.parts or {}) do
      if type(part.file) ~= "string" or not part.file:match("^immutable/raw/%x+/[%w%-]+%.bin$") or type(part.bytes) ~= "number" then
        return nil, "pack " .. name .. " has a bad part"
      end
      sum = sum + part.bytes
    end
    if p.parts and sum ~= p.bytes then return nil, "pack " .. name .. " has parts of the wrong size" end
  end
  return doc
end

function M.parse(raw, engine)
  if type(raw) ~= "string" or raw == "" then return nil, "manifest is empty" end
  if not M.driver or not M.driver.decode then return nil, "no json decoder" end
  local ok, doc = pcall(M.driver.decode, raw)
  if not ok then return nil, "manifest is not JSON" end
  return M.validate(doc, engine)
end

local function notify(name, ok, err)
  local ws = M.waiters[name] or {}
  M.waiters[name] = {}
  for _, cb in ipairs(ws) do cb(ok, err) end
end

local function hide() if M.driver and M.driver.ui_hide then M.driver.ui_hide() end end

-- A download the visitor walked away from (M.dismiss) goes on without its card.
local function progress_card(name, received, total, line)
  if entry(name).quiet or not (M.driver and M.driver.ui_progress) then return end
  M.driver.ui_progress(name, received, total, line)
end

local function finish(name, ok, err)
  local e = entry(name)
  e.status = ok and "ready" or "failed"
  e.err = ok and nil or err
  if not ok or not e.keep_ui then hide() end
  e.keep_ui = nil
  notify(name, ok, err)
  if ok then
    tell("TM_PACK ready " .. name)
    if e.retried and M.on_ready then M.on_ready(e.room or name) end
  else
    tell("TM_PACK fail " .. name .. " " .. tostring(err))
    -- Nobody is waiting to be told: the next visit asks again.
    if e.quiet then e.status = "idle"
    elseif M.driver and M.driver.ui_error then M.driver.ui_error(name, err) end
  end
  e.retried = false
end

local function fail(name, err)
  local e = entry(name)
  if e.file and M.driver and M.driver.remove then M.driver.remove(e.file) end
  finish(name, false, err)
end

function M.digest_ok(pack, hex)
  local expected = type(pack.digest) == "string" and pack.digest:match("^murmur2a64%-nul1:(%x+)$")
  return expected ~= nil and type(hex) == "string" and lower(hex) == lower(expected)
end

local function mount(name)
  local e = entry(name)
  if e.status ~= "mount" then return end
  if M.driver.mounted and M.driver.mounted(name) then
    e.status = "ready"
    return finish(name, true)
  end
  progress_card(name, e.total, e.total, "Opening " .. label(name) .. "…")
  local token = e.token
  local called = false
  local function done(ok, err)
    if called then return end
    called = true
    if e.token ~= token or e.status ~= "mount" then return end
    if ok then
      e.status = "ready"
      finish(name, true)
    else
      fail(name, err or "mount failed")
    end
  end
  local immediate = M.driver.mount(name, e.file, done)
  if immediate ~= true then done(false, "mount failed") end
end

local fetch_manifest

-- Staged assets already change URL when their bytes change. Keep the first immutable request
-- cacheable, and bypass a bad cached body on Retry. Unversioned builds still need a cache buster.
local function fingerprinted(file)
  return file and (file:match("^immutable/raw/%x+/[%w%-]+%.zip$") or file:match("^immutable/raw/%x+/[%w%-]+%.bin$"))
end

local function download_url(file, token, retry)
  if not retry and fingerprinted(file) then return file end
  return file .. (file:find("?", 1, true) and "&" or "?") .. "t=" .. tostring(os.time()) .. "-" .. tostring(token)
end

-- What to ask the driver for: the pack's address, or a list of its parts' addresses.
local function download_from(p, token, retry)
  if not p.parts then return download_url(p.file, token, retry) end
  local urls = {}
  for i, part in ipairs(p.parts) do urls[i] = download_url(part.file, token, retry) end
  return urls
end

-- Download, verify and mount one pack. Called by ensure (room waiting) and after a prefetch.
local function start(name)
  local e = entry(name)
  if e.status == "ready" or e.status == "download" or e.status == "verify" or e.status == "mount"
    or e.status == "fetch" then return end
  if not M.manifest then
    e.status = "manifest"
    progress_card(name, 0, 0, "Preparing " .. label(name) .. "…")
    fetch_manifest()
    return
  end
  local p = M.manifest.packs[name]
  if not p then return fail(name, "the pack is not in the manifest") end
  e.pack = p
  -- A mount from an earlier entry in this session is enough; never add the same pack twice.
  if M.driver.mounted and M.driver.mounted(name) then
    e.status = "ready"
    return finish(name, true)
  end
  e.file = M.driver.save_path(name)
  -- A prefetched pack is already downloaded and verified; only mount is left.
  if e.status == "fetched" then
    e.token = e.token + 1
    e.status = "mount"
    return mount(name)
  end
  e.token = e.token + 1
  local token = e.token
  -- A file left by an earlier attempt or page session is reused only when it still verifies. A valid
  -- one is the reload path: the browser's IDBFS kept the pack, so no request is made.
  if M.driver.exists(e.file) then
    local n, hex = M.driver.digest_file(e.file)
    if n == p.bytes and M.digest_ok(p, hex) then
      tell("TM_PACK reuse " .. name .. " " .. tostring(n))
      e.status = "mount"
      return mount(name)
    end
    M.driver.remove(e.file)
  end
  e.status = "download"
  e.received, e.total, e.err = 0, p.bytes, nil
  progress_card(name, 0, p.bytes, "Downloading " .. label(name) .. "…")
  tell("TM_PACK download " .. name .. " " .. tostring(p.bytes))
  local url = download_from(p, token, e.retried)
  M.driver.download(url, e.file, function(received, total)
    if e.token ~= token or e.status ~= "download" then return end
    e.received = received or e.received
    -- A chunked response reports total 0: keep the manifest size as the denominator.
    if total and total > 0 then e.total = total end
    progress_card(name, e.received, e.total, "Downloading " .. label(name) .. "…")
  end, function(ok, err)
    if e.token ~= token or e.status ~= "download" then return end
    if not ok then return fail(name, err or "download failed") end
    e.status = "verify"
    progress_card(name, p.bytes, p.bytes, "Checking the pack…")
    local n, hex = M.driver.digest_file(e.file)
    if not n then return fail(name, "could not read the pack") end
    if n ~= p.bytes then return fail(name, "digest mismatch: size " .. tostring(n) .. " != " .. tostring(p.bytes)) end
    if not M.digest_ok(p, hex) then
      return fail(name, "digest mismatch: " .. tostring(hex) .. " != " .. tostring(p.digest))
    end
    tell("TM_PACK digest " .. name .. " " .. tostring(hex))
    e.status = "mount"
    mount(name)
  end, p.bytes)
end

-- Whether a pack is using the network now: a room's real download or a background fetch (verify and
-- mount are local). Delay a door's early fetch while another room pack is already in flight.
function M.any_pending()
  if M.others_pending and M.others_pending() then return true end -- the characters' (lua/character_packs.lua)
  for _, pack in ipairs(M.PACK_ORDER) do
    local s = entry(pack).status
    if s == "fetch" or s == "download" or s == "verify" or s == "mount" then return true end
  end
  return false
end

-- Limit repeated failed background attempts. A room's own entry is not affected.
M.PREFETCH_BACKOFF = { 30, 120, 480 }
M.clock = function() return socket and socket.gettime() or os.time() end
local function prefetch_failed(e)
  e.prefetch_fails = (e.prefetch_fails or 0) + 1
  local wait = M.PREFETCH_BACKOFF[e.prefetch_fails]
  e.prefetch_at = wait and M.clock() + wait or math.huge
end

-- Fetch a pack during the walk to its door: no mount, no UI, no decode. A valid file left by an earlier
-- session is marked fetched without a request. If a room asks for the pack mid-fetch, its waiter is
-- mounted as soon as the bytes verify; otherwise the file waits on disk for the entry.
function M.prefetch(name)
  local pack = M.pack_for(name)
  if not pack or not M.enabled or not M.manifest then return false end
  local p = M.manifest.packs[pack]
  if not p then return false end
  if M.any_pending() then return false end
  local e = entry(pack)
  if e.status ~= "idle" then return false end
  e.pack, e.file = p, M.driver.save_path(pack)
  if M.driver.exists(e.file) then
    local n, hex = M.driver.digest_file(e.file)
    if n == p.bytes and M.digest_ok(p, hex) then
      e.status = "fetched"
      tell("TM_PACK reuse " .. pack .. " " .. tostring(n))
      return false
    end
    M.driver.remove(e.file)
  end
  e.token = e.token + 1
  local token = e.token
  e.status, e.received, e.total, e.err = "fetch", 0, p.bytes, nil
  tell("TM_PACK prefetch " .. pack .. " " .. tostring(p.bytes))
  local url = download_from(p, token, false)
  e.url = url
  local ok, err = pcall(M.driver.download, url, e.file, function(received, total)
    if e.token ~= token or e.status ~= "fetch" then return end
    e.received = received or e.received
    -- A chunked response reports total 0: keep the manifest size as the denominator.
    if total and total > 0 then e.total = total end
  end, function(done, why)
    if e.token ~= token or e.status ~= "fetch" then
      -- The prefetch was yielded (a viewer/painting needs the connection): the driver may still have
      -- written the final body after the cancel, so do not leave it behind for a later reuse. A late
      -- duplicate answer after a real success keeps its verified file.
      if e.token ~= token and e.status == "idle" and e.file and M.driver.remove then M.driver.remove(e.file) end
      return
    end
    e.url = nil
    -- A room may have opened while the background fetch ran: then this is that room's download, and its
    -- waiter must be told about a failure instead of waiting forever.
    local waiting = #(M.waiters[pack] or {}) > 0
    if not done then
      M.driver.remove(e.file)
      if waiting then return fail(pack, why or "download failed") end
      e.status = "idle"
      prefetch_failed(e)
      return tell("TM_PACK prefetch-fail " .. pack .. " " .. tostring(why))
    end
    local n, hex = M.driver.digest_file(e.file)
    if not n or n ~= p.bytes or not M.digest_ok(p, hex) then
      M.driver.remove(e.file)
      if waiting then return fail(pack, "digest mismatch") end
      e.status = "idle"
      prefetch_failed(e)
      return tell("TM_PACK prefetch-fail " .. pack .. " digest mismatch")
    end
    e.status = "fetched"
    tell("TM_PACK prefetched " .. pack .. " " .. tostring(n))
    if waiting then
      e.status = "mount"
      mount(pack)
    end
  end, p.bytes)
  if not ok then
    e.url = nil
    M.driver.remove(e.file)
    if #(M.waiters[pack] or {}) > 0 then return fail(pack, tostring(err)) end
    e.status = "idle"
    prefetch_failed(e)
    tell("TM_PACK prefetch-fail " .. pack .. " " .. tostring(err))
    return false
  end
  return true
end

-- Stop a background fetch because the visitor needs the connection now (the viewer is open, or its
-- painting/neighbours are still arriving). The bytes are dropped and may be requested again on entry.
-- Once a room is waiting on its pack, leave the download running.
function M.yield_prefetch(name)
  local pack = M.pack_for(name)
  if not pack then return false end
  local e = entry(pack)
  if e.status ~= "fetch" or #(M.waiters[pack] or {}) > 0 then return false end
  local url = e.url
  -- Move the state before cancelling: a cancel that answers synchronously must see a stale token, not a
  -- fetch that can still fail or finish.
  e.token = e.token + 1
  e.url, e.status, e.received, e.total = nil, "idle", 0, 0
  if url and M.driver and M.driver.cancel then pcall(M.driver.cancel, url) end
  if e.file and M.driver and M.driver.remove then M.driver.remove(e.file) end
  tell("TM_PACK prefetch-yield " .. pack)
  return true
end

-- Whether an early room download can start (manifest ready, pack untouched, not already on disk).
function M.can_prefetch(name)
  local pack = M.pack_for(name)
  if not pack or not M.enabled or not M.manifest then return false end
  if not M.manifest.packs[pack] then return false end
  if M.any_pending() then return false end
  local e = entry(pack)
  return e.status == "idle" and M.clock() >= (e.prefetch_at or 0)
end

fetch_manifest = function()
  if M.manifest_status == "loading" or M.manifest_status == "ready" then return end
  M.manifest_status = "loading"
  M.manifest_token = M.manifest_token + 1
  local token = M.manifest_token
  if not M.driver.fetch_manifest then
    M.manifest_status = "failed"
    for name, e in pairs(M.state) do if e.status == "manifest" then fail(name, "no manifest transport") end end
    return
  end
  -- Cache-bust the manifest itself: a redeployed pack must not be paired with an old cached body, and
  -- the token makes two fetches in the same second differ after a Retry.
  local url = M.manifest_url .. (M.manifest_url:find("?", 1, true) and "&" or "?") ..
    "t=" .. tostring(os.time()) .. "-" .. tostring(token)
  M.driver.fetch_manifest(url, function(raw, err)
    if not M.enabled or token ~= M.manifest_token then return end
    if not raw then
      M.manifest_status = "failed"
      for name, e in pairs(M.state) do if e.status == "manifest" then fail(name, "manifest: " .. tostring(err)) end end
      return
    end
    local doc, verr = M.parse(raw, M.driver.engine_version and M.driver.engine_version() or nil)
    if not doc then
      M.manifest_status = "failed"
      for name, e in pairs(M.state) do if e.status == "manifest" then fail(name, "manifest: " .. tostring(verr)) end end
      return
    end
    M.manifest, M.manifest_status = doc, "ready"
    tell("TM_PACK manifest")
    for name, e in pairs(M.state) do if e.status == "manifest" then start(name) end end
  end)
end

function M.init(url)
  if url then M.manifest_url = url end
  if not M.enabled then return end
  fetch_manifest()
end

-- Called when a room is about to load. cb(ok, err) may run synchronously for a base room or a mounted
-- pack; the caller must set its state before calling.
function M.ensure(room, cb, keep_ui)
  if not M.needs(room) then return cb(true) end
  local name = M.pack_for(room)
  local e = entry(name)
  e.room = room
  if e.status == "ready" then return cb(true) end
  if e.status == "failed" then return cb(false, e.err) end
  M.waiters[name] = M.waiters[name] or {}
  table.insert(M.waiters[name], cb)
  e.keep_ui, e.quiet = keep_ui, nil
  if e.status == "download" then
    progress_card(name, e.received, e.total, "Downloading " .. label(name) .. "…")
  end
  -- A background fetch is not restarted; its completion mounts if this waiter is still there.
  if e.status ~= "fetch" then start(name) end
end

function M.retry(room)
  -- A DOM Retry names the pack; a caller may also name the room. Keep the room that first asked, so a
  -- successful Retry re-enters it (the rooms pack serves three).
  local name = M.pack_for(room)
  if not name then return false end
  local e = entry(name)
  if e.status == "download" or e.status == "verify" or e.status == "mount" or e.status == "fetch" then return false end
  if e.file and M.driver and M.driver.remove then M.driver.remove(e.file) end
  -- A new deployment can remove the old pack URL while this page is still open.
  -- Refresh the manifest on a 404 or an integrity failure before requesting the bytes again.
  local stale = e.err and (e.err:find("digest mismatch") or e.err:find("size ")
    or (fingerprinted(e.pack and e.pack.file) and e.err:find("HTTP 404", 1, true)))
  local target = M.PACKED[room] and room or e.room
  e.room, e.status, e.err, e.retried, e.received, e.total = target, "idle", nil, true, 0, 0
  e.quiet = nil
  if M.manifest_status == "failed" or stale then
    M.manifest, M.manifest_status = nil, "idle"
  end
  if not M.manifest then
    e.status = "manifest"
    fetch_manifest()
    return true
  end
  start(name)
  return true
end

-- The card goes away and stays away, whatever is still arriving.
function M.dismiss()
  for _, e in pairs(M.state) do
    if e.status == "manifest" or e.status == "download" or e.status == "verify" or e.status == "mount" then e.quiet = true end
  end
  hide()
end

function M.status(name)
  local pack = M.pack_for(name)
  if not pack then return "idle" end
  return entry(pack).status
end

return M

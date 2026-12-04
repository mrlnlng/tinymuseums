-- The live-update pack state machine (Line A). Pure Lua: every engine call goes through M.driver, so
-- test/pack_test.lua runs it under plain LuaJIT and main/pack_driver.lua binds http/liveupdate/io.
--
-- A pack is downloaded when its room is first entered, verified against the manifest digest, mounted,
-- and only then may main/rooms.script post async_load to the room's excluded proxy. A failure keeps the
-- visitor in the hall and offers Retry; a retry never mounts the same pack twice, and every callback
-- carries the attempt token so a late answer from an older attempt changes nothing.
local M = {
  FORMAT = 1,
  -- Rooms whose proxy is excluded in the HTML5 build. Keep in step with scripts/gen-web-input.mjs.
  PACKED = { pond = true },
  manifest_url = "packs/manifest.json",
  enabled = false,
  manifest = nil,
  manifest_status = "idle",
  state = {},
  waiters = {},
  on_ready = nil,
  driver = nil,
}

local function lower(s) return type(s) == "string" and s:lower() or s end
local function tell(line) if M.driver and M.driver.log then M.driver.log(line) end end

function M.configure(driver)
  M.driver = driver
  M.enabled = driver ~= nil
end

-- Test hook: a clean machine with the same driver.
function M.reset()
  M.manifest, M.manifest_status, M.state, M.waiters, M.on_ready = nil, "idle", {}, {}, nil
end

function M.set_enabled(on) M.enabled = on == true end

function M.needs(room) return M.enabled and M.PACKED[room] == true end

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

local function finish(name, ok, err)
  local e = entry(name)
  e.status = ok and "ready" or "failed"
  e.err = ok and nil or err
  e.received, e.total = ok and (e.total or 0) or e.received, e.total
  hide()
  notify(name, ok, err)
  if ok then
    tell("TM_PACK ready " .. name)
    if e.retried and M.on_ready then M.on_ready(name) end
  else
    tell("TM_PACK fail " .. name .. " " .. tostring(err))
    if M.driver and M.driver.ui_error then M.driver.ui_error(name, err) end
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
  if M.driver.ui_progress then M.driver.ui_progress(name, e.total, e.total, "Opening…") end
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

local function start(name)
  local e = entry(name)
  if e.status == "ready" or e.status == "download" or e.status == "verify" or e.status == "mount" then return end
  if not M.manifest then
    e.status = "manifest"
    if M.driver and M.driver.ui_progress then M.driver.ui_progress(name, 0, 0, "Preparing the pond…") end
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
  e.token = e.token + 1
  local token = e.token
  -- A file left by an earlier attempt or page session is reused only when it still verifies.
  if M.driver.exists(e.file) then
    local n, hex = M.driver.digest_file(e.file)
    if n == p.bytes and M.digest_ok(p, hex) then
      e.status = "mount"
      return mount(name)
    end
    M.driver.remove(e.file)
  end
  e.status = "download"
  e.received, e.total, e.err = 0, p.bytes, nil
  if M.driver.ui_progress then M.driver.ui_progress(name, 0, p.bytes, "Downloading the pond…") end
  tell("TM_PACK download " .. name .. " " .. tostring(p.bytes))
  -- Bust an HTTP cache on every attempt so a retry/redeploy fetches the bytes the manifest names.
  local url = p.file .. (p.file:find("?", 1, true) and "&" or "?") .. "t=" .. tostring(os.time()) .. "-" .. tostring(token)
  M.driver.download(url, e.file, function(received, total)
    if e.token ~= token or e.status ~= "download" then return end
    e.received = received or e.received
    e.total = total or e.total
    if M.driver.ui_progress then M.driver.ui_progress(name, e.received, e.total, "Downloading the pond…") end
  end, function(ok, err)
    if e.token ~= token or e.status ~= "download" then return end
    if not ok then return fail(name, err or "download failed") end
    e.status = "verify"
    if M.driver.ui_progress then M.driver.ui_progress(name, p.bytes, p.bytes, "Checking the pack…") end
    local n, hex = M.driver.digest_file(e.file)
    if not n then return fail(name, "could not read the pack") end
    if n ~= p.bytes then return fail(name, "digest mismatch: size " .. tostring(n) .. " != " .. tostring(p.bytes)) end
    if not M.digest_ok(p, hex) then
      return fail(name, "digest mismatch: " .. tostring(hex) .. " != " .. tostring(p.digest))
    end
    tell("TM_PACK digest " .. name .. " " .. tostring(hex))
    e.status = "mount"
    mount(name)
  end)
end

fetch_manifest = function()
  if M.manifest_status == "loading" or M.manifest_status == "ready" then return end
  M.manifest_status = "loading"
  if not M.driver.fetch_manifest then
    M.manifest_status = "failed"
    for name, e in pairs(M.state) do if e.status == "manifest" then fail(name, "no manifest transport") end end
    return
  end
  M.driver.fetch_manifest(M.manifest_url, function(raw, err)
    if not M.enabled then return end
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
function M.ensure(name, cb)
  if not M.needs(name) then return cb(true) end
  local e = entry(name)
  if e.status == "ready" then return cb(true) end
  if e.status == "failed" then return cb(false, e.err) end
  M.waiters[name] = M.waiters[name] or {}
  table.insert(M.waiters[name], cb)
  if e.status == "download" and M.driver.ui_progress then
    M.driver.ui_progress(name, e.received, e.total, "Downloading the pond…")
  end
  start(name)
end

function M.retry(name)
  if not M.needs(name) then return false end
  local e = entry(name)
  if e.status == "download" or e.status == "verify" or e.status == "mount" then return false end
  if e.file and M.driver and M.driver.remove then M.driver.remove(e.file) end
  e.status, e.err, e.retried, e.received, e.total = "idle", nil, true, 0, 0
  if M.manifest_status == "failed" then M.manifest_status = "idle" end
  if not M.manifest then
    e.status = "manifest"
    fetch_manifest()
    return true
  end
  start(name)
  return true
end

function M.dismiss() hide() end

function M.status(name) return entry(name).status end

return M

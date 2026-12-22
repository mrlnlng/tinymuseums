-- lua/pack.lua without an engine: manifest parsing, the digest/size check, retry, and the attempt
-- token that makes a late answer from an older download/mount change nothing.
package.path = "./?.lua;" .. package.path
local Pack = require "lua.pack"

local ENGINE = "1.14.1"
local body = "pack-bytes"
local good = {
  format = 1,
  engine = ENGINE,
  packs = {
    pond = { file = "packs/pond.zip", bytes = #body, digest = "murmur2a64-nul1:abcd" },
  },
}

local function fake(overrides)
  local f = {
    files = {},
    mounts = {},
    downloads = 0,
    mounts_done = 0,
    errors = 0,
    progress = {},
    document = good,
    mounted_names = {},
  }
  f.decode = function(raw) if raw == "raw" then return f.document end error("not json") end
  f.engine_version = function() return ENGINE end
  f.excluded = function() return true end
  f.fetch_manifest = function(url, cb) f.manifest_cb = cb end
  f.save_path = function(name) return name .. ".zip" end
  f.exists = function(path) return f.files[path] ~= nil end
  f.remove = function(path) f.files[path] = nil end
  f.digest_file = function(path)
    if not f.files[path] then return nil, nil end
    return #f.files[path], f.digest or "abcd"
  end
  f.download = function(url, path, progress, cb, bytes)
    f.downloads = f.downloads + 1
    f.download_bytes = bytes
    f.download_url, f.download_path, f.progress_cb, f.download_cb = url, path, progress, cb
  end
  f.mounted = function(name) return f.mounts[name] == true end
  f.mount = function(name, path, cb)
    f.mounts_done = f.mounts_done + 1
    f.mount_path = path
    f.mounts[name] = true
    f.mount_cb = cb
    if f.sync_mount ~= false then cb(true) end
    return true
  end
  f.ui_progress = function(name, received, total, label) table.insert(f.progress, { received, total, label }) end
  f.ui_error = function(name, err) f.errors = f.errors + 1; f.error = err end
  f.ui_hide = function() f.hidden = (f.hidden or 0) + 1 end
  f.log = function(line) f.last_log = line end
  for k, v in pairs(overrides or {}) do f[k] = v end
  return f
end

local function ready(driver)
  Pack.reset()
  Pack.configure(driver)
  Pack.set_enabled(true)
  Pack.manifest, Pack.manifest_status = good, "ready"
end

test("manifest parses and validates", function()
  local d = fake()
  Pack.configure(d)
  local doc, err = Pack.parse("raw", ENGINE)
  assert(doc, err)
  eq(doc.packs.pond.bytes, #body)
  eq(doc, good)
end)

test("manifest rejects the wrong format, engine, file, size or digest", function()
  local d = fake()
  Pack.configure(d)
  local function bad(mut)
    local copy = { format = good.format, engine = good.engine, packs = { pond = { file = good.packs.pond.file,
      bytes = good.packs.pond.bytes, digest = good.packs.pond.digest } } }
    mut(copy)
    local doc, err = Pack.validate(copy, ENGINE)
    ok(not doc, "accepted: " .. tostring(err))
    ok(err and err ~= "", "no reason")
  end
  bad(function(m) m.format = 2 end)
  bad(function(m) m.engine = "1.14.0" end)
  bad(function(m) m.packs = nil end)
  bad(function(m) m.packs.pond.file = "/packs/pond.zip" end)
  bad(function(m) m.packs.pond.file = "packs/../pond.zip" end)
  bad(function(m) m.packs.pond.bytes = 0 end)
  bad(function(m) m.packs.pond.bytes = 1.5 end)
  bad(function(m) m.packs.pond.digest = "sha256:abcd" end)
  bad(function(m) m.packs.pond.digest = "murmur2a64-nul1:xyz" end)
end)

test("manifest JSON errors are reported, not thrown", function()
  local d = fake()
  Pack.configure(d)
  local doc, err = Pack.parse("not-json", ENGINE)
  ok(not doc); ok(err:find("JSON") ~= nil, err)
  doc, err = Pack.parse("", ENGINE)
  ok(not doc); eq(err, "manifest is empty")
end)

test("download verifies the digest and mounts once", function()
  local d = fake()
  ready(d)
  local calls = {}
  Pack.ensure("pond", function(ok, err) table.insert(calls, { ok, err }) end)
  eq(d.downloads, 1)
  ok(d.download_url:match("^packs/pond%.zip%?t=") ~= nil, d.download_url)
  eq(Pack.status("pond"), "download")
  d.progress_cb(4, #body)
  eq(Pack.status("pond"), "download")
  d.files[d.download_path] = body
  d.download_cb(true)
  eq(Pack.status("pond"), "ready")
  eq(d.mounts_done, 1)
  eq(d.mount_path, d.download_path)
  eq(#calls, 1); eq(calls[1][1], true)
  Pack.ensure("pond", function(ok) table.insert(calls, { ok }) end)
  eq(d.mounts_done, 1, "a second ensure must not mount again")
end)

test("digest mismatch fails, removes the file and offers Retry", function()
  local d = fake()
  ready(d)
  local calls = {}
  Pack.ensure("pond", function(ok, err) calls[#calls + 1] = { ok, err } end)
  d.files[d.download_path] = body
  d.digest = "dead"
  d.download_cb(true)
  eq(Pack.status("pond"), "failed")
  eq(calls[1][1], false)
  ok(calls[1][2]:find("digest mismatch") ~= nil, calls[1][2])
  eq(d.files[d.download_path], nil, "a bad file is removed")
  eq(d.mounts_done, 0)
  eq(d.errors, 1)
end)

test("size mismatch fails before the digest", function()
  local d = fake()
  ready(d)
  local calls = {}
  Pack.ensure("pond", function(ok, err) calls[#calls + 1] = { ok, err } end)
  d.files[d.download_path] = body .. "x"
  d.download_cb(true)
  eq(Pack.status("pond"), "failed")
  ok(calls[1][2]:find("size") ~= nil, calls[1][2])
end)

test("download failure falls back and Retry downloads again", function()
  local d = fake()
  ready(d)
  local calls = {}
  Pack.ensure("pond", function(ok, err) calls[#calls + 1] = { ok, err } end)
  eq(d.downloads, 1)
  d.download_cb(false, "HTTP 404")
  eq(Pack.status("pond"), "failed")
  eq(calls[1][1], false)
  local retried = {}
  Pack.on_ready = function(name) retried[#retried + 1] = name end
  eq(Pack.retry("pond"), true)
  eq(d.downloads, 2)
  d.files[d.download_path] = body
  d.download_cb(true)
  eq(Pack.status("pond"), "ready")
  eq(#retried, 1); eq(retried[1], "pond")
end)

test("a fingerprinted pack uses its cached URL and refreshes the manifest on a 404", function()
  local first = "immutable/raw/" .. string.rep("a", 64) .. "/pond.zip"
  local next = "immutable/raw/" .. string.rep("b", 64) .. "/pond.zip"
  local d = fake()
  ready(d)
  local function manifest(file)
    return { format = 1, engine = ENGINE, packs = {
      pond = { file = file, bytes = #body, digest = good.packs.pond.digest },
    } }
  end
  Pack.manifest = manifest(first)
  Pack.ensure("pond", function() end)
  eq(d.download_url, first)
  d.download_cb(false, "HTTP 404")
  eq(Pack.retry("pond"), true)
  eq(d.downloads, 1)
  d.document = manifest(next)
  d.manifest_cb("raw")
  ok(d.download_url:sub(1, #next + 3) == next .. "?t=", d.download_url)
  d.files[d.download_path] = body
  d.download_cb(true)
  eq(Pack.status("pond"), "ready")
end)

test("a late answer from an older attempt changes nothing", function()
  local d = fake()
  ready(d)
  Pack.ensure("pond", function() end)
  local first = d.download_cb
  first(false, "HTTP 500")
  eq(Pack.status("pond"), "failed")
  Pack.retry("pond")
  local second = d.download_cb
  ok(first ~= second, "retry must start a new request")
  -- The old download's success arrives after the retry started: it must not mount or finish.
  d.files[d.download_path] = body
  first(true)
  eq(d.mounts_done, 0)
  eq(Pack.status("pond"), "download")
  -- The current attempt still can.
  second(true)
  eq(d.mounts_done, 1)
  eq(Pack.status("pond"), "ready")
end)

test("a late mount result from an older attempt changes nothing", function()
  local d = fake()
  d.sync_mount = false
  ready(d)
  Pack.ensure("pond", function() end)
  d.files[d.download_path] = body
  d.download_cb(true)
  eq(Pack.status("pond"), "mount")
  local old = d.mount_cb
  -- A second entry while mounting waits; no second mount is issued.
  Pack.ensure("pond", function() end)
  eq(d.mounts_done, 1)
  old(false)
  eq(Pack.status("pond"), "failed")
  old(true) -- late duplicate of the same mount
  eq(Pack.status("pond"), "failed")
end)

test("an already mounted pack mounts no second time", function()
  local d = fake()
  ready(d)
  d.mounts.pond = true
  local ok
  Pack.ensure("pond", function(v) ok = v end)
  eq(ok, true)
  eq(d.downloads, 0)
  eq(d.mounts_done, 0)
  eq(Pack.status("pond"), "ready")
end)

test("an existing verified file is reused without a download", function()
  local d = fake()
  ready(d)
  d.files["pond.zip"] = body
  local ok
  Pack.ensure("pond", function(v) ok = v end)
  eq(ok, true)
  eq(d.downloads, 0)
  eq(d.mounts_done, 1)
end)

test("an existing stale file is removed and downloaded again", function()
  local d = fake()
  ready(d)
  d.files["pond.zip"] = body
  d.digest = "dead"
  Pack.ensure("pond", function() end)
  eq(d.files["pond.zip"], nil)
  eq(d.downloads, 1)
end)

test("a manifest failure fails the entry; Retry refetches it", function()
  local d = fake()
  Pack.reset(); Pack.configure(d); Pack.set_enabled(true)
  local calls = {}
  Pack.ensure("pond", function(ok, err) calls[#calls + 1] = { ok, err } end)
  eq(Pack.manifest_status, "loading")
  d.manifest_cb(nil, "HTTP 500")
  eq(Pack.status("pond"), "failed")
  ok(calls[1][2]:find("manifest") ~= nil, calls[1][2])
  eq(Pack.retry("pond"), true)
  eq(Pack.manifest_status, "loading")
  d.manifest_cb("raw")
  eq(Pack.manifest_status, "ready")
  eq(d.downloads, 1)
end)

test("a base room never touches the pack machine", function()
  local d = fake()
  Pack.reset(); Pack.configure(d); Pack.set_enabled(true)
  local ok
  Pack.ensure("hall", function(v) ok = v end)
  eq(ok, true)
  eq(Pack.status("hall"), "idle")
  eq(d.downloads, 0)
end)

test("nothing happens when the build has no excluded files", function()
  local d = fake()
  Pack.reset(); Pack.configure(d); Pack.set_enabled(false)
  local ok
  Pack.ensure("pond", function(v) ok = v end)
  eq(ok, true)
  eq(Pack.status("pond"), "idle")
  eq(d.downloads, 0)
end)

-- The rooms pack serves two rooms (the atelier has its own): one download, one mount, and every
-- waiting room is released.
local rooms = {
  format = 1,
  engine = ENGINE,
  packs = {
    pond = { file = "packs/pond.zip", bytes = #body, digest = "murmur2a64-nul1:abcd" },
    atelier = { file = "packs/atelier.zip", bytes = #body, digest = "murmur2a64-nul1:abcd" },
    rooms = { file = "packs/rooms.zip", bytes = #body, digest = "murmur2a64-nul1:abcd" },
  },
}

local function two(d)
  Pack.reset()
  Pack.configure(d)
  Pack.set_enabled(true)
  Pack.manifest, Pack.manifest_status = rooms, "ready"
end

test("one rooms pack is downloaded and mounted once for the studio and the member room", function()
  local d = fake()
  two(d)
  local calls = {}
  Pack.ensure("studio", function(ok) calls[#calls + 1] = { "studio", ok } end)
  Pack.ensure("personal", function(ok) calls[#calls + 1] = { "personal", ok } end)
  eq(d.downloads, 1, "one download for the shared pack")
  eq(d.download_path, "rooms.zip")
  d.files[d.download_path] = body
  d.download_cb(true)
  eq(d.mounts_done, 1, "one mount for the shared pack")
  eq(Pack.status("studio"), "ready")
  eq(Pack.status("personal"), "ready")
  eq(Pack.status("atelier"), "idle", "the atelier's own pack is not downloaded with it")
  eq(#calls, 2)
  for _, c in ipairs(calls) do eq(c[2], true) end
end)

test("prefetch downloads and verifies without mounting, then the entry mounts it", function()
  local d = fake()
  two(d)
  eq(Pack.prefetch("pond"), true)
  eq(Pack.status("pond"), "fetch")
  eq(d.mounts_done, 0, "prefetch never mounts")
  eq(d.errors, 0)
  d.files[d.download_path] = body
  d.download_cb(true)
  eq(Pack.status("pond"), "fetched")
  eq(d.mounts_done, 0, "a verified prefetch stays unmounted")
  local ok
  Pack.ensure("pond", function(v) ok = v end)
  eq(ok, true)
  eq(d.downloads, 1, "the entry does not download again")
  eq(d.mounts_done, 1, "the entry mounts")
end)

test("a room opened during a prefetch waits for it and then mounts, with no second download", function()
  local d = fake()
  two(d)
  Pack.prefetch("pond")
  local ok
  Pack.ensure("pond", function(v) ok = v end)
  eq(d.downloads, 1)
  eq(Pack.status("pond"), "fetch")
  d.files[d.download_path] = body
  d.download_cb(true)
  eq(ok, true)
  eq(d.mounts_done, 1)
  eq(Pack.status("pond"), "ready")
end)

test("a failed prefetch is silent and leaves the pack idle for a later entry", function()
  local d = fake()
  two(d)
  Pack.prefetch("pond")
  d.download_cb(false, "HTTP 500")
  eq(Pack.status("pond"), "idle")
  eq(d.errors, 0, "a background failure shows no overlay")
  eq(d.files["pond.zip"], nil, "the bad file is removed")
end)

test("a failed prefetch backs off and stops after its last try; a room's entry still downloads", function()
  local d = fake()
  two(d)
  local now = 1000
  local clock = Pack.clock
  Pack.clock = function() return now end
  Pack.prefetch("pond")
  eq(d.download_bytes, Pack.manifest.packs.pond.bytes, "the driver sizes its timeout from the pack")
  d.download_cb(false, "HTTP 0")
  eq(Pack.can_prefetch("pond"), false, "no restart straight away")
  now = now + Pack.PREFETCH_BACKOFF[1]
  eq(Pack.can_prefetch("pond"), true)
  for i = 2, #Pack.PREFETCH_BACKOFF + 1 do
    Pack.prefetch("pond"); d.download_cb(false, "HTTP 0")
    now = now + (Pack.PREFETCH_BACKOFF[i] or 1e6)
  end
  eq(Pack.can_prefetch("pond"), false, "a link that cannot carry it is not asked again this visit")
  local before = d.downloads
  Pack.ensure("pond", function() end)
  eq(d.downloads, before + 1, "the room's own entry is never held back")
  Pack.clock = clock
end)

test("a prefetch yields to the viewer, drops its bytes and downloads again later", function()
  local d = fake()
  two(d)
  Pack.prefetch("pond")
  local url = d.download_url
  local cancelled
  d.cancel = function(u) cancelled = u end
  eq(Pack.yield_prefetch("pond"), true)
  eq(cancelled, url, "the in-flight request is cancelled")
  eq(Pack.status("pond"), "idle")
  eq(d.files["pond.zip"], nil, "the partial file is dropped, not reused")
  eq(d.errors, 0, "yielding is not a failure")
  -- A late answer from the cancelled attempt must not revive it (its body may still land).
  d.files[d.download_path] = body
  d.download_cb(true)
  eq(Pack.status("pond"), "idle")
  eq(d.files["pond.zip"], nil, "a late body is removed")
  eq(Pack.prefetch("pond"), true)
  eq(d.downloads, 2, "the next idle window downloads again")
end)

test("the idle prefetcher downloads one pack at a time, pond first", function()
  local d = fake()
  two(d)
  eq(Pack.can_prefetch("pond"), true)
  eq(Pack.prefetch("pond"), true)
  eq(Pack.any_pending(), true)
  eq(Pack.can_prefetch("rooms"), false, "the rooms pack waits for the pond")
  eq(Pack.prefetch("rooms"), false, "a second prefetch does not start beside it")
  eq(d.downloads, 1)
  d.files[d.download_path] = body
  d.download_cb(true)
  eq(Pack.status("pond"), "fetched")
  eq(Pack.any_pending(), false)
  eq(Pack.can_prefetch("rooms"), true)
  eq(Pack.prefetch("rooms"), true, "the rooms pack starts once the pond has landed")
  eq(d.downloads, 2)
end)

test("a prefetched valid file is reused by the entry without a request", function()
  local d = fake()
  two(d)
  d.files["pond.zip"] = body
  eq(Pack.prefetch("pond"), false)
  eq(Pack.status("pond"), "fetched")
  local ok
  Pack.ensure("pond", function(v) ok = v end)
  eq(ok, true)
  eq(d.downloads, 0)
  eq(d.mounts_done, 1)
end)

test("Retry by pack name re-enters the room that first asked", function()
  local d = fake()
  two(d)
  local ready_room
  Pack.on_ready = function(room) ready_room = room end
  Pack.ensure("studio", function() end)
  d.download_cb(false, "HTTP 404")
  eq(Pack.status("studio"), "failed")
  eq(Pack.retry("rooms"), true)
  d.files[d.download_path] = body
  d.download_cb(true)
  eq(Pack.status("rooms"), "ready")
  eq(ready_room, "studio")
end)

test("Retry after a digest mismatch drops the manifest and fetches it again", function()
  local d = fake()
  two(d)
  Pack.ensure("pond", function() end)
  d.digest = "dead"
  d.files[d.download_path] = body
  d.download_cb(true)
  eq(Pack.status("pond"), "failed")
  d.digest = "abcd"
  Pack.manifest, Pack.manifest_status = rooms, "ready"
  d.document = rooms
  eq(Pack.retry("pond"), true)
  eq(Pack.manifest_status, "loading")
  eq(Pack.manifest, nil, "the stale manifest body is dropped")
  d.manifest_cb("raw")
  eq(Pack.manifest_status, "ready")
  eq(d.downloads, 2, "the fresh manifest's pack is downloaded again")
end)

test("an existing verified rooms file is reused after a reload", function()
  local d = fake()
  two(d)
  d.logs = {}
  d.log = function(line) d.logs[#d.logs + 1] = line; d.last_log = line end
  d.files["rooms.zip"] = body
  local loaded
  Pack.ensure("personal", function(v) loaded = v end)
  eq(loaded, true)
  eq(d.downloads, 0)
  eq(d.mounts_done, 1)
  local reused = false
  for _, line in ipairs(d.logs) do if line:find("TM_PACK reuse rooms") then reused = true end end
  ok(reused, table.concat(d.logs, " | "))
end)

test("a prefetch that fails after a room opened tells that room's waiter", function()
  local d = fake()
  two(d)
  Pack.prefetch("pond")
  local loaded, why
  Pack.ensure("pond", function(v, e) loaded, why = v, e end)
  eq(Pack.status("pond"), "fetch", "the entry joins the running prefetch")
  d.download_cb(false, "HTTP 500")
  eq(loaded, false)
  ok(why and why:find("500") ~= nil, tostring(why))
  eq(Pack.status("pond"), "failed")
  eq(d.errors, 1, "the failure is shown because a room asked for it")
end)

test("a prefetch with a bad digest after a room opened tells that room's waiter", function()
  local d = fake()
  two(d)
  Pack.prefetch("pond")
  local loaded
  Pack.ensure("pond", function(v) loaded = v end)
  d.files[d.download_path] = body
  d.digest = "dead"
  d.download_cb(true)
  eq(loaded, false)
  eq(Pack.status("pond"), "failed")
end)

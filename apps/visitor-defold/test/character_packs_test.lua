-- lua/character_packs.lua without an engine: sharing, order, retry and lists that cannot be used.
package.path = "./?.lua;" .. package.path
local Packs = require "lua.character_packs"

local ENGINE = "1.14.1"
local D, list -- the driver's record, and the list it answers with

local function fresh(enabled)
  D = { lists = {}, downloads = {}, files = {}, log = {} }
  list = { format = 1, engine = ENGINE, packs = {} }
  for _, name in ipairs({ "cat", "cat-tutu", "cat-kiki", "cat-a", "cat-b", "cat-c" }) do
    list.packs[name] = { file = "packs/characters/" .. name .. ".zip", bytes = 4, digest = "murmur2a64-nul1:abcd" }
  end
  Packs.configure({
    decode = function(raw) assert(raw == "raw", "not json") return list end,
    engine_version = function() return ENGINE end,
    fetch_manifest = function(url, cb) D.lists[#D.lists + 1] = { url = url, cb = cb } end,
    save_path = function(name) return name end,
    exists = function(path) return D.files[path] ~= nil end,
    remove = function(path) D.files[path] = nil end,
    digest_file = function(path) local f = D.files[path] return f and #f, f and "ABCD" end,
    download = function(url, path, _, cb) D.downloads[#D.downloads + 1] = { url = url, name = path:sub(11), done = function(body, err) D.files[path] = body cb(body ~= nil, err) end } end,
    mount = function(_, _, cb) cb(D.mount_fails ~= true) end,
    log = function(line) D.log[#D.log + 1] = line end,
  }, enabled ~= false)
end
local function names() local out = {} for i, d in ipairs(D.downloads) do out[i] = d.name end return table.concat(out, " ") end
local function ask(now, ...) Packs.now = now for _, n in ipairs({ ... }) do Packs.want(n) end Packs.step(now) end

test("character packs queue, retry and validate downloads", function()
  -- A build with everything inside it has nothing to wait for.
  fresh(false)
  assert(Packs.want("cat") == "ready" and #D.lists == 0)

  -- Two figures in the same clothes share one download; the list is asked for once.
  fresh()
  assert(Packs.want("cat") == "loading" and Packs.want("cat") == "loading")
  Packs.step(0); ask(0.1, "cat", "cat-tutu")
  assert(#D.lists == 1 and D.lists[1].url == "packs/characters-cat.json")
  D.lists[1].cb("raw")
  ask(0.2, "cat", "cat-tutu"); ask(0.3, "cat", "cat-tutu")
  assert(names() == "cat cat-tutu", names())
  assert(Packs.busy())
  D.downloads[1].done("body")
  assert(Packs.want("cat") == "ready" and Packs.want("cat-tutu") == "loading")

  -- The player's own before other visitors', four at a time.
  fresh()
  ask(0, "cat"); D.lists[1].cb("raw")
  Packs.step(5) -- nobody asked for the last second and more
  assert(names() == "", "a pack nobody wants any more is not fetched")
  fresh()
  ask(0, "cat"); D.lists[1].cb("raw"); Packs.now = 5
  for _, n in ipairs({ "cat-a", "cat-b", "cat-c" }) do Packs.want(n, true) end
  Packs.want("cat-tutu"); Packs.want("cat-kiki")
  Packs.step(5)
  assert(names() == "cat-kiki cat-tutu cat-a cat-b", names())

  -- A failed download says so, waits, and tries again under a new address; it never stops trying.
  fresh()
  ask(0, "cat"); D.lists[1].cb("raw"); ask(0.1, "cat")
  D.downloads[1].done(nil, "503")
  assert(Packs.want("cat") == "failed")
  ask(0.5, "cat"); assert(#D.downloads == 1, "too soon")
  ask(1.2, "cat"); assert(#D.downloads == 2 and D.downloads[2].url:find("?r=", 1, true))
  D.downloads[2].done("wrong size")
  assert(D.files["character-cat"] == nil, "a broken file is thrown away")
  -- The bytes were not this list's, so the list is read again before the next try.
  ask(5, "cat"); assert(#D.lists == 2 and #D.downloads == 2)
  D.lists[2].cb("raw")
  local at = 5
  for try = 3, 10 do
    at = at + 31; ask(at, "cat")
    assert(#D.downloads == try, #D.downloads)
    D.downloads[try].done(nil, "503")
  end
  at = at + 31; ask(at, "cat"); D.downloads[11].done("body")
  assert(Packs.want("cat") == "ready")

  -- A pack a release has replaced (404): the list is read again.
  fresh()
  ask(0, "cat"); D.lists[1].cb("raw"); ask(0.1, "cat")
  D.downloads[1].done(nil, "HTTP 404")
  ask(9, "cat"); assert(#D.lists == 2 and D.lists[2].url:find("?r=", 1, true))

  -- A file kept from last time is used; one that will not mount is a failure like any other.
  fresh()
  D.files["character-cat"] = "kept"
  ask(0, "cat"); D.lists[1].cb("raw"); ask(0.1, "cat")
  assert(#D.downloads == 0 and Packs.want("cat") == "ready")
  fresh()
  D.mount_fails = true
  ask(0, "cat"); D.lists[1].cb("raw"); ask(0.1, "cat"); D.downloads[1].done("body")
  assert(Packs.want("cat") == "failed")

  -- Lists that must not be followed.
  fresh()
  local function refused(change)
    fresh(); change(list)
    return Packs.parse("raw", ENGINE) == nil
  end
  assert(Packs.parse("raw", ENGINE) and not Packs.parse("junk", ENGINE))
  assert(refused(function(l) l.engine = "1.0.0" end))
  assert(refused(function(l) l.format = 2 end))
  assert(refused(function(l) l.packs.cat.file = "https://elsewhere.example/cat.zip" end))
  assert(refused(function(l) l.packs.cat.file = "packs/characters/../../x.zip" end))
  assert(refused(function(l) l.packs.cat.digest = nil end))
  assert(refused(function(l) l.packs.cat.parts = { 0 }; l.pieces = { "../secret.bin" } end))
  assert(refused(function(l) l.packs.cat.parts = { 3 }; l.pieces = {} end))
  fresh(); list.packs.cat.parts = { 0 }; list.pieces = { "immutable/raw/ab12/characters-1.bin" }
  assert(Packs.parse("raw", ENGINE).packs.cat.urls[1] == "immutable/raw/ab12/characters-1.bin")
end)

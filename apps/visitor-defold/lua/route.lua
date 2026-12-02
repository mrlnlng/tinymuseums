-- The html5 player's addresses, mirroring apps/web's museum routes (H2-20/R2-6):
--   /museum                 the hall
--   /museum/r/<slug>        one member's room
--   /museum/atelier         the Costume Atelier
--   /museum/pond            the Moonlit Pond
--   /                       the landing page (only reachable from the hall here)
-- A place change after the first one is a history.pushState; the first place on load replaces the
-- entry the player was opened on, so a reload or a deep link does not add a Back step of its own.
-- A popstate has already moved the address when the room controller hears about it, so its place is
-- never pushed again (only replaced when the old query name has to become the canonical path).
--
-- The query string is the page's, not a room's: ?tm=1 and the test switches stay on every address.
-- `?room=<slug>` is the old address and still opens that room; the canonical path replaces it.
--
-- Native builds have no html5.*: every browser call below is behind `if html5` and they fall back to
-- the hall. The path/address rules are plain Lua so test/route_test.lua can run them under LuaJIT.
local M = {}

local enabled = false
local first = true
local poll_acc = 0
local pop_place = nil -- the latest Back/Forward target not yet shown; a load that is not this is stale

local function run(js)
  if not html5 then return "" end
  local ok, value = pcall(html5.run, js)
  if ok and type(value) == "string" then return value end
  return ""
end

local function decode(raw)
  if type(raw) ~= "string" or raw == "" or not json then return nil end
  local ok, value = pcall(json.decode, raw)
  return ok and value or nil
end

local function encode(value)
  if not json then return '""' end
  local ok, raw = pcall(json.encode, value)
  return ok and raw or '""'
end

local function path_of(path)
  if type(path) ~= "string" or path == "" then return "/" end
  return (path:gsub("[?#].*$", ""))
end

local function without_trailing_slash(path)
  path = path_of(path)
  if #path > 1 and path:sub(-1) == "/" then path = path:sub(1, -2) end
  return path
end

-- A room slug is the web's [a-z0-9-], as main/gui/home.gui_script already accepts for ?room=.
-- Anything outside that alphabet is not a slug and names the hall: it is rejected, never rewritten
-- into a lookalike (R-Cozy is not r-cozy, ../evil is not evil).
local function slug_of(value)
  if type(value) ~= "string" or value == "" then return nil end
  if value:match("[^a-z0-9-]") then return nil end
  return value
end

local function same_place(a, b)
  if a == b then return true end
  if type(a) ~= "table" or type(b) ~= "table" then return false end
  return a.room == b.room and (a.room ~= "personal" or a.slug == b.slug)
end

local function query_value(search, name)
  if type(search) ~= "string" or search == "" then return nil end
  search = search:gsub("^%?", "")
  for pair in search:gmatch("[^&]+") do
    local key, value = pair:match("^([^=]+)=(.*)$")
    if key == name then return value end
    if pair == name then return "" end
  end
  return nil
end

local function legacy_room(search)
  return slug_of(query_value(search, "room"))
end

-- The place a browser address names. Anything else is the hall; the first place on load replaces an
-- unknown address with /museum rather than leaving the player on a page it does not own.
function M.parse(path, search)
  path = without_trailing_slash(path)
  local slug = path:match("^/museum/r/([^/]+)$")
  if slug then
    slug = slug_of(slug)
    return slug and { room = "personal", slug = slug } or { room = "hall" }
  end
  if path == "/museum/atelier" then return { room = "atelier" } end
  if path == "/museum/pond" then return { room = "pond" } end
  if path == "/museum" then
    local room = legacy_room(search)
    return room and { room = "personal", slug = room } or { room = "hall" }
  end
  if path == "/" then return { room = "landing" } end
  return { room = "hall" }
end

-- The canonical path for a place. `slug` is the room controller's loaded slug, which is what the
-- browser address must name (Session.room_slug can already have moved on to the next request).
function M.path_for(place, slug)
  if type(place) ~= "table" then return "/museum" end
  if place.room == "personal" then
    local s = slug_of(slug or place.slug)
    return s and ("/museum/r/" .. s) or "/museum"
  end
  if place.room == "atelier" then return "/museum/atelier" end
  if place.room == "pond" then return "/museum/pond" end
  if place.room == "landing" then return "/" end
  return "/museum"
end

local function routeable(path)
  path = path_of(path)
  return path == "/museum" or path:match("^/museum/") ~= nil
end

-- The place this page was opened on: a room deep link starts there. A page outside /museum (a plain
-- bundle's "/", a test harness's /__defold/, any other host page) keeps the old behaviour: the hall,
-- and no addresses written under a page that is not the museum's.
function M.initial()
  first, poll_acc, pop_place = true, 0, nil
  if not html5 then
    enabled = false
    return { room = "hall" }
  end
  local loc = decode(run("JSON.stringify(window.__tmRoute&&window.__tmRoute.initial||null)"))
  if type(loc) ~= "table" or loc.enabled == false or not routeable(loc.path) then
    enabled = false
    return { room = "hall" }
  end
  enabled = true
  local place = M.parse(loc.path, loc.search)
  return place or { room = "hall" }
end

function M.enabled() return enabled end

local function write(path, mode)
  if not enabled then return end
  -- The page owns the query and hash; the route only names the place. The template's helper keeps
  -- ?tm=1 and the other switches and drops the old room= (R2-6's stale query).
  run("window.__tmRoute&&window.__tmRoute.write(" .. encode(path) .. "," .. encode(mode) .. ")")
end

-- The room controller has enabled a room: that is the place the address should name. `source` is "pop"
-- when the load came from a browser Back/Forward (it already moved the address, so it is never pushed,
-- only canonicalised); nil when the visitor chose the place (a door or the house). A load that finishes
-- after a Back/Forward has moved elsewhere is stale and writes nothing, so its entry cannot land on top
-- of the one the browser already moved to.
function M.entered(room, slug, source)
  if not enabled then return end
  local place = { room = room, slug = slug }
  local path = M.path_for(place, slug)
  if first then
    first = false
    write(path, "replace")
  elseif pop_place then
    -- A Back/Forward is in flight; only its own target may write (and the browser already did).
    if same_place(place, pop_place) then pop_place = nil end
  elseif source == "pop" then
    -- The poll already canonicalised this pop's address; never push it.
    if path_of(run("location.pathname")) ~= path then write(path, "replace") end
  elseif path_of(run("location.pathname")) ~= path then
    write(path, "push")
  end
end

-- The room controller dropped a pop request because its place was already shown (a Back to the same
-- room): the waiting pop is spent, so later places may push again.
function M.pop_done()
  pop_place = nil
end

-- A popstate moved the address; hand the place back to the controller. The entry is replaced, never
-- pushed, so Back/Forward stays one entry per place visited. Poll at about 10 Hz; a browser Back is
-- still under a tenth of a second behind the address bar.
function M.poll(dt)
  if not enabled or not html5 then return nil end
  poll_acc = poll_acc + (dt or 0)
  if poll_acc < 0.1 then return nil end
  poll_acc = 0
  local loc = decode(run("window.__tmRoute&&window.__tmRoute.take?window.__tmRoute.take():''"))
  if type(loc) ~= "table" then return nil end
  local place = M.parse(loc.path, loc.search) or { room = "hall" }
  pop_place = place
  local path = M.path_for(place)
  if path_of(run("location.pathname")) ~= path then write(path, "replace") end
  return place
end

-- Test seam: the plain rules without a browser.
M._slug_of = slug_of
M._query_value = query_value

return M

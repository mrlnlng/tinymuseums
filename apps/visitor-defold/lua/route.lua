-- The html5 player's addresses, mirroring apps/web's museum routes (H2-20/R2-6):
--   /museum                 the hall
--   /museum/r/<slug>        one member's room
--   /museum/atelier         the Costume Atelier
--   /museum/pond            the Moonlit Pond
--   /museum/studio          the owner's Studio (SA-02)
-- The landing page is "/" on the web, a page of its own this player cannot be reloaded into: it is not
-- an address here (entering it writes nothing, M11).
-- A place change after the first one is a history.pushState; the first place on load replaces the
-- entry the player was opened on only when its path is not canonical, so a reload or a deep link does
-- not add a Back step of its own. A popstate has already moved the address when the room controller
-- hears about it, so its place is never pushed again (only replaced when the old query name has to
-- become the canonical path).
--
-- `?from=<door>` is the door the visitor came in by, as apps/web links.ts hrefFor writes it (M9): a
-- door's address names it unless it is the room's entrance, and a hall opened with it steps out of that
-- door. The rest of the query belongs to the page: an address the player writes keeps only the harness
-- switches (?tm=1, lab=, the test switches) and drops the hash (M10; the template's write()).
-- `?room=<slug>` is the old address and still opens that room; the canonical path replaces it.
--
-- `?hallRoom=<id>` opens the hall in one of its rooms (lua/hall_arrival.lua), once: only the address the page was opened
-- with counts, and what the player writes never names it.
--
-- `?play=bakery` and `?play=odyssey` open that game over the hall (main/bakery/loader.script, main/odyssey/loader.script),
-- and /museum/pond?play=fishing the fishing view (main/pond/pond.script); an unknown name does nothing. They are the
-- links a game shares (lua/share.lua).
--
-- Native builds have no html5.*: every browser call below is behind `if html5` and they fall back to
-- the hall. The path/address rules are plain Lua so test/route_test.lua can run them under LuaJIT.
local M = {}

local enabled = false
local first = true
local poll_acc = 0
local pop_place = nil -- the latest Back/Forward target not yet shown; a load that is not this is stale
local last_place = nil -- the place entered before this one (the landing page has no address of its own)
local under_landing = nil -- the place whose entry the landing page sits on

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

-- A door id, as packages/core rooms/doors.ts allows them (/^[a-z0-9-]{1,24}$/).
local function door_of(value)
  if type(value) ~= "string" or #value < 1 or #value > 24 or value:match("[^a-z0-9-]") then return nil end
  return value
end

-- The door a visitor arrives by, mirroring packages/core DEFAULT_DOORS and links.ts linkedDoor: the
-- hall's atelier door leads to the atelier's gallery door and back. `left` is the room being left and
-- `via` is Session.from as the leaving room set it (what main/hall.script places the arrival by). The
-- pond's forest gate leads to the hall's entrance (toDoor null), so it names no door; nor does a trip
-- whose arrival this player does not place at a door (the hall into the pond: it opens at its opening).
function M.arrival(room, left, via)
  if room == "atelier" and left == "hall" then return "gallery" end
  if room == "hall" and via == "atelier" then return "atelier" end
  return nil
end

-- What main/hall.script reads from Session.from for a ?from= door: the room behind that hall door.
local HALL_DOOR_ROOM = { atelier = "atelier" }
function M.from_room(room, from)
  if room == "hall" and from then return HALL_DOOR_ROOM[from] end
  return nil
end

-- The place a browser address names. Anything else is the hall; the first place on load replaces an
-- unknown address with /museum rather than leaving the player on a page it does not own. A room page
-- (atelier, pond, hall) keeps a valid ?from= door; a member room has none on the web.
function M.parse(path, search)
  path = without_trailing_slash(path)
  local slug = path:match("^/museum/r/([^/]+)$")
  if slug then
    slug = slug_of(slug)
    return slug and { room = "personal", slug = slug } or { room = "hall" }
  end
  local from = door_of(query_value(search, "from"))
  if path == "/museum/studio" then return { room = "studio" } end
  if path == "/museum/atelier" then return { room = "atelier", from = from } end
  if path == "/museum/pond" then return { room = "pond", from = from } end
  if path == "/museum" then
    local room = legacy_room(search)
    -- A hall room's id has a door id's letters; whether the hall has such a room is its own to say.
    return room and { room = "personal", slug = room } or { room = "hall", from = from, hall_room = door_of(query_value(search, "hallRoom")) }
  end
  if path == "/" then return { room = "landing" } end
  return { room = "hall" }
end

-- The canonical address for a place: its path, and ?from=<door> when it names one. `slug` is the room
-- controller's loaded slug, which is what the browser address must name. The landing page has none.
function M.path_for(place, slug)
  if type(place) ~= "table" then return "/museum" end
  if place.room == "personal" then
    local s = slug_of(slug or place.slug)
    return s and ("/museum/r/" .. s) or "/museum"
  end
  if place.room == "landing" then return nil end
  if place.room == "studio" then return "/museum/studio" end
  local from = door_of(place.from)
  local q = from and ("?from=" .. from) or ""
  if place.room == "atelier" then return "/museum/atelier" .. q end
  if place.room == "pond" then return "/museum/pond" .. q end
  return "/museum" .. q
end

local function routeable(path)
  path = path_of(path)
  return path == "/museum" or path:match("^/museum/") ~= nil
end

-- A direct member-room address is not an entrance: only a test-hook build may open one on load (the
-- room labs and the replay harness do). `allow_rooms` is Session.hooks; a release build lands in the
-- hall and Route.entered then replaces the room URL with /museum.
local function entrance(place, allow_rooms)
  if allow_rooms == false and place and place.room == "personal" then return { room = "hall" } end
  return place
end

-- A lab page or a harness switch is not the site's front door (the labs and replay harness start where
-- they always did). `?tm=1` is the harness switch the page is opened with, and /__defold/ is the lab's
-- asset root; neither may turn a release preview into the landing page.
local function test_page(path, search)
  path = path_of(path)
  if path == "/__defold" or path:match("^/__defold/") then return true end
  return query_value(search, "tm") == "1"
end

local function site_root(path, search)
  return path_of(path) == "/" and not test_page(path, search)
end

-- The place this page was opened on. A release build opened at the site root starts on the landing
-- page (the Entrance); /museum and its sub-addresses keep their routes. A test-hook build or a lab
-- page keeps the old start (the hall, or a room from its address). A page outside /museum writes no
-- addresses; only a routed root can name the hall after the landing.
function M.initial(allow_rooms, start_landing)
  first, poll_acc, pop_place, last_place, under_landing = true, 0, nil, nil, nil
  if not html5 then
    enabled = false
    return start_landing and { room = "landing" } or { room = "hall" }
  end
  local loc = decode(run("JSON.stringify(window.__tmRoute&&window.__tmRoute.initial||null)"))
  if start_landing and type(loc) == "table" and site_root(loc.path, loc.search) then
    enabled = loc.enabled ~= false
    return { room = "landing" }
  end
  if type(loc) ~= "table" or loc.enabled == false or not routeable(loc.path) then
    enabled = false
    return { room = "hall" }
  end
  enabled = true
  return entrance(M.parse(loc.path, loc.search), allow_rooms) or { room = "hall" }
end

function M.enabled() return enabled end

-- The game an address opens, or nil: only one of ours, and only in the room it is played in.
local GAMES = { bakery = "hall", odyssey = "hall", fishing = "pond" }
function M.game_of(path, search)
  local name = query_value(search, "play")
  local room = GAMES[name]
  if not room then return nil end
  if M.parse(path, search).room == room or room == "hall" and path_of(path) == "/" and test_page(path, search) then return name end
  return nil
end

-- The game this page was opened with. M.playing is the one the address names now, still downloading or open.
function M.game()
  local loc = decode(run("JSON.stringify(window.__tmRoute&&window.__tmRoute.initial||null)"))
  M.playing = type(loc) == "table" and M.game_of(loc.path, loc.search) or nil
  return M.playing
end

local function write(path, mode)
  if not enabled then return end
  -- The route names the place and its ?from= door; the template's helper adds the harness switches
  -- the page was opened with (?tm=1 and the test switches) and nothing else (M10).
  run("window.__tmRoute&&window.__tmRoute.write(" .. encode(path) .. "," .. encode(mode) .. ")")
end

-- Names the open game in the address, or takes it out (nil), then naming the place at `path` if one is given.
function M.set_game(name, path)
  M.playing = name
  if path then write(path, "replace") end
  run("window.__tmRoute&&window.__tmRoute.play(" .. encode(name or "") .. ")")
end

-- The address as path_for writes it: the path and the ?from= door, without the page's other query.
local function here()
  return run("window.__tmRoute&&window.__tmRoute.here?window.__tmRoute.here():location.pathname")
end

-- A Back/Forward the browser has made but the 10 Hz poll has not taken yet (R6-2).
local function pop_waiting()
  return run("window.__tmRoute&&window.__tmRoute.pop?'1':''") == "1"
end

-- The room controller has enabled a room: that is the place the address should name. `source` is "pop"
-- when the load came from a browser Back/Forward (it already moved the address, so it is never pushed,
-- only canonicalised); nil when the visitor chose the place (a door or the house). `from` is the door
-- the visitor came in by (arrival above, or the ?from= the address was opened or popped with).
-- A Back/Forward that has moved the address owns it, whether the poll has taken it yet or not: a load
-- that finishes meanwhile is stale and writes nothing, so its entry cannot land on top of the one the
-- browser already moved to (and wipe Forward). That holds for the first place too.
-- The landing page writes no address, so the entry under it is still the room it was opened from. The
-- same room after it (another door, say: /museum?from=atelier -> landing -> /museum) replaces that
-- entry rather than pushing a second one that a Back would land on to show the same room again (L4).
-- Another room after the landing still pushes, so Back returns to the room before the landing.
function M.entered(room, slug, source, from)
  if not enabled then return end
  local was_first = first
  first = false
  local place = { room = room, slug = slug, from = from }
  if room == "landing" then
    if last_place and last_place.room ~= "landing" then under_landing = last_place end
  end
  local again = last_place and last_place.room == "landing" and same_place(place, under_landing)
  if room ~= "landing" then under_landing = nil end
  last_place = place
  if pop_place then
    if same_place(place, pop_place) then pop_place = nil end
    return
  end
  if pop_waiting() then return end
  local path = M.path_for(place, slug)
  if not path or here() == path then return end
  write(path, (was_first or source == "pop" or again) and "replace" or "push")
end

-- The room controller dropped a pop request because its place was already shown (a Back to the same
-- room): the waiting pop is spent, so later places may push again.
function M.pop_done()
  pop_place = nil
end

-- A popstate moved the address; hand the place back to the controller. The entry is replaced, never
-- pushed, so Back/Forward stays one entry per place visited. Poll at about 10 Hz; a browser Back is
-- still under a tenth of a second behind the address bar. A member-room entry outside a test-hook
-- build is the hall, and is replaced with /museum, so Back cannot open a room a click did not.
function M.poll(dt, allow_rooms)
  if not enabled or not html5 then return nil end
  poll_acc = poll_acc + (dt or 0)
  if poll_acc < 0.1 then return nil end
  poll_acc = 0
  local loc = decode(run("window.__tmRoute&&window.__tmRoute.take?window.__tmRoute.take():''"))
  if type(loc) ~= "table" then return nil end
  local place = entrance(M.parse(loc.path, loc.search), allow_rooms) or { room = "hall" }
  pop_place = place
  local path = M.path_for(place)
  if path and here() ~= path then write(path, "replace") end
  return place
end

-- A member-room slug, or nil: anything outside the web's [a-z0-9-] is rejected, never rewritten.
M.slug_of = slug_of

-- Whether a browser Back/Forward is waiting for the 10 Hz poll. A pack that finishes while one is
-- pending must not enter its room ahead of the address the visitor already moved to.
function M.pop_pending() return pop_waiting() end

-- The address as path_for writes it (no harness query), for callers that need to know whether the
-- visitor is still on the room they asked for after a long download.
function M.here() return here() end

-- The place the browser address names right now (the same rules as Route.poll, without consuming the
-- popstate flag). A long download that finds the address moved can hand this place to the controller.
function M.current(allow_rooms)
  if not enabled or not html5 then return nil end
  local loc = decode(run("JSON.stringify({path:location.pathname,search:location.search})"))
  if type(loc) ~= "table" then return nil end
  return entrance(M.parse(loc.path, loc.search), allow_rooms) or { room = "hall" }
end

-- Test seam: the plain rules without a browser.
M._slug_of = slug_of
M._query_value = query_value

return M

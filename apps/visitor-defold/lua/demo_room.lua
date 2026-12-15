-- The guest's demo personal room: a brand-new account's starter room that lives only on this device.
-- A guest who presses Home gets it instead of the sign-in card. The room's own code talks to it through
-- the same routes the server answers (GET api/bootstrap, GET api/rooms/<slug>, PUT draft, POST publish /
-- open / sweep), so nothing in the room has a special case: main/room/room.script routes the demo slug's
-- URLs here and everything else to the real transport. Pure: tables in, tables out, no Defold calls.
local Decorate = require "lua.decorate"
local DemoPaint = require "lua.demo_paint"
local M = {}

M.paint_ready = true -- the demo room shows the practice easel (lua/demo_paint.lua)
M.SLUG = "demo-room"
local PAT = (M.SLUG:gsub("%-", "%%-")) -- the slug as a Lua pattern
M.WIDTH = 12 -- the closet, as a new account starts

-- packages/core/src/domain/rooms.ts starterPlacements() and rooms/work.ts CLOSET_MESSES. The free junk
-- (old canvases, old paint) is not here: the server strips it too (withoutFreeMesses) and grows dust.
local function starter()
  return {
    { id = "finish-wallpaper", kind = "finish", ref = "wallpaper-plaster", zone = "wallpaper", x = 0 },
    { id = "finish-baseboard", kind = "finish", ref = "baseboard-short", zone = "baseboard", x = 0 },
    { id = "starter-hooks", kind = "prop", ref = "wall-hooks", zone = "wall", x = 3.6, y = 1.55 },
    { id = "starter-cubby", kind = "prop", ref = "cubby", zone = "floor", x = 4.6 },
    { id = "starter-bulb", kind = "prop", ref = "bare-bulb", zone = "wall", x = 6.2, y = 2.3 },
    { id = "starter-window", kind = "prop", ref = "attic-window", zone = "wall", x = 8, y = 2.25 },
    { id = "mess-peeling", kind = "mess", ref = "peeling-paper", zone = "wall", x = 6.6, y = 1.3 },
    { id = "mess-stain", kind = "mess", ref = "stain", zone = "wall", x = 4.4, y = 2.25 },
    { id = "mess-boards", kind = "mess", ref = "boards", zone = "wall", x = 11, y = 0.1 },
    { id = "mess-wall-wear", kind = "mess", ref = "wall-wear", zone = "wall", x = 6, y = 1 },
    { id = "mess-floor-wear", kind = "mess", ref = "floor-wear", zone = "floor", x = 6 },
  }
end

-- A little dust to tap, the way a room left for a while has (rooms/work.ts dustSpotsFor).
local function dust()
  return {
    { id = "dust-1", ref = "dust", zone = "floor", x = 3.2 },
    { id = "dust-2", ref = "cobweb", zone = "wall", x = 0.55, y = 3.55, flip = false },
    { id = "dust-3", ref = "dust", zone = "floor", x = 9.4 },
  }
end

function M.new()
  return { version = 1, open = false, draft = starter(), published = starter(), dust = dust(), touched = false, paint = DemoPaint.new() }
end

-- A state read back from sys.save: a table of the right shape, or nil (the caller starts fresh).
function M.restore(saved)
  if type(saved) ~= "table" or type(saved.draft) ~= "table" or type(saved.published) ~= "table" then return nil end
  local state = M.new()
  state.version = tonumber(saved.version) or 1
  state.open = saved.open == true
  state.draft, state.published = saved.draft, saved.published
  if type(saved.dust) == "table" then state.dust = saved.dust end
  state.touched = saved.touched == true
  state.paint = DemoPaint.restore(saved.paint) or state.paint
  return state
end

function M.dump(state)
  return { version = state.version, open = state.open, draft = state.draft, published = state.published,
    dust = state.dust, touched = state.touched, paint = state.paint }
end

-- True when the visitor changed anything, so there is something worth carrying into a new account.
function M.has_work(state)
  return state ~= nil and state.touched == true
end

-- True for a URL path (the part after the API base) that this module answers.
function M.owns(path)
  path = (path or ""):gsub("%?.*$", "")
  if path == "api/bootstrap" then return false end
  return path:match("^api/rooms/" .. PAT .. "$") ~= nil or path:match("^api/rooms/" .. PAT .. "/") ~= nil
end

function M.owns_bootstrap(path)
  return type(path) == "string" and path:match("^api/bootstrap%?room=" .. PAT .. "$") ~= nil
end

local function without(list, ids)
  local out = {}
  for _, item in ipairs(list) do if not ids[item.id] then out[#out + 1] = item end end
  return out
end

-- The route table. method "GET"/"PUT"/"POST", path as the room asks it, body a decoded table (or nil).
-- Returns status, response table; nil, nil when the path is none of the demo's.
function M.handle(state, method, path, body)
  path = path or ""
  if method == "GET" and M.owns_bootstrap(path) then
    return 200, { room = { slug = M.SLUG, theme = "cozy", placements = state.published, ownerName = "You",
      open = state.open, canEdit = true, width = M.WIDTH, dust = state.dust } }
  end
  local sub = path:match("^api/rooms/" .. PAT .. "(.*)$")
  if sub == nil then return nil, nil end
  if method == "GET" and sub == "" then
    return 200, { slug = M.SLUG, theme = "cozy", kind = "personal", published = state.published, canEdit = true,
      draft = state.draft, draftVersion = state.version, open = state.open, owner = true }
  end
  body = type(body) == "table" and body or {}
  if method == "PUT" and sub == "/draft" then
    if type(body.placements) ~= "table" then return 400, { error = "invalid" } end
    if body.version ~= nil and tonumber(body.version) ~= state.version then
      return 409, { error = "conflict", version = state.version, draft = state.draft }
    end
    state.draft = body.placements
    state.version = state.version + 1
    state.touched = true
    return 200, { ok = true, version = state.version }
  end
  if method == "POST" and sub == "/publish" then
    if body.version ~= nil and tonumber(body.version) ~= state.version then
      return 409, { error = "conflict", version = state.version }
    end
    state.published = state.draft
    state.touched = true
    return 200, { ok = true, publishedAt = "demo" }
  end
  if method == "POST" and sub == "/open" then
    state.open = body.open == true
    return 200, { ok = true, open = state.open }
  end
  if method == "POST" and sub == "/repair" then
    if type(body.id) ~= "string" then return 400, { error = "invalid" } end
    local function keep_repairs(list)
      local kept = {}
      for _, p in ipairs(list) do
        if p.id ~= body.id or p.kind ~= "mess" or not Decorate.isRepair(p.ref) then kept[#kept + 1] = p end
      end
      return kept
    end
    local draft, published = keep_repairs(state.draft), keep_repairs(state.published)
    if #draft ~= #state.draft or #published ~= #state.published then
      state.draft, state.published = draft, published
      state.version, state.touched = state.version + 1, true
    end
    return 200, { ok = true, version = state.version }
  end
  if method == "POST" and sub == "/sweep" then
    local ids = {}
    for _, id in ipairs(type(body.ids) == "table" and body.ids or {}) do ids[id] = true end
    state.dust = without(state.dust, ids)
    state.touched = true
    return 200, { ok = true, reward = { granted = 0 } }
  end
  return 404, { error = "not_found" }
end

-- Every item a guest may place in the demo: the starter set, and the repairs of the starting damage (the
-- room can be put right without stamps, to show what the work looks like).
function M.owned(starter_props)
  local out = {}
  for _, id in ipairs(starter_props or {}) do out[#out + 1] = id end
  for _, p in ipairs(starter()) do
    if p.kind == "mess" then out[#out + 1] = "clean:" .. p.id end
  end
  return out
end

return M

-- Ports apps/web/src/features/rooms/pond/{depth,walk,landmarks}.ts and room.ts's layout constants: the
-- pond's ground receding from the bank (depth 0) to the treeline, the walkable grass with the pond cut
-- out, and the walker that crosses it. World units, as the hall (y up, the visitor's feet at GROUND_Y).
-- No Defold calls.
local Floor = require "lua.floor"
local C = require "lua.config"

local M = {}

-- public/assets/pond/layout.json (copied; keep in step).
M.LAYOUT = {
  scene = { width = 2995, height = 2023, feet = 0.895 },
  left = { w = 0.606677796327212, overlap = 0.002671118530884808 },
  shore = { { 0.799, 0.7 }, { 0.79, 0.72 }, { 0.793, 0.74 }, { 0.808, 0.76 }, { 0.816, 0.78 }, { 0.804, 0.8 },
    { 0.77, 0.82 }, { 0.68, 0.84 }, { 0.61, 0.85 }, { 0.5, 0.854 }, { 0.39, 0.85 }, { 0.31, 0.84 }, { 0.25, 0.82 },
    { 0.23, 0.8 }, { 0.225, 0.78 }, { 0.214, 0.76 }, { 0.203, 0.74 }, { 0.225, 0.72 }, { 0.275, 0.71 },
    { 0.279, 0.69 }, { 0.3, 0.68 } },
  water_top = 0.665, -- min y of layout.water
  rippleY = 0.75,
  bridge = { x = 0.335559265442404, y = 0.32427088482451805, w = 0.38697829716193655, h = 0.2540781018289669 },
  sparkles = { x = 0.05876460767946578, y = 0.3440434997528423, w = 0.73889816360601, h = 0.2624814631735047 },
  -- The big pad is the owner's lotus lily pad (assets/pond/lily-pad.png, 318x203), centred where the
  -- flowered rug art used to float; its centre stays put as the new art's taller 318:203 aspect
  -- replaces the plain pad's 512:270.
  lily = { x = 0.5499165275459098, y = 0.668631040586712, w = 0.1959933222036728, h = 0.18522991882657613 },
  path_centre = { 0.282, 0.328, 0.4, 0.502, 0.625, 0.679, 0.592, 0.496, 0.399, 0.391, 0.563, 0.714, 0.823 },
}
local L = M.LAYOUT

-- depth.ts
M.FAR_LIFT, M.FAR_SCALE = 1.45, 0.72
local K = 1 / M.FAR_SCALE - 1
M.PROP_DEPTH = 0.5
function M.scale_at(d) return 1 / (1 + K * d) end
function M.lift_at(d) return M.FAR_LIFT * (1 - M.scale_at(d)) / (1 - M.FAR_SCALE) end
function M.depth_at_lift(lift)
  local s = 1 - lift * (1 - M.FAR_SCALE) / M.FAR_LIFT
  if s <= 0 then return math.huge end
  return (1 / s - 1) / K
end
function M.path_x(path, d)
  local t = math.min(1, math.max(0, d / M.PROP_DEPTH))
  local eased = t * t * (3 - 2 * t)
  return path.foot + (path.end_x - path.foot) * eased + path.sway * math.sin(math.pi * t)
end

-- room.ts
M.SCENE_HEIGHT = 8
M.SCENE_WIDTH = M.SCENE_HEIGHT * L.scene.width / L.scene.height
M.GROUND_Y = C.character.centerY - C.character.height / 2
M.IMAGE_BOTTOM_Y = M.GROUND_Y - (1 - L.scene.feet) * M.SCENE_HEIGHT
M.IMAGE_CENTER_Y = M.IMAGE_BOTTOM_Y + M.SCENE_HEIGHT / 2
function M.y_at(f) return M.IMAGE_BOTTOM_Y + (1 - f) * M.SCENE_HEIGHT end
M.EDGE_BAND, M.EDGE_BANDS, M.EDGE_OVERLAP = 0.19, 5, 0.85
M.EDGE_WIDTH = M.SCENE_WIDTH * M.EDGE_BAND * (M.EDGE_BANDS + M.EDGE_OVERLAP)
M.EDGE_REACH = M.SCENE_WIDTH * M.EDGE_BAND * M.EDGE_OVERLAP
M.LEFT_WIDTH = L.left.w * M.SCENE_WIDTH
M.LEFT_X = -(L.left.w - L.left.overlap) * M.SCENE_WIDTH

-- landmarks.ts
M.FOREST_GATE = { x = -5.6, arrival_x = -4.85, reach = 0.6 }
-- The owner's sea door (assets/pond/odyssey-door.png, the forest door's frame painted blue with a fish on it)
-- stands at the far right of the bank, past the fish journal, mirroring the forest gate at the far left. It
-- opens The Odyssey Dash (main/odyssey/loader.script) the way the computer's app does. Cut at the gate's
-- density (its frame 442 px wide, like the gate's), so 634x810 is 634/260 units; its right edge keeps the
-- camera inside the woodland edge art (edge-right ends ~15.5).
M.ODYSSEY_DOOR = { x = 14.15, width = 634 / 260, aspect = 634 / 810, reach = 0.6 }
M.MIN_X, M.MAX_X = M.FOREST_GATE.x, M.ODYSSEY_DOOR.x + 0.45
M.ROOM_MAX_X = 12.6 -- packages/core rooms/doors.ts DOOR_ROOMS pond maxX
M.EXIT_X, M.ARRIVE_X = M.FOREST_GATE.x, M.FOREST_GATE.arrival_x
M.SPOT_REACH, M.PATH_REACH, M.PATH_NEAR = 0.65, 0.6, 0.35
M.STAND_DEPTH = M.PROP_DEPTH * 0.86
M.BANK_DEPTH = 0.1
M.KEY_SPEED = 3

-- The owner's hand-drawn forest door (assets/pond/forest-door.png, 611x798 at the props' 260 px per unit).
-- Trimmed tight to its glow: the stone step sits on the ground line, and the arch opening is as tall as
-- the old gate's, which makes the chunky new frame 2.35 units wide instead of 1.95. The MUSEUM sign hangs
-- from the arch below the flowers: fractions of the sprite's width/height (see main/pond/pond.script).
M.GATE_ART = { width = 611, height = 798, sign_x = 296 / 611, sign_top = 213 / 798, sign_height = 173 / 798 }

M.LANDMARKS = {
  { kind = "exit", x = M.FOREST_GATE.x, depth = 0, width = 2.35, aspect = 611 / 798, image = "forest-door",
    title = "Back to the museum", description = "The forest gate" },
  { kind = "bounties", x = -2.7, depth = M.PROP_DEPTH, width = 2.05, aspect = 1304 / 1266, image = "notice-sign-catch",
    path = { foot = -1.55, end_x = -2.7, sway = 0.28, width = 0.95 }, stand_x = -1.8,
    title = "Noticeboard", description = "Today's bounties & pond records" },
  { kind = "fishmonger", x = 0.6, depth = M.PROP_DEPTH, width = 3.7, aspect = 805 / 641, image = "bait-shop",
    path = { foot = 1.9, end_x = 0.6, sway = 0.24, width = 0.95 }, stand_x = 2.25,
    title = "Bait shop", description = "Buy bait & spend stamps" },
  { kind = "fishdex", x = 12.6, depth = M.PROP_DEPTH, width = 2.8, aspect = 708 / 581, image = "forest-journal-stump",
    path = { foot = 11.4, end_x = 12.6, sway = -0.28, width = 0.95 }, stand_x = 11.3,
    title = "Fish journal", description = "Your catches & discoveries" },
  { kind = "odyssey", x = M.ODYSSEY_DOOR.x, depth = 0, width = M.ODYSSEY_DOOR.width, aspect = M.ODYSSEY_DOOR.aspect,
    image = "odyssey-door", title = "The Odyssey Dash", description = "A door out to the sea" },
}

-- Doors placed from the studio (GET /api/bootstrap?pond=1 pond.doors) stand on the bank like the gate
-- (room.ts placedDoors): replaced in M.LANDMARKS on each room load. door-art.ts: forest is the gate's picture.
local DOOR_ART = { forest = { "forest-door", 611 / 798 }, front = { "front-door", 633 / 858 } }
local GALLERY_ART = { "gallery-door", 448 / 640 }
M.DOOR_CLEAR = 0.85
function M.set_doors(doors)
  for i = #M.LANDMARKS, 1, -1 do if M.LANDMARKS[i].door then table.remove(M.LANDMARKS, i) end end
  local placed = {}
  for _, d in ipairs(doors or {}) do
    if type(d) == "table" and d.id ~= "hall" and type(d.x) == "number" and type(d.to) == "string" then
      local art = DOOR_ART[d.style] or GALLERY_ART
      -- doors.ts doorDefs: arriving, the visitor steps away from the nearer wall.
      local clear = d.x + M.DOOR_CLEAR <= M.ROOM_MAX_X + M.DOOR_CLEAR / 2 and d.x + M.DOOR_CLEAR or d.x - M.DOOR_CLEAR
      local lm = { kind = "exit", x = d.x, depth = 0, width = 1.6 * (tonumber(d.scale) or 1), aspect = art[2], image = art[1],
        door = { id = d.id, to = d.to, clear_x = clear }, title = d.label or "A door", description = "A door" }
      M.LANDMARKS[#M.LANDMARKS + 1] = lm
      placed[#placed + 1] = lm
    end
  end
  return placed
end
-- The placed door a visitor coming from room `from` walks in through.
function M.arrival_door(from)
  if not from or from == "hall" then return nil end
  for _, lm in ipairs(M.LANDMARKS) do if lm.door and lm.door.to == from then return lm end end
  return nil
end

-- Where a landmark's sprite sits once depth has shrunk and raised it.
function M.placement(lm)
  local s = M.scale_at(lm.depth)
  local w = lm.width * s
  return { scale = s, width = w, height = w / lm.aspect, bottom = M.GROUND_Y + M.lift_at(lm.depth) }
end

function M.extent(lm)
  local w = M.placement(lm).width
  return lm.x - w * (lm.kind == "fishmonger" and 0.75 or 0.5), lm.x + w / 2
end

do
  local lo, hi = math.huge, -math.huge
  for _, lm in ipairs(M.LANDMARKS) do
    local l, r = M.extent(lm)
    lo, hi = math.min(lo, l), math.max(hi, r)
  end
  M.VIEW_LEFT, M.VIEW_RIGHT = lo - 0.15, hi + 0.15
end

M.SPOTS = {}
for i, f in ipairs({ 0.3, 0.5, 0.68 }) do
  M.SPOTS[i] = { x = f * M.SCENE_WIDTH, water_x = f * M.SCENE_WIDTH + 0.75, water_y = M.y_at(L.rippleY) }
end

-- walk.ts
M.DEPTH_SPAN = 2.6
M.MAX_DEPTH = M.PROP_DEPTH * 0.9
function M.to_floor(x, depth) return { x = x, d = depth * M.DEPTH_SPAN } end
function M.depth_of(p) return p.d / M.DEPTH_SPAN end

function M.pond_floor(scene_w, min_x, max_x, hedge)
  local centre = 0.495 * scene_w
  local traced = {}
  for i, f in ipairs(L.shore) do
    local x = f[1] * scene_w
    local depth = M.depth_at_lift((L.scene.feet - f[2]) * M.SCENE_HEIGHT) - 0.025
    local s = x > centre and 1 or (x < centre and -1 or 0)
    traced[i] = M.to_floor(x + s * 0.22, math.max(0.02, depth))
  end
  local shore, far = {}, M.MAX_DEPTH * M.DEPTH_SPAN
  for i, p in ipairs(traced) do
    local prev = traced[i - 1]
    if prev and (prev.d > far) ~= (p.d > far) then
      local t = (far - prev.d) / (p.d - prev.d)
      shore[#shore + 1] = { x = prev.x + (p.x - prev.x) * t, d = far }
    end
    if p.d <= far then shore[#shore + 1] = p end
  end
  local outline = { M.to_floor(min_x, 0), M.to_floor(max_x, 0), M.to_floor(max_x, M.MAX_DEPTH),
    M.to_floor(shore[1].x, M.MAX_DEPTH) }
  for _, p in ipairs(shore) do outline[#outline + 1] = p end
  for _, p in ipairs({ M.to_floor(shore[#shore].x, M.MAX_DEPTH), M.to_floor(hedge, M.MAX_DEPTH),
    M.to_floor(hedge, 0.04), M.to_floor(min_x, 0.04) }) do outline[#outline + 1] = p end
  return { outline = outline }
end

M.FLOOR = M.pond_floor(M.SCENE_WIDTH, M.MIN_X, M.MAX_X, M.EXIT_X + 1.25)

local Walker = {}
Walker.__index = Walker

function M.walker(area, x, depth)
  return setmetatable({ area = area, at = Floor.nearest_inside(area, M.to_floor(x, depth or 0)), route = {},
    stride = 0, facing = 1 }, Walker)
end

function Walker:x() return self.at.x end
function Walker:depth() return M.depth_of(self.at) end
function Walker:walking() return #self.route > 0 end

function Walker:place(x, depth)
  self.at = Floor.nearest_inside(self.area, M.to_floor(x, depth or self:depth()))
  self.route = {}
end

function Walker:walk_to(x, depth, via)
  local stops = {}
  for _, p in ipairs(via or {}) do stops[#stops + 1] = p end
  stops[#stops + 1] = M.to_floor(x, depth)
  local route, from = {}, self.at
  for _, stop in ipairs(stops) do
    local leg = Floor.find_path(self.area, from, stop)
    for _, p in ipairs(leg) do route[#route + 1] = p end
    if #leg > 0 then from = leg[#leg] end
  end
  self.route = route
end

function Walker:settle(before, dt)
  local dx = self.at.x - before.x
  local moved = math.sqrt(dx * dx + (self.at.d - before.d) ^ 2)
  if math.abs(dx) > 1e-4 then self.facing = dx > 0 and 1 or -1 end
  self.stride = (dt > 0 and moved > 1e-5) and self.facing * moved / dt or 0
  return moved > 1e-5
end

-- walk.ts follow: take an x moved by something else (the camera's leash), keeping to the ground.
function Walker:follow(x, dt)
  local before = self.at
  self.at = Floor.slide(self.area, self.at, { x = x, d = self.at.d })
  return self:settle(before, dt)
end

-- traversal.ts enforceLeash: an idle visitor stays within max of the camera's x; nil when already inside.
function M.leash(x, camera_x, max)
  local gap = camera_x - x
  if math.abs(gap) <= max then return nil end
  return camera_x - (gap > 0 and 1 or -1) * max
end

-- Walk on along the route; far from the bank the visitor covers less of the picture.
function Walker:step(dt, speed)
  local before = self.at
  local budget = speed * M.scale_at(self:depth()) * dt
  while budget > 1e-6 and #self.route > 0 do
    local nxt = self.route[1]
    local gap = math.sqrt((nxt.x - self.at.x) ^ 2 + (nxt.d - self.at.d) ^ 2)
    if gap <= budget then
      self.at = nxt
      table.remove(self.route, 1)
      budget = budget - gap
    else
      local t = budget / gap
      self.at = Floor.slide(self.area, self.at, { x = self.at.x + (nxt.x - self.at.x) * t, d = self.at.d + (nxt.d - self.at.d) * t })
      budget = 0
    end
  end
  return self:settle(before, dt)
end

-- Steer with the keys: x across, depth into the picture, sliding round the pond.
function Walker:steer(dt, across, into, speed)
  local before = self.at
  local len = math.sqrt(across * across + into * into)
  if len == 0 then len = 1 end
  local reach = speed * M.scale_at(self:depth()) * dt
  self.at = Floor.slide(self.area, self.at, { x = self.at.x + across / len * reach, d = self.at.d + into / len * reach })
  self.route = {}
  return self:settle(before, dt)
end

-- The free fishing spot within reach of a visitor on the bank, or the gate (room.ts nearest()).
function M.nearest(x, depth, free)
  if depth > M.BANK_DEPTH then return nil end
  if math.abs(x - M.EXIT_X) < M.FOREST_GATE.reach then return { kind = "exit" } end
  if math.abs(x - M.ODYSSEY_DOOR.x) < M.ODYSSEY_DOOR.reach then return { kind = "odyssey" } end
  for _, lm in ipairs(M.LANDMARKS) do
    if lm.door and math.abs(x - lm.x) < M.FOREST_GATE.reach then return { kind = "exit", door = lm.door } end
  end
  local best, gap = nil, M.SPOT_REACH
  for i, s in ipairs(M.SPOTS) do
    local g = math.abs(s.x - x)
    if g < gap and (not free or free(i)) then best, gap = { kind = "spot", index = i }, g end
  end
  return best
end

-- The prop the visitor stands beside, or at the foot of whose path they wait (room.ts nearbyLandmark()).
function M.nearby_landmark(x, depth)
  for _, lm in ipairs(M.LANDMARKS) do
    if not lm.path then
      if depth < M.BANK_DEPTH and math.abs(x - lm.x) < lm.width / 2 + 0.15 then return lm end
    else
      local beside = depth > M.STAND_DEPTH - M.PROP_DEPTH * 0.2 and math.abs(x - lm.stand_x) < 0.75
      local at_foot = depth < M.BANK_DEPTH and math.abs(x - lm.path.foot) < M.PATH_REACH
      if beside or at_foot then return lm end
    end
  end
  return nil
end

-- The stops up a prop's path when starting from the bank (room.ts approach()).
function M.approach_via(lm, depth)
  local via = {}
  if depth < M.PROP_DEPTH * 0.35 then
    for _, d in ipairs({ 0.04, 0.2, 0.4, 0.6, 0.76 }) do
      via[#via + 1] = M.to_floor(M.path_x(lm.path, d * M.PROP_DEPTH), d * M.PROP_DEPTH)
    end
  end
  return via
end

-- What a world point picks (room.ts hitTest): a prop (front first), a free ripple, or ground to walk to.
function M.pick(wx, wy, free)
  local order = {}
  for _, lm in ipairs(M.LANDMARKS) do order[#order + 1] = lm end
  table.sort(order, function(a, b) return a.depth < b.depth end)
  for _, lm in ipairs(order) do
    local p = M.placement(lm)
    local in_prop = math.abs(wx - lm.x) <= p.width / 2 and wy >= p.bottom and wy <= p.bottom + p.height
    local in_otter = lm.kind == "fishmonger" and wx >= lm.x - p.width * 0.75 and wx <= lm.x - p.width * 0.25
      and wy >= p.bottom and wy <= p.bottom + p.width * 0.67
    if in_prop or in_otter then return { kind = "landmark", landmark = lm } end
  end
  for i, s in ipairs(M.SPOTS) do
    if (not free or free(i)) and math.abs(wx - s.water_x) < 0.575 and math.abs(wy - s.water_y) < 0.25 then
      return { kind = "spot", index = i }
    end
  end
  if wy > M.GROUND_Y + M.FAR_LIFT + 0.25 then return nil end
  local depth = math.min(M.MAX_DEPTH, math.max(0, M.depth_at_lift(wy - M.GROUND_Y)))
  return { kind = "ground", x = wx, depth = depth }
end

M.Walker = Walker
return M

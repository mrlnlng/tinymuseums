-- Wally's three hidden winter things (docs/storyline/01 Quest Flow.md, letter 3): where they hide in
-- the entrance hall, and how the hall turns them into screen boxes for taps.
-- The hunt starts when the visitor taps the hall's Christmas tree (M.start); before that nothing is
-- hidden anywhere. Each thing is a world sprite (main/gui/seasonal_world.script) tucked partly behind
-- a lobby fixture, so it sits at the fixture's depth instead of on top of it. Only the part that shows
-- can be tapped, so a tap on the thing in front still reaches the thing in front.
-- Found ones stay found for this visit (the module lives as long as the game session). No Defold calls.
local M = {}

M.LABEL = { wreath = "winter wreath", star = "paper star", tree = "little tree" }

-- The visible part of a thing gets at least this many CSS px to tap on.
local MIN_TAP = 44

-- by_key: the hall's items (lua/hall_scene.lua). Each thing is tucked just behind a lobby fixture, its place and size
-- in shares of the fixture's width and height: x, y, w, h = the sprite; hit = the world box of the part that shows.
local BEHIND = 0.05
local HIDDEN = {
  -- On the left of the tree's top, the red bow in front of its right side.
  { id = "wreath", behind = "hall-christmas-tree", x = -0.32, y = 0.2, size = 0.274, hit = { -0.044, 0, 0.133, 0.177 } },
  -- On the floor behind the tree skirt's right edge.
  { id = "star", behind = "hall-christmas-tree", x = 0.434, y = -0.332, size = 0.221, hit = { 0.062, 0, 0.11, 0.133 } },
  -- Behind the book stand's right edge.
  { id = "tree", behind = "pl", x = 0.29, y = 0.03, size = 0.8, hit = { 0.15, 0.03, 0.25, 0.5 } },
}
function M.hall_items(by_key)
  local out = {}
  for i, h in ipairs(HIDDEN) do
    local f = by_key[h.behind]
    local x, y, w, hit = f.x + h.x * f.w, f.y + h.y * f.h, h.size * f.w, h.hit
    out[i] = { id = h.id, x = x, y = y, w = w, h = w, z = f.z - BEHIND,
      hit = { x = x + hit[1] * f.w, y = y + hit[2] * f.w, w = hit[3] * f.w, h = hit[4] * f.w } }
  end
  return out
end
-- The Costume Gallery keeps none: its little tree stood openly on the floor.
M.ATELIER = {}

-- Found this visit: id -> true. A new game session starts with none.
M.found = {}
-- The hunt is on once the visitor has tapped the hall's tree.
M.started = false
function M.reset() M.found = {}; M.started = false end
function M.take(id) if M.found[id] then return false end M.found[id] = true; return true end
-- True the first time only, so the tap that starts the hunt can tell it from the taps after.
function M.start() if M.started then return false end M.started = true; return true end

-- The tree's answer to a tap (main/hall.script): a damped swing about its foot, so the base stays planted and
-- the top sways visibly for about 1.6 s. A tap adds a push to whatever the tree is doing, so tapping again
-- mid-swing never snaps it upright. A device that asks for reduced motion gets no movement, only a soft
-- brightening that rises and falls (never a flash). State: { turn, speed, glow, lit }.
M.TREE = { amp = 0.085, decay = 2.4, freq = 17, rest = 0.002, glow = 0.12, glow_seconds = 0.9 }
function M.tree_push(state, still)
  local T = M.TREE
  local s = state or { turn = 0, speed = 0 }
  if still then
    s.turn, s.speed = 0, 0
    s.lit = s.lit or 0 -- already glowing: let it finish
    return s
  end
  s.lit = nil
  -- As fast as it can go from this lean without swinging wider than amp, the way it is already moving.
  local top = T.freq * math.sqrt(math.max(0, T.amp ^ 2 - s.turn ^ 2))
  s.speed = s.speed < 0 and -top or top
  return s
end

-- Moves the swing on by dt and returns turn (radians), the tree centre's offset dx, dy for a half height r,
-- the brightness boost, and true once it has come to rest.
function M.tree_step(s, dt, r)
  local T = M.TREE
  if s.lit then
    s.lit = s.lit + dt
    if s.lit >= T.glow_seconds then return 0, 0, 0, 0, true end
    return 0, 0, 0, T.glow * math.sin(math.pi * s.lit / T.glow_seconds) ^ 2, false
  end
  -- The exact damped oscillation from the current turn and speed, so a slow frame cannot blow it up.
  local a, b = s.turn, (s.speed + T.decay * s.turn) / T.freq
  local fade, c, n = math.exp(-T.decay * dt), math.cos(T.freq * dt), math.sin(T.freq * dt)
  s.turn = fade * (a * c + b * n)
  s.speed = fade * (T.freq * (b * c - a * n)) - T.decay * s.turn
  if math.abs(s.turn) < T.rest and math.abs(s.speed) < T.rest * T.freq then
    s.turn, s.speed = 0, 0
    return 0, 0, 0, 0, true
  end
  return s.turn, -r * math.sin(s.turn), r * (math.cos(s.turn) - 1), 0, false
end

M.GIFT = { every = 3.6, apart = 1.1, seconds = 0.9, amp = 0.09, shakes = 4 }
-- The two gifts under the tree are items of the hall ("hall-gift-left", "hall-gift-right"): how far gift i leans about its foot (radians) after `clock` seconds: a short wiggle now and then, one gift after the other.
function M.gift_turn(clock, i, still)
  local G = M.GIFT
  local t = (clock - (i - 1) * G.apart) % G.every
  if still or clock < (i - 1) * G.apart or t >= G.seconds then return 0 end
  local p = t / G.seconds
  return G.amp * math.sin(p * G.shakes * 2 * math.pi) * math.sin(p * math.pi)
end

-- The still-hidden things, or none before the hunt starts.
function M.active(items)
  local out = {}
  if not M.started then return out end
  for _, item in ipairs(items or {}) do
    if not M.found[item.id] then out[#out + 1] = item end
  end
  return out
end

-- Screen CSS boxes for the still-hidden things, over the visible part of each. S is Screen.live(),
-- cam the camera's world x/y and fh the camera frustum height.
function M.rects(items, S, cam, fh)
  local out = {}
  local ppu = (S.visible_h or S.css_h) / fh
  local W, H = S.visible_w or S.css_w, S.visible_h or S.css_h
  for _, item in ipairs(M.active(items)) do
    local box = item.hit or item
    local w, h = math.max((box.w or 0.5) * ppu, MIN_TAP), math.max((box.h or 0.5) * ppu, MIN_TAP)
    local x = W / 2 + (box.x - cam.x) * ppu - w / 2
    local y = H / 2 - (box.y - cam.y) * ppu - h / 2
    out[#out + 1] = { id = item.id, x = x, y = y, w = w, h = h, world = item }
  end
  return out
end

-- The first still-hidden thing under a CSS point, or nil.
function M.pick(rects, x, y)
  for _, r in ipairs(rects or {}) do
    if x >= r.x and x <= r.x + r.w and y >= r.y and y <= r.y + r.h then return r end
  end
  return nil
end

return M

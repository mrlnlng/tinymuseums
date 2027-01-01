-- Fishing in an upright window: the pond fills it, seen from its edge over the visitor's own rod. The fishing view
-- (main/pond/fishing.gui_script) lays itself out in a window W px wide, y down from the top. Pure: main/pond/upright.lua
-- draws it.
local M = {}

M.W = 366
M.ROD = { w = 420, h = 240, grip = { x = 22, y = 222 }, tip = { x = 415, y = 12 } } -- fish-rod.png
local REACH = math.sqrt((M.ROD.tip.x - M.ROD.grip.x) ^ 2 + (M.ROD.tip.y - M.ROD.grip.y) ^ 2)
local LINE_X = 142 -- the line hangs, and the fish comes in, down the middle

local function clamp(v, lo, hi) return math.max(lo, math.min(hi, v)) end

-- nil when the window is not upright. f: window px per px here; tip: where the hanging sign ends and the tip or meter
-- starts; top and bottom: the notch and the home bar.
function M.frame(w, h, safe)
  if w >= 0.8 * h then return nil end
  local f = w / M.W
  local H, top = h / f, (safe and safe.top or 0) / f
  local sign = clamp(H * 0.16, 84, 126)
  return { f = f, H = H, top = top, bottom = (safe and safe.bottom or 0) / f, tip = top + sign * 0.85 + 6,
    sign = { x = (M.W - sign) / 2, y = top, w = sign, h = sign * 0.85 } }
end

-- The thumb dock (lua/pondthumb.lua layout) in the bottom corners: the big button right, and for a member the bait and
-- the rod/net switch left, with the pouch over them.
function M.dock(c, up)
  local d, low = 118, up.H - 20 - up.bottom
  c.button = { x = M.W - 14 - d, y = low - d, w = d, h = d }
  c.ring, c.button_cx, c.button_cy = c.button, c.button.x + d / 2, c.button.y + d / 2
  c.toggle = { x = 12, y = low - 54, w = 108, h = 54 }
  c.name = { x = 66, y = low - 68 }
  c.bait = { x = 35, y = low - 142, w = 62, h = 62 }
  c.badge = { x = 82, y = low - 146, w = 28, h = 24 }
  for i = 1, 2 do c.tools[i] = { x = c.toggle.x + 4 + (i - 1) * 52, y = c.toggle.y + 3, w = 48, h = 48 } end
  c.pouch = { x = 8, y = low - 326, w = M.W - 16, h = 168, pad = 11, head = 26 }
  for i = 1, 4 do c.tiles[i] = { x = 19 + (i - 1) * 83, y = c.pouch.y + 46, w = 79, h = 110 } end
end

-- A point of the sideways view's water (lua/pondgame.lua landing_for_power) as it is seen from the edge: x, y and how
-- large things are there. A far cast lands far out; reeling brings x down, and so the fish to the rod.
function M.water(p, H)
  local d = clamp((p.x - 0.14) / 0.43, 0, 1)
  return LINE_X, H * (0.65 - 0.2 * d), 1.5 - 0.6 * d
end

-- A point near the net's spot, spread so that the scoop's reach is easy to see.
M.NET = { x = 150, across = 1500, down = 1500 }
function M.net_y(H) return math.max(H * 0.5, H - 330) end
function M.net_point(p, spot, H)
  return M.NET.x + (p.x - spot.x) * M.NET.across, M.net_y(H) + (p.y - spot.y) * M.NET.down
end

-- The rod for V.rod_angle's lean: its grip, size, turn in degrees clockwise, and where its tip is. The picture is mirrored.
function M.rod(lean, H)
  local turn, R = 55 + (lean - 28) * 0.4, M.ROD
  local gx, gy = 206, H - 18
  local scale = (gy - H * 0.37) / REACH
  local a = math.rad(turn)
  local dx, dy = -(R.tip.x - R.grip.x) * scale, (R.tip.y - R.grip.y) * scale
  return { x = gx, y = gy, scale = scale, turn = turn,
    tip = { x = gx + dx * math.cos(a) - dy * math.sin(a), y = gy + dx * math.sin(a) + dy * math.cos(a) } }
end

-- What the big button says: the sideways view's words, for a button that is held.
function M.words(st, s)
  if st.label == "AIM" then return "CAST", "let go in gold" end
  if st.label == "TAP!" then return "HOOK!", "tap now" end
  if st.label == "CAST" and st.sub == "" and s.phase == "idle" then return "CAST", "hold" end
  return st.label, st.sub
end

return M

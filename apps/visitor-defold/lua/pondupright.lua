-- Fishing in an upright window: the handheld of lua/odyssey_ui.lua, its screen showing the pond from its edge, over the
-- visitor's own rod. The fishing view (main/pond/fishing.gui_script) lays itself out in the screen alone, W px wide with
-- y down from its top; the controls are in the same px, below it. Pure: main/pond/upright.lua draws it.
local Odyssey = require "lua.odyssey_ui"
local M = {}

M.W = 366
M.ART_H = 410 -- assets/pond/upright/up-pond.png, standing on the screen's bottom edge
local GRIP = { x = 284, y = 6 } -- y is up from the bottom
M.ROD = { scale = 0.64, w = 420, h = 240, grip = { x = 22, y = 222 }, tip = { x = 415, y = 12 } } -- fish-rod.png

local function clamp(v, lo, hi) return math.max(lo, math.min(hi, v)) end

-- The handheld for a window, or nil when it is not upright. f: window px per screen px.
function M.frame(w, h, safe)
  local c = Odyssey.handheld(w, h, safe)
  if not c then return nil end
  local s = c.screen
  local f = s.w / M.W
  local function to(r, grow)
    grow = (grow or 0) * c.u
    return { x = (r.x - grow - s.x) / f, y = (r.y - grow - s.y) / f, w = (r.w + 2 * grow) / f, h = (r.h + 2 * grow) / f }
  end
  return { c = c, f = f, k = c.u / f, H = s.h / f, window = to({ x = 0, y = 0, w = w, h = h }),
    base = (c.base - s.y) / f, top = to({ x = 0, y = 0, w = w, h = s.y }),
    settings = to(c.pause), leave = to(c.leave), controls = (c.up.y - s.y) / f,
    hit = { settings = to({ x = c.pause.x, y = c.pause.y, w = c.pause.w, h = c.pause.h + 20 * c.u }, 8),
      leave = to({ x = c.leave.x, y = c.leave.y, w = c.leave.w, h = c.leave.h + 20 * c.u }, 8) } }
end

-- The thumb dock (lua/pondthumb.lua layout) moved onto the handheld: one big button, and for a member the bait and the
-- rod/net switch at its left. The pouch gets the screen.
function M.dock(c, up, member)
  local k, win, y = up.k, up.window, up.controls
  local d = 158 * k
  c.button = { x = member and win.x + win.w - 34 * k - d or win.x + (win.w - d) / 2, y = y - 6 * k, w = d, h = d }
  c.ring, c.button_cx, c.button_cy = c.button, c.button.x + d / 2, c.button.y + d / 2
  local cx = win.x + 78 * k
  c.bait = { x = cx - 34 * k, y = y - 8 * k, w = 68 * k, h = 68 * k }
  c.badge = { x = cx + 16 * k, y = y - 12 * k, w = 28 * k, h = 24 * k }
  c.name = { x = cx, y = y + 72 * k }
  c.toggle = { x = cx - 54 * k, y = y + 90 * k, w = 108 * k, h = 54 * k }
  for i = 1, 2 do c.tools[i] = { x = c.toggle.x + (4 + (i - 1) * 52) * k, y = c.toggle.y + 3 * k, w = 48 * k, h = 48 * k } end
  c.pouch = { x = 8, y = 54, w = M.W - 16, h = 168, pad = 11, head = 26 }
  for i = 1, 4 do c.tiles[i] = { x = 19 + (i - 1) * 83, y = 100, w = 79, h = 110 } end
end

-- A point of the sideways view's water (lua/pondgame.lua landing_for_power) as it is seen from the edge: x, y and how
-- large things are there. A far cast lands far out; reeling brings x down, and so the fish to the rod.
function M.water(p, H)
  local d = clamp((p.x - 0.14) / 0.43, 0, 1)
  return 190 - 80 * d, H - 404 + 318 - 118 * d, 1.5 - 0.65 * d
end

-- A point near the net's spot, spread so that the scoop's reach is easy to see.
M.NET = { x = 150, y = 262, across = 1500, down = 1500 }
function M.net_point(p, spot, H)
  return M.NET.x + (p.x - spot.x) * M.NET.across, H - 404 + M.NET.y + (p.y - spot.y) * M.NET.down
end

-- The rod for V.rod_angle's lean: its grip, its turn in degrees clockwise, and where its tip is. The picture is mirrored.
function M.rod(lean, H)
  local turn, R = 12 + lean, M.ROD
  local a = math.rad(turn)
  local dx, dy = -(R.tip.x - R.grip.x) * R.scale, (R.tip.y - R.grip.y) * R.scale
  local gx, gy = GRIP.x, H - GRIP.y
  return { x = gx, y = gy, turn = turn, tip = { x = gx + dx * math.cos(a) - dy * math.sin(a), y = gy + dx * math.sin(a) + dy * math.cos(a) } }
end

-- What the big button says: the sideways view's words, for a button that is held.
function M.words(st, s)
  if st.label == "AIM" then return "CAST", "let go in gold" end
  if st.label == "TAP!" then return "HOOK!", "tap now" end
  if st.label == "CAST" and st.sub == "" and s.phase == "idle" then return "CAST", "hold" end
  return st.label, st.sub
end

return M

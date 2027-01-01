-- Fishing in an upright window: the pond fills it, seen from its edge over the visitor's own rod. The fishing view
-- (main/pond/fishing.gui_script) lays itself out in a window W px wide, y down from the top. Pure: main/pond/upright.lua
-- draws it.
local M = {}

M.W = 366
M.ROD = { w = 420, h = 240, grip = { x = 22, y = 222 }, tip = { x = 415, y = 12 } } -- fish-rod.png
local REACH = math.sqrt((M.ROD.tip.x - M.ROD.grip.x) ^ 2 + (M.ROD.tip.y - M.ROD.grip.y) ^ 2)
local LINE_X = 205 -- the line hangs, and the fish comes in, here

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

-- The bottom of the window: the big button right, with a member's bait and rod/net switch over it and the pouch over
-- those, and the banner that says what to do left.
function M.dock(c, up)
  local d, low = 118, up.H - 20 - up.bottom
  c.button = { x = M.W - 14 - d, y = low - d, w = d, h = d }
  c.ring, c.button_cx, c.button_cy = c.button, c.button.x + d / 2, c.button.y + d / 2
  c.banner = { x = 12, y = low - 74, w = c.button.x - 22, h = 74 }
  local row = c.button.y - 64
  c.toggle = { x = M.W - 14 - 108, y = row, w = 108, h = 54 }
  c.bait = { x = c.toggle.x - 64, y = row, w = 54, h = 54 }
  c.badge = { x = c.bait.x + 34, y = row - 8, w = 28, h = 24 }
  c.name = { x = c.bait.x + 27, y = row + 64 }
  for i = 1, 2 do c.tools[i] = { x = c.toggle.x + 4 + (i - 1) * 52, y = c.toggle.y + 3, w = 48, h = 48 } end
  c.pouch = { x = 8, y = row - 184, w = M.W - 16, h = 168, pad = 11, head = 26 }
  for i = 1, 4 do c.tiles[i] = { x = 19 + (i - 1) * 83, y = c.pouch.y + 46, w = 79, h = 110 } end
  c.meter = { x = M.W - 58, y = up.H * 0.36, w = 44, h = c.button.y - 14 - up.H * 0.36 }
end

-- A point of the sideways view's water (lua/pondgame.lua landing_for_power) as it is seen from the edge: x, y and how
-- large things are there. A far cast lands far out; reeling brings x down, and so the fish to the rod.
function M.water(p, H)
  local d = clamp((p.x - 0.14) / 0.43, 0, 1)
  return LINE_X, H * (0.65 - 0.2 * d), 1.5 - 0.6 * d
end

-- A point near the net's spot, spread so that the scoop's reach is easy to see.
M.NET = { x = 196, across = 1500, down = 1500 }
function M.net_y(H) return math.max(H * 0.5, H - 360) end
function M.net_point(p, spot, H)
  return M.NET.x + (p.x - spot.x) * M.NET.across, M.net_y(H) + (p.y - spot.y) * M.NET.down
end

-- The rod for V.rod_angle's lean: where it is held, its size, its turn in degrees anticlockwise, and where its tip is.
function M.rod(lean, H)
  local R, gx, gy = M.ROD, 84, H - 108
  local across, up = LINE_X - gx, gy - H * 0.37
  local scale = math.sqrt(across * across + up * up) / REACH
  local turn = math.deg(math.atan2(up, across)) - math.deg(math.atan2(R.grip.y - R.tip.y, R.tip.x - R.grip.x)) + (lean - 28) * 0.5
  local a = math.rad(turn)
  local dx, dy = (R.tip.x - R.grip.x) * scale, (R.grip.y - R.tip.y) * scale
  return { x = gx, y = gy, scale = scale, turn = turn,
    tip = { x = gx + dx * math.cos(a) - dy * math.sin(a), y = gy - dx * math.sin(a) - dy * math.cos(a) } }
end

-- What the big button says; the banner says the rest.
local LABELS = { AIM = "Let go", CAST = "Cast", HOLD = "Cast", WAIT = "Wait", SCOOP = "Scoop" }
function M.label(st) return LABELS[st.label] or st.label:sub(1, 1) .. st.label:sub(2):lower() end

-- The banner's two lines. meter: what the meter shows (lua/pondthumb.lua balance); notice: a word the view has to say;
-- tapped: a quick tap began this cast, and the next tap lets it go.
function M.banner(s, meter, notice, net, tapped)
  if notice then
    local first, rest = notice:match("^(.-[.!])%s+(.+)$")
    return first or notice, rest or ""
  end
  if s.phase == "charging" and tapped then return "Tap again", "Tap in the green" end
  if s.phase == "charging" then return meter and meter.value >= meter.low and "Let go!" or "Keep holding", "Let go in the green" end
  if s.phase == "flying" then return "Nice cast!", "Here it goes" end
  if s.phase == "waiting" then return "Wait for a bite", "Watch the float" end
  if s.phase == "bite" then return "Fish on!", "Tap the reel now" end
  if s.phase == "landing" then return "Almost landed", "Here it comes" end
  if s.phase == "reeling" then return meter and meter.warning and "Let go!" or "Reel it in!", "Hold the reel, stay in the green" end
  if net then return "Scoop a fish", net end
  return "Hold to cast", "Let go in the green"
end

return M

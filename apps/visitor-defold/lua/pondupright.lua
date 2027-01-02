-- Fishing in an upright window: the designer's upright pond, 402 px wide, y down from the top. The fishing view
-- (main/pond/fishing.gui_script) lays itself out in it. Pure: main/pond/upright.lua draws it.
local M = {}

M.W = 402
local SHORTEST = 590 -- a shorter window is fitted by its height, with the pond going on at both sides

local function clamp(v, lo, hi) return math.max(lo, math.min(hi, v)) end

-- nil when the window is not upright. f: window px per px here; side: what the window shows beyond each side; top: where
-- the X and the gear start; o: how far the painting is pushed up; low: where the button and the banner end; shore to
-- deep: the open water.
function M.frame(w, h, safe)
  if w >= 0.8 * h then return nil end
  local f = math.min(w / M.W, h / SHORTEST)
  local H, top, bottom = h / f, (safe and safe.top or 0) / f, (safe and safe.bottom or 0) / f
  local up = { f = f, H = H, side = (w / f - M.W) / 2, tall = H > 760, bottom = bottom > 0 and bottom or 14 }
  up.top = top > 0 and math.max(6, top - 5) or 6
  up.o = math.min(0, up.top - 54)
  up.low = H - up.bottom
  up.shore, up.deep = 268 + up.o, up.low - 72
  return up
end

-- The bottom of the window: the reel right, with a member's bait and rod/net switch over it and the pouch over those,
-- and the banner that says what to do left. The power bar stands over the reel.
function M.dock(c, up, net)
  local low = up.low
  c.button = { x = 254, y = low - 139, w = 136, h = 139 }
  c.ring, c.button_cx, c.button_cy = c.button, 322, low - 70
  c.banner = { x = 14, y = low - 62, w = 228, h = 62 }
  -- Above the reel: the bait, and under it the tool to swap to (owned only, so without it the bait takes its place).
  local x = M.W - 72
  c.tools[1] = { x = x, y = low - 205, w = 58, h = 58 }
  c.bait = { x = x, y = low - (net and 271 or 205), w = 58, h = 58 }
  c.badge = { x = x + 38, y = c.bait.y - 5, w = 28, h = 24 }
  c.pouch = { x = 26, y = c.bait.y - 176, w = 350, h = 168, pad = 11, head = 26 }
  for i = 1, 4 do c.tiles[i] = { x = 37 + (i - 1) * 83, y = c.pouch.y + 46, w = 79, h = 110 } end
  c.meter = { x = M.W - 51, y = low - 391, w = 29, h = 236 }
end

-- One bar centred under the sign: the stamps, then the chips that fit beside them (the streak, the luck); the others
-- hang in rows below it. specs: { slim = true for one that may sit in the bar }, widths: theirs.
function M.purse(h, up, stamp_w, specs, widths)
  local y, w, inside, below = up.top + 80, stamp_w, {}, {}
  for i, c in ipairs(specs) do
    if c.slim and w + widths[i] <= 166 then inside[#inside + 1] = i; w = w + widths[i] else below[#below + 1] = i end
  end
  h.stamps = { x = M.W / 2 - w / 2, y = y, w = w, h = 32 }
  local x = h.stamps.x + stamp_w - 8
  for _, i in ipairs(inside) do h.chips[i] = { x = x, y = y + 3, w = widths[i], h = 24, bare = true }; x = x + widths[i] end
  for k, i in ipairs(below) do
    local wide = widths[i] + (specs[i].slim and 8 or 0) -- its own pill needs an end
    h.chips[i] = { x = M.W / 2 - wide / 2, y = y + 8 + k * 29, w = wide, h = 24 }
  end
end

-- A point of the sideways view's water (lua/pondgame.lua landing_for_power) as it is seen here: x, y and how large
-- things are there. A cast in the green lands at the far shore, a weaker one nearer; reeling brings the fish to the rod.
function M.water(p, up)
  local near = clamp((0.555 - p.x) / 0.43, 0, 1)
  return 288 - 110 * near, up.shore + (up.tall and 92 or 72) + near * 0.6 * (up.deep - up.shore), 1 + 0.25 * near
end

function M.reel_point(p, landing, progress, up, first)
  local middle = landing.x - .10
  local cx, cy = M.water({ x = middle }, up)
  local x = clamp(cx + (p.x - middle) * (first and 675 or 595), 59, M.W - 75)
  local y = clamp(cy - (p.x - middle) * 300 + (p.y - landing.y - .012 * progress) * 870,
    up.shore + 52, up.deep - 108)
  return x, y
end

-- A point near the net's spot, spread so that the scoop's reach is easy to see.
M.NET = { x = 200, across = 1500, down = 1500 }
function M.net_y(up) return up.shore + 0.6 * (up.deep - up.shore) end
function M.net_point(p, spot, up)
  return M.NET.x + (p.x - spot.x) * M.NET.across, M.net_y(up) + (p.y - spot.y) * M.NET.down
end

-- The rod (rod.png, 215 x 1283) held at x, y and leaning `turn` degrees clockwise: its size, its middle, its tip and the
-- reel where the line leaves it. It goes back as a cast is held, whips forward, and bends to a fish.
function M.rod(s, flight, up, extra_lean, first_person)
  local lean = up.tall and 20 or 25
  if s.phase == "charging" then lean = lean - 9 * math.min(1, s.power * 4)
  elseif s.phase == "flying" then lean = lean - 9 * (1 - flight) ^ 2 + 12 * math.sin(math.pi * flight)
  elseif s.phase == "bite" then lean = lean + 7
  elseif s.phase == "reeling" then lean = lean + 3 + 5 * (s.reel and s.reel.tension or 0) end
  lean = lean + (extra_lean or 0)
  local x, y, k = 88, up.deep - (up.tall and 66 or 52), up.tall and 0.29 or 0.215
  if first_person then x, y, k, lean = x - 30, y + 34, k * 1.1, lean - 5 end
  local a = math.rad(lean)
  local function at(px, py)
    local dx, dy = (px - 69) * k, (py - 1170) * k
    return { x = x + dx * math.cos(a) - dy * math.sin(a), y = y + dx * math.sin(a) + dy * math.cos(a) }
  end
  return { x = x, y = y, w = 215 * k, h = 1283 * k, turn = lean, middle = at(107.5, 641.5), tip = at(128, 55), reel = at(165, 985) }
end

-- What the reel says; the banner says the rest.
local LABELS = { AIM = "Cast", HOLD = "Cast", SCOOP = "Scoop" }
function M.label(st, phase)
  if phase == "reveal" then return "Again" end
  return LABELS[st.label] or st.label:sub(1, 1) .. st.label:sub(2):lower()
end

-- The banner's two lines. meter: what the meter shows (lua/pondthumb.lua balance); notice: a word the view has to say;
-- tapped: a quick tap began this cast, and the next tap lets it go.
function M.banner(s, meter, notice, net, tapped)
  if s.phase == "reveal" then return "Nice catch!", "Tap the reel to go again" end
  if notice then
    local first, rest = notice:match("^(.-[.!])%s+(.+)$")
    return first or notice, rest or ""
  end
  if s.phase == "charging" and tapped then return "Tap again", "Tap in the green" end
  if s.phase == "charging" then return meter and meter.value >= meter.low and "Let go!" or "Keep holding...", "Let go in the green" end
  if s.phase == "flying" then return "Nice cast!", "Here it goes" end
  if s.phase == "waiting" then return "Shhh...", "Wait for a bite" end
  if s.phase == "bite" then return "Fish on!", "Tap the reel now" end
  if s.phase == "landing" then return "Almost landed", "Here it comes" end
  if s.phase == "reeling" then return meter and meter.warning and "Let go!" or "Reel it in!", "Hold the reel, stay in the green" end
  if net then return "Scoop a fish", net end
  return "Hold to cast", "Let go in the green"
end

return M

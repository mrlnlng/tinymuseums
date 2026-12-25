-- The hall's meet and greet booth, between the atelier door and the entrance: the one stretch of the hall with
-- depth. Depth runs from -1 (nearest the viewer) through 0 (the hall's own walking line) to 1 (the back of the
-- rug), and there is none at the rug's two ends, so walking out always lands on the line. No Defold calls.
local Art = require "lua.booth_art"

local M = {}

M.X, M.FOOT = -4.4, -0.26 -- the booth's middle and its posts' feet
M.STAND = M.X - 0.9 -- beside the table, clear of its props
-- The table stands in front of everyone; its balloon behind, or it would hide the face of whoever tries a prop on.
M.Z = { rug = 0.14, stage = 0.15, balloon_pink = 0.16, balloon_yellow = 0.17, table = 1.2, prop = 1.21 }
local HALF = 2.6 -- how far along the rug from its middle there is depth
local BACK, FRONT = { lift = 0.24, scale = 0.94 }, { lift = -0.56, scale = 1.12 }
local TAPER, SPEED, EASE = 1.2, 1.7, 10
local PEER_FRONT_Z, PEER_STEP = 0.74, 0.035

local function clamp(v, lo, hi) return math.max(lo, math.min(hi, v)) end

-- How far off the line a visitor at x may stand, 0 to 1.
function M.room(x) return clamp((HALF - math.abs(x - M.X)) / TAPER, 0, 1) end
function M.inside(x) return M.room(x) > 0 end

function M.new() return { d = 0, v = 0, props = 0 } end

-- A tap on the carpet: the depth that puts the feet there (line: the feet's height on the hall's line).
function M.carpet_at(wx, wy, line)
  if not M.inside(wx) or wy < M.FOOT + Art.pieces.rug.y - Art.pieces.rug.h / 2 or wy > line + BACK.lift + 0.2 then return nil end
  local up, room = wy - line, M.room(wx)
  return clamp(up > 0 and up / BACK.lift or -up / FRONT.lift, -room, room)
end

-- Which way to step to reach depth goal, easing in; nil once there.
function M.steer(s, goal)
  if math.abs(goal - s.d) < 0.02 then return nil end
  return clamp((goal - s.d) * 5, -1, 1)
end

-- One frame of s = { d, v }; want: 1 back, -1 forward.
function M.step(s, dt, want, x)
  local room = M.room(x)
  s.v = s.v + (want * SPEED - s.v) * math.min(1, EASE * dt)
  local d = s.d + s.v * dt
  s.d = clamp(d, -room, room)
  if s.d ~= d then s.v = 0 end
  if want == 0 and math.abs(s.v) < 0.02 then s.v = 0 end
end

-- How far the feet are raised and how large the figure is drawn at depth d.
function M.place(d)
  local to, k = d > 0 and BACK or FRONT, math.abs(d)
  return to.lift * k, 1 + (to.scale - 1) * k
end

-- The figure { height, width, centerY, ... } as it stands at depth d.
function M.body(b, d)
  if d == 0 then return b end
  local lift, scale = M.place(d)
  local out = {}
  for k, v in pairs(b) do out[k] = v end
  out.height, out.width = b.height * scale, b.width and b.width * scale
  out.centerY = b.centerY - b.height / 2 + lift + out.height / 2
  return out
end

-- Presence sends depth as 0..1 and leaves out a 0, so the line is 0.5 and the very front just above 0.
M.LINE = 0.5
function M.wire(d) return math.max(0.001, 0.5 + d / 2) end
function M.peer_depth(wire, x)
  local room = M.room(x)
  return clamp((wire - 0.5) * 2, -room, room)
end

-- main/presence/here.lua place: a peer's lift and scale from what they sent and where they are.
function M.peer_place(wire, x) return M.place(M.peer_depth(wire, x)) end

-- Who stands in front of whom: visitors { pid, x, d (wire) } around the local one at depth `own` and z `own_z`.
-- On the line everyone keeps the hall's order: behind the local visitor, a step each.
function M.peer_layers(visitors, own, own_z, step)
  local front, back, z = {}, {}, {}
  for _, v in ipairs(visitors) do
    local p = { pid = v.pid, d = M.peer_depth(v.d, v.x) }
    local list = p.d < own - 0.02 and front or back
    list[#list + 1] = p
  end
  local function nearer(a, b) if a.d ~= b.d then return a.d < b.d end return a.pid < b.pid end
  table.sort(front, nearer)
  table.sort(back, nearer)
  for i, p in ipairs(back) do z[p.pid] = own_z - 0.02 - step * (i - 1) end
  for i, p in ipairs(front) do z[p.pid] = PEER_FRONT_Z + PEER_STEP * (#front - i) end
  return z
end

-- The props, by their bit in the number presence sends. A head takes one hat.
M.PROPS = { "santa", "party", "glasses", "bow", "moustache" }
M.HATS = { santa = true, party = true }
local BIT = {}
for i, name in ipairs(M.PROPS) do BIT[name] = 2 ^ (i - 1) end

-- The bow goes where these characters wear their own, and the red hat over the otter's star: hide those in enabled
-- (lua/rig.lua costumes) while the prop is on.
function M.hide_own_bow(enabled, props)
  if M.wears(props or 0, "santa") and enabled.otter_star then enabled.otter_star = false end
  if not M.wears(props or 0, "bow") then return end
  for _, node in ipairs({ "bowtie", "cat_ribbon" }) do if enabled[node] then enabled[node] = false end end
end

function M.wears(props, name) return math.floor(props / BIT[name]) % 2 == 1 end

function M.toggle(props, name)
  if M.wears(props, name) then return props - BIT[name] end
  if M.HATS[name] then
    for hat in pairs(M.HATS) do if M.wears(props, hat) then props = props - BIT[hat] end end
  end
  return props + BIT[name]
end

-- The prop under a tap where it rests (on the table, and the red hat on its portrait); the nearest when two overlap.
local REACH = 0.08
function M.prop_at(wx, wy)
  local best, distance
  for _, name in ipairs(M.PROPS) do
    local p = Art.pieces[name]
    local dx, dy = math.abs(wx - M.X - p.x) / (p.w / 2 + REACH), math.abs(wy - M.FOOT - p.y) / (p.h / 2 + REACH)
    local d = math.max(dx, dy)
    if d <= 1 and (not distance or d < distance) then best, distance = name, d end
  end
  return best
end

-- The camera for a photo of the whole booth, its rug and the rule-book pillar on a w x h window: its middle and height in world units, and the
-- booth's own rectangle in that view (left, top, width, height as shares of it).
local SHOT = { left = -3, right = 3.15, bottom = -1.15, top = 4.4 }
function M.photo(w, h)
  local sw, sh = SHOT.right - SHOT.left, SHOT.top - SHOT.bottom
  local vh = math.max(sh, sw * h / w)
  local vw = vh * w / h
  return { x = M.X + (SHOT.left + SHOT.right) / 2, y = M.FOOT + (SHOT.bottom + SHOT.top) / 2, w = vw, h = vh,
    crop = { (1 - sw / vw) / 2, (1 - sh / vh) / 2, sw / vw, sh / vh } }
end

return M

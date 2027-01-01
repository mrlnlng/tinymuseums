-- The hall's meet and greet booth: the props a visitor tries on there and the photo of it all. The booth stands
-- where lua/hall_scene.lua puts it, its items under "booth-" keys. No Defold calls.
local Plan = require "lua.hall_plan"

local M = {}

M.X = -4.4 -- in the straight hall; only lua/npc_places.lua still reads it

local REACH_IN = 430 * Plan.U -- either side of its stage
function M.inside(plan, x, y)
  local at = plan.places.photo
  return y >= at.y and math.abs(x - at.x) < REACH_IN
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
M.KEYS = {}
for _, name in ipairs(M.PROPS) do M.KEYS[name] = "booth-" .. name end
local REACH = 9 * Plan.U
function M.prop_at(scene, wx, wy)
  local best, distance
  for _, name in ipairs(M.PROPS) do
    local p = scene.by_key[M.KEYS[name]]
    local d = math.max(math.abs(wx - p.x) / (p.w / 2 + REACH), math.abs(wy - p.y) / (p.h / 2 + REACH))
    if d <= 1 and (not distance or d < distance) then best, distance = name, d end
  end
  return best
end

-- The camera for a photo of the whole booth on a w x h window: its middle and size in world units, and the booth's
-- own rectangle in that view (left, top, width, height as shares of it).
local SHOWN = { "booth-stage", "booth-table", "booth-balloon-pink", "booth-balloon-yellow" }
local EDGE = 18 * Plan.U
function M.photo(scene, w, h)
  local left, right, bottom, top = math.huge, -math.huge, math.huge, -math.huge
  for _, key in ipairs(SHOWN) do
    local it = scene.by_key[key]
    left, right = math.min(left, it.x - it.w / 2), math.max(right, it.x + it.w / 2)
    bottom, top = math.min(bottom, it.y - it.h / 2), math.max(top, it.y + it.h / 2)
  end
  local sw, sh = right - left + 2 * EDGE, top - bottom + 2 * EDGE
  local vh = math.max(sh, sw * h / w)
  local vw = vh * w / h
  return { x = (left + right) / 2, y = (bottom + top) / 2, w = vw, h = vh,
    crop = { (1 - sw / vw) / 2, (1 - sh / vh) / 2, sw / vw, sh / vh } }
end

return M

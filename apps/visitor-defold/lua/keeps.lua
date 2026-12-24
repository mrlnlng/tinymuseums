-- What the visitor wears but does not own (it flies home as they leave the atelier), the box their rig is drawn in, and
-- CSS easing curves. CSS px, y down. No Defold calls.
local Owned = require "lua.owned"

local M = {}

-- { item_id, part, id } for each worn thing that is for sale and not owned.
function M.stamps(look, s)
  if not Owned.ready(s) then return {} end
  local out = {}
  local function add(part, id)
    local item = Owned.item_id(part, id)
    if Owned.price_of(item) then out[#out + 1] = { item_id = item, part = part, id = id } end
  end
  if not Owned.allowed_character(s, look.kind) then add("character", look.kind) end
  if look.costume and not Owned.owns(s, Owned.item_id("costume", look.costume)) then add("costume", look.costume) end
  if look.bow and not Owned.owns(s, Owned.item_id("bow", look.bow)) then add("bow", look.bow) end
  if look.top and not Owned.owns(s, Owned.item_id("costume", look.top)) then add("costume", look.top) end
  if look.shoes and not Owned.owns(s, Owned.item_id("costume", look.shoes)) then add("costume", look.shoes) end
  return out
end

-- The rig canvas's frame per body (rig.ts RIGS frame): the stamps follow the box the rig is drawn in.
local FRAMES = {
  bunny = { width = 1520, top = 48, bottom = 2262, spriteTop = 248, feet = 2162 },
  cat = { width = 1740, top = 100, bottom = 2245, spriteTop = 225, feet = 2145 },
  otter = { width = 1640, top = 100, bottom = 2280, spriteTop = 266, feet = 2170 },
  bruce = { width = 1740, top = 100, bottom = 2262, spriteTop = 250, feet = 2162 },
  cheese = { width = 1740, top = 100, bottom = 2280, spriteTop = 268, feet = 2180 },
}

-- character.ts drawnBox for a rig: x the body's middle and feet_y its feet (CSS px, y down), height the
-- character's height in px (spriteTop to feet, as the old sprite).
function M.drawn_box(kind, x, feet_y, height)
  local f = FRAMES[kind] or FRAMES.bunny
  local fh = f.bottom - f.top
  local canvas = height * fh / (f.feet - f.spriteTop)
  local w = canvas * f.width / fh
  return { x = x - w / 2, y = feet_y - canvas * (f.feet - f.top) / fh, w = w, h = canvas }
end

-- A CSS cubic-bezier(x1, y1, x2, y2) timing function: progress p (0..1) to eased progress.
function M.bezier(x1, y1, x2, y2)
  local function at(a, b, u) return 3 * a * u * (1 - u) ^ 2 + 3 * b * u * u * (1 - u) + u ^ 3 end
  return function(p)
    local lo, hi = 0, 1
    for _ = 1, 30 do
      local mid = (lo + hi) / 2
      if at(x1, x2, mid) < p then lo = mid else hi = mid end
    end
    return at(y1, y2, (lo + hi) / 2)
  end
end

return M

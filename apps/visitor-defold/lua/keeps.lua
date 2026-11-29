-- The atelier's keep stamps (hall/components/AtelierKeeps.tsx, scene/keep-stamps.ts): one beside the
-- visitor for each thing worn but not kept, pressed and held to keep it, and the purse above them.
-- Layout in CSS px, y down, from styles/museum.css .keep-stamp* and .atelier-purse. No Defold calls.
local Owned = require "lua.owned"

local M = {}

M.HOLD = 0.9          -- AtelierKeeps HOLD_MS
M.FACE = 52           -- .keep-stamp-face
M.PRICE_H = 20        -- .keep-stamp-price: 14 px stamp, 2 px padding, 1 px border
M.GAP, M.STEP = 3, 10 -- face to price; one stamp to the next

-- keepStamps: { item_id, part, id, price, state ("locked" | "ready" | "short"), progress }.
function M.stamps(look, s)
  if not Owned.ready(s) then return {} end
  local balance = s.balance or 0
  local out = {}
  local function add(part, id)
    local item = Owned.item_id(part, id)
    local price = Owned.price_of(item)
    if not price then return end
    local state = not s.is_member and "locked" or (balance >= price and "ready" or "short")
    out[#out + 1] = { item_id = item, part = part, id = id, price = price, state = state,
      progress = price == 0 and 1 or math.min(1, balance / price) }
  end
  if not Owned.allowed_character(s, look.kind) then add("character", look.kind) end
  if look.costume and not Owned.owns(s, Owned.item_id("costume", look.costume)) then add("costume", look.costume) end
  if look.bow and not Owned.owns(s, Owned.item_id("bow", look.bow)) then add("bow", look.bow) end
  if look.top and not Owned.owns(s, Owned.item_id("costume", look.top)) then add("costume", look.top) end
  return out
end

-- The price tag's width: the web's measured 46 px for two digits, 49 for three.
function M.price_w(price) return price >= 100 and 49 or 46 end

-- The rig canvas's frame per body (rig.ts RIGS frame): the stamps follow the box the rig is drawn in.
local FRAMES = {
  bunny = { width = 1520, top = 48, bottom = 2262, spriteTop = 248, feet = 2162 },
  cat = { width = 1740, top = 100, bottom = 2245, spriteTop = 225, feet = 2145 },
  otter = { width = 1640, top = 100, bottom = 2280, spriteTop = 266, feet = 2170 },
  bruce = { width = 1740, top = 100, bottom = 2262, spriteTop = 250, feet = 2162 },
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

-- Where the column of n stamps stands beside the visitor's drawn box { x, y, w, h } on a screen W wide:
-- right of them, or left when there is no room (AtelierKeeps follow). Returns its x, y and width.
function M.column(box, stamps, W)
  local width = M.FACE
  for _, st in ipairs(stamps) do width = math.max(width, M.price_w(st.price)) end
  local right = box.x + box.w + 4
  local x = right + width > W - 8 and box.x - width - 4 or right
  return x, math.max(8, box.y + box.h * 0.15), width
end

-- The i-th stamp's face and price rects in a column at x, y of `width`.
function M.stamp_rects(x, y, width, i, price)
  local top = y + (i - 1) * (M.FACE + M.GAP + M.PRICE_H + M.STEP)
  local pw = M.price_w(price)
  return { x = x + (width - M.FACE) / 2, y = top, w = M.FACE, h = M.FACE },
    { x = x + (width - pw) / 2, y = top + M.FACE + M.GAP, w = pw, h = M.PRICE_H }
end

-- The ring's fill: the balance's share of the price, the rest filled while held (fill 0..1).
function M.ring(st, fill) return st.progress + (1 - st.progress) * (fill or 0) end

-- The purse counts down while a stamp is held.
function M.shown(balance, st, fill) return st and math.floor(balance - st.price * fill + 0.5) or balance end

-- .atelier-purse: 14 px from the left, 152 px down (under the map), 6 px by 12 of padding round a
-- 20 px stamp, 5 px gap and the amount. text_w: the amount's width.
function M.purse(text_w, safe_top)
  local w = 1 + 12 + 20 + 5 + text_w + 12 + 1
  return { x = 14, y = 152 + (safe_top or 0), w = w, h = 1 + 6 + 20 + 6 + 1 }
end

-- POST /api/wallet/buy's answer (store.ts isBuyReply) as the member's new snapshot, or nil.
function M.bought(body) return Owned.from_wallet(body) end

return M

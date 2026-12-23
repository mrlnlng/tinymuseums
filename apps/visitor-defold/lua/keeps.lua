-- The atelier's keep stamps (hall/components/AtelierKeeps.tsx, scene/keep-stamps.ts): one beside the
-- visitor for each thing worn but not kept, pressed and held to keep it, and the purse above them.
-- Layout in CSS px, y down, from styles/museum.css .keep-stamp* and .atelier-purse. No Defold calls.
local Owned = require "lua.owned"

local M = {}

M.HOLD = 0.9          -- AtelierKeeps HOLD_MS
M.FACE = 52           -- .keep-stamp-face
M.PRICE_H = 20        -- .keep-stamp-price: 14 px stamp, 2 px padding, 1 px border
M.GAP, M.STEP = 3, 10 -- face to price; one stamp to the next

-- keepStamps: { item_id, part, id, price, state ("locked" | "ready" | "short"), signin, progress }.
-- signin is false while the visitor is still in the demo before letter 4: the stamp stays locked, but
-- the UI does not offer a sign-up yet.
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
      signin = s.account_ask ~= false, progress = price == 0 and 1 or math.min(1, balance / price) }
  end
  if not Owned.allowed_character(s, look.kind) then add("character", look.kind) end
  if look.costume and not Owned.owns(s, Owned.item_id("costume", look.costume)) then add("costume", look.costume) end
  if look.bow and not Owned.owns(s, Owned.item_id("bow", look.bow)) then add("bow", look.bow) end
  if look.top and not Owned.owns(s, Owned.item_id("costume", look.top)) then add("costume", look.top) end
  if look.shoes and not Owned.owns(s, Owned.item_id("costume", look.shoes)) then add("costume", look.shoes) end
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

-- The stamps' CSS animations (globals.css keep-*), as values at t seconds since each began.
-- A CSS cubic-bezier(x1, y1, x2, y2) timing function: progress p (0..1) to eased progress.
local function bezier(x1, y1, x2, y2)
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
M.bezier = bezier
local EASE_IN_OUT, EASE_OUT = bezier(0.42, 0, 0.58, 1), bezier(0, 0, 0.58, 1)
local BACK_OUT = bezier(0.34, 1.56, 0.64, 1)

-- Keyframes { {at, value}, ... } (at 0..1), each segment eased by `ease`.
local function frames(list, p, ease)
  for i = 2, #list do
    local a, b = list[i - 1], list[i]
    if p <= b[1] then return a[2] + (b[2] - a[2]) * ease((p - a[1]) / (b[1] - a[1])) end
  end
  return list[#list][2]
end

-- keep-drop, 380 ms: a new stamp falls 14 px into place from 0.6 size; dy (px down), scale, alpha.
M.DROP = 0.38
function M.drop(t)
  if t >= M.DROP then return 0, 1, 1 end
  local e = BACK_OUT(t / M.DROP)
  return -14 * (1 - e), 0.6 + 0.4 * e, e
end

-- keep-breathe, 1.8 s, forever: a ready stamp's ring swells to 1.08 and fades to 0.75.
function M.breathe(t)
  local p = (t % 1.8) / 1.8
  return frames({ { 0, 1 }, { 0.5, 1.08 }, { 1, 1 } }, p, EASE_IN_OUT), frames({ { 0, 1 }, { 0.5, 0.75 }, { 1, 1 } }, p, EASE_IN_OUT)
end

-- keep-nudge, 420 ms: let go early, the ring flicks a quarter round clockwise and back (degrees).
M.CUE = 0.42
function M.nudge(t)
  if t >= M.CUE then return 0 end
  return frames({ { 0, 0 }, { 0.4, 90 }, { 1, 0 } }, t / M.CUE, EASE_OUT)
end

-- keep-shake, 420 ms (the stamp's face, and the purse): px across.
function M.shake(t)
  if t >= M.CUE then return 0 end
  return frames({ { 0, 0 }, { 0.2, -4 }, { 0.4, 4 }, { 0.6, -4 }, { 0.8, 4 }, { 1, 0 } }, t / M.CUE, EASE_IN_OUT)
end

-- keep-thunk, 650 ms, kept: the face presses down, springs up, then shrinks away; scale, alpha, glow (0..1).
M.THUNK = 0.65
function M.thunk(t)
  local p = math.min(1, t / M.THUNK)
  local scale = frames({ { 0, 1 }, { 0.25, 0.8 }, { 0.55, 1.12 }, { 1, 0.4 } }, p, EASE_OUT)
  return scale, 1 - EASE_OUT(p), frames({ { 0, 0 }, { 0.25, 0 }, { 0.55, 1 }, { 1, 0 } }, p, EASE_OUT)
end

-- keep-hint, 1.4 s after 0.4 s, three times: a ring closing in on the first stamp; scale, alpha (nil when over).
function M.hint(t)
  local u = t - 0.4
  if u < 0 then return 1.3, 0 end
  if u >= 3 * 1.4 then return nil end
  local p = (u % 1.4) / 1.4
  return frames({ { 0, 1.3 }, { 0.25, 1 }, { 0.8, 0.85 }, { 1, 0.85 } }, p, EASE_IN_OUT),
    frames({ { 0, 0 }, { 0.25, 1 }, { 0.8, 1 }, { 1, 0 } }, p, EASE_IN_OUT)
end

return M

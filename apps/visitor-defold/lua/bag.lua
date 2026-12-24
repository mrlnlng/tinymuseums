-- The Costume Atelier's shopping bag: everything tried on that is not owned yet waits in it until it is bought. What is
-- worn is ticked; taken off, it stays in the bag unticked. Drawn by main/atelier/bag.gui_script. All sizes are css px,
-- y down. No Defold calls.
local Owned = require "lua.owned"
local Wardrobe = require "lua.wardrobe"

local M = {}
M.PAD = 22 -- the stitched panel's border
local GAP = 6

function M.new() return { items = {}, pick = {} } end

local function split(item_id) return item_id:match("^(%w+):(.+)$") end
M.split = split

-- Everything a look wears, as catalogue items (a top or shoes are a costume there).
function M.items_of(look)
  local out = {}
  local function add(slot, id) if id then out[#out + 1] = Owned.item_id(slot, id) end end
  add("character", look.kind)
  add("costume", look.costume)
  add("costume", look.top)
  add("costume", look.shoes)
  add("bow", look.bow)
  return out
end

local function set_of(list)
  local set = {}
  for _, id in ipairs(list) do set[id] = true end
  return set
end

local function for_sale(item_id, wallet)
  local slot, id = split(item_id)
  if not id or not Owned.price_of(item_id) or Owned.owns(wallet, item_id) then return false end
  return slot ~= "character" or not Owned.allowed_character(wallet, id)
end

local function has(bag, item_id)
  for _, id in ipairs(bag.items) do if id == item_id then return true end end
  return false
end

-- The bag after the look changed from `before` to `after` (or the wallet arrived: the same look twice). What went on
-- hops in, ticked; what came off is unticked; what is owned by now leaves. Returns the new bag and how many hopped in.
function M.sync(bag, before, after, wallet)
  if not Owned.ready(wallet) then return bag, 0 end
  local out, added = { items = {}, pick = {} }, 0
  for _, id in ipairs(bag.items) do
    if for_sale(id, wallet) then
      out.items[#out.items + 1] = id
      out.pick[id] = bag.pick[id]
    end
  end
  local was, now = set_of(M.items_of(before)), M.items_of(after)
  local on = set_of(now)
  for id in pairs(was) do if not on[id] then out.pick[id] = nil end end
  for _, id in ipairs(now) do
    if for_sale(id, wallet) then
      local new = not has(out, id)
      if new then out.items[#out.items + 1] = id; added = added + 1 end
      if new or not was[id] then out.pick[id] = true end
    end
  end
  return out, added
end

function M.toggle(bag, item_id)
  bag.pick[item_id] = not bag.pick[item_id] or nil
  bag.last = bag.pick[item_id] and item_id or nil
end

function M.picked(bag)
  local out = {}
  for _, id in ipairs(bag.items) do if bag.pick[id] then out[#out + 1] = id end end
  return out
end

function M.total(ids)
  local sum = 0
  for _, id in ipairs(ids) do sum = sum + (Owned.price_of(id) or 0) end
  return sum
end

local function put_on(look, item_id)
  local slot, id = split(item_id)
  if slot == "character" then look.kind = id
  elseif slot == "bow" then look.bow = id
  else
    local l = Wardrobe.put_on(look, id)
    look.costume, look.top, look.shoes = l.costume, l.top, l.shoes
  end
end

-- What the picture beside the list wears: the look, less what is in the bag unticked, plus what is ticked. Of two ticked
-- things for one place the last one tapped shows.
function M.preview(look, bag, ids)
  local out = { kind = look.kind, costume = look.costume, bow = look.bow, top = look.top, shoes = look.shoes }
  local function off(item_id) return has(bag, item_id) and not bag.pick[item_id] end
  if off("character:" .. out.kind) then out.kind = "bunny" end
  if out.bow and off("bow:" .. out.bow) then out.bow = nil end
  for _, place in ipairs({ "costume", "top", "shoes" }) do
    if out[place] and off("costume:" .. out[place]) then out[place] = nil end
  end
  local on = set_of(M.items_of(out))
  for _, id in ipairs(ids or M.picked(bag)) do if not on[id] and id ~= bag.last then put_on(out, id) end end
  if bag.last and (not ids or set_of(ids)[bag.last]) then put_on(out, bag.last) end
  return out
end

-- Kept on the device between visits: "bow:lure-hat*,costume:kiki", a star for a tick.
function M.encode(bag)
  local out = {}
  for _, id in ipairs(bag.items) do out[#out + 1] = id .. (bag.pick[id] and "*" or "") end
  return table.concat(out, ",")
end

function M.parse(raw)
  local bag = M.new()
  for part in tostring(raw or ""):gmatch("[^,]+") do
    local id, star = part:match("^([%w%-]+:[%w%-]+)(%*?)$")
    if id and Owned.price_of(id) and not has(bag, id) then
      bag.items[#bag.items + 1] = id
      bag.pick[id] = star == "*" or nil
    end
  end
  return bag
end

-- A price tag: the price while anything on the stand is still for sale, "Yours" once it all is owned, nil until known.
function M.tag(ids, wallet)
  if not Owned.ready(wallet) then return nil end
  for _, id in ipairs(ids) do if for_sale(id, wallet) then return tostring(Owned.price_of(id)) end end
  return "Yours", true
end

-- Where the checkout goes. safe: { left, right, top, bottom }; bar: how far down the toolbar reaches (0 when hidden);
-- view: "confirm" | "done"; lines: how many rows. Beside each other on anything wide, stacked on an upright phone.
function M.plan(W, H, safe, bar, view, lines)
  local left, right = math.max(14, safe.left or 0), math.max(14, safe.right or 0)
  local floor = H - math.max(10, safe.bottom or 0)
  local done = view == "done"
  local at = { side = W >= 560 or W > H * 1.2, short = H < 460 }
  local short = at.short
  local row_h = short and 44 or 52
  local list = math.max(0, lines * (row_h + GAP) - GAP)
  local button = short and 50 or at.side and 68 or 62
  at.ribbon_h = short and 48 or 72
  local over = math.floor(at.ribbon_h * 0.54)
  local ceiling = math.max(safe.top or 0, 6) + over
  local px, top, bottom = short and 26 or 36, short and 28 or 56, short and 20 or 28

  local x, y, w, h
  local cx, cy, cw, ch -- the words' column
  if at.side then
    w = math.min(740, W - left - right)
    h = math.min(448, floor - ceiling)
    x = left + (W - left - right - w) / 2
    y = ceiling + math.max(0, (floor - ceiling - h) / 2)
    -- Clear of the toolbar where there is room for both.
    y = math.max(y, math.min(floor - h, bar + over + 4))
    local card = math.min(250, w * 0.32)
    at.card = { x = x + px, y = y + top, w = card, h = h - top - bottom }
    local gap = short and 18 or 28
    cx, cy, cw, ch = x + px + card + gap, y + top, w - 2 * px - card - gap, h - top - bottom
  else
    w = math.min(440, W - left - right)
    px, top, bottom = 26, 40, 26
    ceiling = math.max(ceiling, bar + over + 4)
    local room = floor - ceiling
    local rest = done and math.min(list, 168) + 12 + 104 + 12 + button or 22 + 10 + math.min(list, 226) + 12 + 24 + 12 + button
    local card = math.max(120, math.min(230, room - top - bottom - rest - 12))
    h = math.min(room, top + card + 12 + rest + bottom)
    x = left + (W - left - right - w) / 2
    y = ceiling + math.max(0, (room - h) / 2)
    local card_w = math.min(w - 2 * px, 250)
    at.card = { x = x + (w - card_w) / 2, y = y + top, w = card_w, h = card }
    cx, cy, cw, ch = x + px, y + top + card + 12, w - 2 * px, h - top - card - 12 - bottom
  end
  at.panel = { x = x, y = y, w = w, h = h }
  local rw = math.min(at.ribbon_h * 5.41, w - 100)
  at.ribbon = { x = x + (w - rw) / 2, y = y - over, w = rw, h = at.ribbon_h }
  at.close = { x = x + w - 34, y = y - (short and 14 or 22), w = 50, h = 53 }
  if at.close.x + 50 > W - 4 then at.close.x = W - 54 end

  at.row_h, at.gap = row_h, GAP
  at.buttons = { x = cx, y = cy + ch - button, w = cw, h = button }
  local free
  if done then
    local note = short and 58 or 104
    local list_h = math.min(list, ch - button - note - 16, 226)
    free = (ch - button - note - list_h) / 2
    at.list = { x = cx, y = cy, w = cw, h = list_h }
    at.note = { x = cx, y = cy + list_h + free, w = cw, h = note }
  else
    local hint = short and 0 or 22
    local gaps = short and 2 or 3
    local list_h = math.max(row_h, math.min(list, 226, ch - button - 24 - hint - gaps * 8))
    free = (ch - button - 24 - hint - list_h) / gaps
    at.hint = not short and { x = cx, y = cy, w = cw, h = hint } or nil
    local ly = cy + (short and 0 or hint + free)
    at.list = { x = cx, y = ly, w = cw, h = list_h }
    at.money = { x = cx, y = ly + list_h + free, w = cw, h = 24 }
  end
  at.max_scroll = math.max(0, list - at.list.h)
  return at
end

-- The bag's little hop as something lands in it, t in 0..1: px down, turn (degrees, for a hop to the right), scale.
function M.hop(t)
  local function mix(a, b, f) f = 1 - (1 - f) * (1 - f); return a + (b - a) * f end
  if t <= 0 or t >= 1 then return 0, 0, 1 end
  if t < 0.35 then local f = t / 0.35; return mix(0, -9, f), mix(0, 7, f), mix(1, 1.08, f) end
  if t < 0.7 then local f = (t - 0.35) / 0.35; return mix(-9, 2, f), mix(7, 0, f), mix(1.08, 1, f) end
  return mix(2, 0, (t - 0.7) / 0.3), 0, 1
end

return M

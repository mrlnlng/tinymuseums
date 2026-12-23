-- The atelier's choices in Lua: the closet's wheels (scene/closet.ts), the mirror's characters
-- (scene/mirror.ts), the clothing layers (scene/layers.ts), the look from the outfit slot and the slot
-- after a change (scene/wardrobe.ts lookOf, restampChanged), and the PUT /api/me/slots/outfit body.
-- No Defold calls.
local Outfit = require "lua.outfit"

local M = {}

M.COSTUMES = { "kiki", "cardigan-red", "sweater-carrot", "sweater-bear", "shirt-yellow", "scarf-purple", "blue-floral", "flower-crown",
  "gold-sequin", "gold-cape", "hibiscus-blue", "hibiscus-yellow", "hibiscus-pink", "blue-cap", "daisy-clip", "bow-purple", "tutu", "lure-hat", "cowboy-boots", "cheese-outfit", "fish-cap" }
-- false stands for nothing worn in that place (a Lua list cannot hold nil).
M.OUTFITS = { false, "kiki", "cardigan-red", "sweater-carrot", "sweater-bear", "shirt-yellow", "scarf-purple", "blue-floral", "gold-sequin", "gold-cape", "tutu", "cheese-outfit", "cowboy-boots" }
M.HEADPIECES = { false, "kiki", "flower-crown", "hibiscus-blue", "hibiscus-yellow", "hibiscus-pink", "blue-cap", "daisy-clip", "bow-purple", "lure-hat", "fish-cap" }
M.MIRROR_KINDS = { "bunny", "cat", "otter", "bruce", "cheese" }
M.CHARACTER_NAMES = { bunny = "the bunny", cat = "Jiji", otter = "the otter", bruce = "Bruce", cheese = "Cheese" }

local known = {}
for _, id in ipairs(M.COSTUMES) do known[id] = true end

local function wrap(i, n) return i % n end -- Lua's % is already never negative for n > 0

-- An id or nil at any position, either way round the wheel.
function M.choice_at(list, position) return list[wrap(position, #list) + 1] or nil end

function M.position_of(list, id)
  for i, v in ipairs(list) do if v == (id or false) then return i - 1 end end
  return 0
end

function M.kind_at(position) return M.MIRROR_KINDS[wrap(position, #M.MIRROR_KINDS) + 1] end

-- mirror.ts settle: one along for a drag past a fifth of the slide or a quick flick, never more.
function M.settle(position, drag_px, slide_px, velocity)
  velocity = velocity or 0
  local function sign(v) return v > 0 and 1 or (v < 0 and -1 or 0) end
  local far = math.abs(drag_px) > slide_px * 0.2
  local flick = math.abs(velocity) > 0.4 and sign(velocity) == sign(drag_px)
  if drag_px == 0 or (not far and not flick) then return position end
  return position - sign(drag_px)
end

-- Layers: { costume = id|nil, top = id|nil, shoes = id|nil }.
function M.layer_of(id) return Outfit.is_shoes(id) and "shoes" or Outfit.is_top(id) and "top" or "costume" end

function M.put_on(l, id)
  if M.layer_of(id) == "shoes" then return { costume = l.costume, top = l.top, shoes = id } end
  if M.layer_of(id) == "top" then
    return { costume = not Outfit.CLASHES_WITH_TOP[l.costume or ""] and l.costume or nil, top = id, shoes = l.shoes }
  end
  return { costume = id, top = not Outfit.CLASHES_WITH_TOP[id] and l.top or nil, shoes = l.shoes }
end

function M.take_off(l, id)
  return { costume = l.costume ~= id and l.costume or nil, top = l.top ~= id and l.top or nil,
    shoes = l.shoes ~= id and l.shoes or nil }
end

function M.is_worn(l, id) return id ~= nil and (l.costume == id or l.top == id or l.shoes == id) end

function M.toggle(l, id) return M.is_worn(l, id) and M.take_off(l, id) or M.put_on(l, id) end

-- A wish per layer may clash (the cape under a cardigan): the layer chosen last wins.
function M.settle_clash(l, last)
  if l.top == nil or not Outfit.CLASHES_WITH_TOP[l.costume or ""] then return l end
  if last == "top" then return { costume = nil, top = l.top, shoes = l.shoes } end
  return { costume = l.costume, top = nil, shoes = l.shoes }
end

-- wardrobe.ts lookOf: what the slot says is worn, unknown pieces dropped.
function M.look_of(doc)
  local function k(r) return r.v ~= Outfit.NULL and known[r.v] and r.v or nil end
  return { kind = doc.character.v, costume = k(doc.costume), bow = k(doc.bow), top = k(doc.top), shoes = k(doc.shoes) }
end

-- The slot after a change to `look`: only the places that changed are restamped (now_ms: wall clock).
function M.dress(doc, look, now_ms)
  local out = { character = doc.character, costume = doc.costume, bow = doc.bow, top = doc.top, shoes = doc.shoes }
  if look.kind ~= doc.character.v then out.character = Outfit.restamp(doc.character, look.kind, now_ms) end
  for _, place in ipairs({ "costume", "bow", "top", "shoes" }) do
    local v = look[place] == nil and Outfit.NULL or look[place]
    if v ~= doc[place].v then out[place] = Outfit.restamp(doc[place], v, now_ms) end
  end
  return out
end

-- The PUT body. Encoded here because Defold's json.encode cannot write null. Ids are [a-z0-9-].
function M.body(doc)
  local function reg(r)
    return ('{"v":%s,"at":%.0f}'):format(r.v == Outfit.NULL and "null" or ('"' .. r.v .. '"'), r.at)
  end
  return ('{"version":%d,"doc":{"character":%s,"costume":%s,"bow":%s,"top":%s,"shoes":%s}}'):format(Outfit.VERSION,
    reg(doc.character), reg(doc.costume), reg(doc.bow), reg(doc.top), reg(doc.shoes))
end

return M

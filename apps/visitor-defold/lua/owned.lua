-- What the visitor keeps, for the atelier: the prices from lua/catalog.lua, features/economy/lib/ownership.ts
-- (owns, allowedCharacter, walletReady) and hall/scene/wardrobe.ts ownedLook / keep-stamps.ts keepStamps.
-- A snapshot is { is_member, balance (nil until the wallet arrives), items = { itemId, ... } }. No Defold calls.
local Catalog = require "lua.catalog"
local Outfit = require "lua.outfit"
local Wardrobe = require "lua.wardrobe"

local M = {}

M.FREE_CHARACTERS = { bunny = true, cat = true }

-- A guest has nothing to wait for; a member's wallet is ready once its balance has arrived.
M.GUEST = { is_member = false, items = {} }

function M.item_id(slot, id) return slot .. ":" .. id end
M.price_of = Catalog.price_of

function M.owns(s, item_id)
  if not s then return false end
  for _, v in ipairs(s.items) do if v == item_id then return true end end
  return false
end

function M.allowed_character(s, kind) return M.FREE_CHARACTERS[kind] == true or M.owns(s, M.item_id("character", kind)) end
function M.ready(s) return s ~= nil and (not s.is_member or s.balance ~= nil) end

-- The look with whatever is not kept taken off (a top or shoes are a costume in the catalog).
function M.owned_look(look, s)
  if not M.ready(s) then return look end
  local function piece(slot, id) return id ~= nil and M.owns(s, M.item_id(slot, id)) and id or nil end
  return { kind = M.allowed_character(s, look.kind) and look.kind or "bunny",
    costume = piece("costume", look.costume), bow = piece("bow", look.bow), top = piece("costume", look.top),
    shoes = piece("costume", look.shoes) }
end

function M.changed(a, b) return a.kind ~= b.kind or a.costume ~= b.costume or a.bow ~= b.bow or a.top ~= b.top or a.shoes ~= b.shoes end

local PLACES = { "kind", "costume", "bow", "top", "shoes" }

-- What to save while `look` is tried on: the pieces that are kept, and in the place of one that is not, what
-- `saved` wore there. The cape and a top push each other off, so an unpaid one gives back what it pushed.
function M.keep(look, saved, s)
  local kept, before = M.owned_look(look, s), M.owned_look(saved, s)
  local out = {}
  for _, place in ipairs(PLACES) do
    out[place] = kept[place]
    if kept[place] ~= look[place] then out[place] = before[place] end
  end
  if kept.costume ~= look.costume and Outfit.CLASHES_WITH_TOP[look.costume] then out.top = before.top end
  if kept.top ~= look.top and Outfit.CLASHES_WITH_TOP[before.costume or ""] and look.costume == nil then out.costume = before.costume end
  local l = Wardrobe.settle_clash(out, kept.top and "top" or "costume")
  out.costume, out.top = l.costume, l.top
  return out
end

-- `look` after what is saved went from `before` to `after` somewhere else (the backpack, another tab, signing in):
-- only the places that changed follow, so the rest of what is being tried on stays on.
function M.follow(look, before, after)
  local out, last = {}, "costume"
  for _, place in ipairs(PLACES) do
    out[place] = look[place]
    if after[place] ~= before[place] then
      out[place] = after[place]
      if place == "top" and after.top then last = "top" end
    end
  end
  local l = Wardrobe.settle_clash(out, last)
  out.costume, out.top = l.costume, l.top
  return out
end

-- The price shown under the closet's middle piece: nil when it is nothing or already kept.
function M.price_tag(s, slot, id)
  if id == nil then return nil end
  local item = M.item_id(slot, id)
  if M.owns(s, item) then return nil end
  return M.price_of(item)
end

return M

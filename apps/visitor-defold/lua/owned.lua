-- What the visitor keeps, for the atelier: the prices from lua/catalog.lua, features/economy/lib/ownership.ts
-- (owns, allowedCharacter, walletReady) and hall/scene/wardrobe.ts ownedLook / keep-stamps.ts keepStamps.
-- A snapshot is { is_member, balance (nil until the wallet arrives), items = { itemId, ... } }. No Defold calls.
local Catalog = require "lua.catalog"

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

-- The price shown under the closet's middle piece: nil when it is nothing or already kept.
function M.price_tag(s, slot, id)
  if id == nil then return nil end
  local item = M.item_id(slot, id)
  if M.owns(s, item) then return nil end
  return M.price_of(item)
end

return M

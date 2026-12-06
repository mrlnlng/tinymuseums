-- What the visitor keeps, for the atelier: the prices from lua/catalog.lua, features/economy/lib/ownership.ts
-- (owns, allowedCharacter, walletReady) and hall/scene/wardrobe.ts ownedLook / keep-stamps.ts keepStamps.
-- A snapshot is { is_member, balance (nil until the wallet arrives), items = { itemId, ... } }. No Defold calls.
local Catalog = require "lua.catalog"

local M = {}

M.FREE_CHARACTERS = { bunny = true, cat = true }

-- A guest has nothing to wait for; a member's wallet is ready once its balance has arrived.
M.GUEST = { is_member = false, items = {} }

function M.item_id(slot, id) return slot .. ":" .. id end
-- The owner's closet pieces, until the generated catalog carries them (the entries to add are reported
-- with the art). Catalog.price_of wins as soon as the generated file has them.
local NEW_PRICES = { ["costume:shirt-yellow"] = 80, ["costume:scarf-purple"] = 60, ["bow:bow-purple"] = 60 }
function M.price_of(item_id) return Catalog.price_of(item_id) or NEW_PRICES[item_id] end

function M.owns(s, item_id)
  if not s then return false end
  for _, v in ipairs(s.items) do if v == item_id then return true end end
  return false
end

function M.allowed_character(s, kind) return M.FREE_CHARACTERS[kind] == true or M.owns(s, M.item_id("character", kind)) end
function M.ready(s) return s ~= nil and (not s.is_member or s.balance ~= nil) end

-- The look with whatever is not kept taken off (a top is a costume in the catalog).
function M.owned_look(look, s)
  if not M.ready(s) then return look end
  local function piece(slot, id) return id ~= nil and M.owns(s, M.item_id(slot, id)) and id or nil end
  return { kind = M.allowed_character(s, look.kind) and look.kind or "bunny",
    costume = piece("costume", look.costume), bow = piece("bow", look.bow), top = piece("costume", look.top) }
end

function M.changed(a, b) return a.kind ~= b.kind or a.costume ~= b.costume or a.bow ~= b.bow or a.top ~= b.top end

-- The price shown under the closet's middle piece: nil when it is nothing or already kept.
function M.price_tag(s, slot, id)
  if id == nil then return nil end
  local item = M.item_id(slot, id)
  if M.owns(s, item) then return nil end
  return M.price_of(item)
end

return M

-- What the visitor keeps, for the atelier: packages/core economy/catalog.ts (the prices of what the
-- atelier shows), features/economy/lib/ownership.ts (owns, allowedCharacter, walletReady) and
-- hall/scene/wardrobe.ts ownedLook / keep-stamps.ts keepStamps. A snapshot is
-- { is_member, balance (nil until the wallet arrives), items = { itemId, ... } }. No Defold calls.
local M = {}

M.PRICES = {
  ["bow:kiki"] = 60, ["bow:flower-crown"] = 60, ["bow:hibiscus-blue"] = 60, ["bow:hibiscus-yellow"] = 60,
  ["bow:hibiscus-pink"] = 60, ["bow:blue-cap"] = 60, ["bow:daisy-clip"] = 60,
  ["costume:cardigan-red"] = 80, ["costume:kiki"] = 120, ["costume:blue-floral"] = 120,
  ["costume:gold-sequin"] = 120, ["costume:gold-cape"] = 180, ["costume:tutu"] = 120,
  ["character:otter"] = 250, ["character:bruce"] = 250,
}
M.FREE_CHARACTERS = { bunny = true, cat = true }

-- A guest has nothing to wait for; a member's wallet is ready once its balance has arrived.
M.GUEST = { is_member = false, items = {} }

function M.item_id(slot, id) return slot .. ":" .. id end
function M.price_of(item_id) return M.PRICES[item_id] end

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

-- GET /api/wallet's answer (store.ts isWalletView) as a member's snapshot, or nil.
function M.from_wallet(body)
  if type(body) ~= "table" or type(body.balance) ~= "number" or type(body.items) ~= "table" then return nil end
  local items = {}
  for _, v in ipairs(body.items) do
    if type(v) ~= "string" then return nil end
    items[#items + 1] = v
  end
  return { is_member = true, balance = body.balance, items = items }
end

return M

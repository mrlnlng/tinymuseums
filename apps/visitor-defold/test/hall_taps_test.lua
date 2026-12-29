local Hall = require "lua.hall"
local Taps = require "lua.hall_taps"
local hit = require "main.hit"

hit.loader = function(path)
  local f = io.open("assets" .. path:gsub("^/assets", ""), "rb")
  if not f then return nil end
  local s = f:read("*a")
  f:close()
  return s
end

local function page(n, total)
  local slots = {}
  for i = 0, n - 1 do
    slots[#slots + 1] = { index = i, display = { pieceId = ("%08d-x"):format(i), title = "t", canvas = { w = 2.0525, h = 2.9 } } }
  end
  return { epochId = 33, slots = slots, nextIndex = nil, totalSlots = total }
end

-- A hall whose coin choice is fixed: rolls are side, index, spot.
local function hall(rolls)
  local h = Hall.new({})
  local i = 0
  h.random = function() i = i + 1 return rolls[i] end
  h:add_page(page(4, 4))
  return h
end

test("hall taps: what each item earns, sounds and opens (room.ts tap)", function()
  local r = Taps.react({ coin = true, name = "coin" })
  eq(r.sound, "coin"); eq(r.earn.source, "coin"); eq(r.open, "coin")
  r = Taps.react({ piece_id = "abc", name = "piece-abc" })
  eq(r.earn.source, "art"); eq(r.earn.piece_id, "abc"); eq(r.open, "viewer"); eq(r.sound, "painting-open")
  r = Taps.react({ name = "pedestal-1", voice = "owl" })
  eq(r.sound, "owl"); eq(r.earn.feature, "statue")
  r = Taps.react({ name = "cafe-cat" })
  eq(r.sound, "cafe-hello"); eq(r.earn.source, "secret"); eq(r.earn.feature, "cafe_cat")
  r = Taps.react({ name = "matcha" })
  eq(r.sound, "click"); eq(r.earn.feature, "matcha")
  r = Taps.react({ name = "guest-board" })
  eq(r.sound, "open"); eq(r.open, "guestboard"); eq(r.earn, nil)
  r = Taps.react({ name = "gift-shop-button", url = "https://www.inspiratiq.art/" })
  eq(r.open, "url"); eq(r.url, "https://www.inspiratiq.art/"); eq(r.earn, nil)
  eq(Taps.react({ name = "door" }).sound, "click")
  eq(Taps.react({ name = "door" }).open, "leave"); eq(Taps.react({ name = "door" }).track, "leave")
  eq(Taps.react({ name = "door", to = "atelier" }).open, nil) -- a door to a room: hall.script goes through it
  eq(Taps.react({ name = "matcha" }).track, "matcha"); eq(Taps.react({ coin = true }).track, "coin")
  r = Taps.react({ name = "help-cat-1" })
  eq(r.sound, "open"); eq(r.earn.source, "secret"); eq(r.earn.feature, "help")
  eq(Taps.react(nil).sound, nil)
end)

test("hall coin: chosen once from the first page, and gone once found", function()
  local h = hall({ 0.7, 0.3, 0.2 }) -- right side, slot 1, the frame
  h:choose_coin(4)
  eq(h.coin.index, 1); eq(h.coin.side, 1); eq(h.coin.spot, "frame")
  h:choose_coin(4)
  eq(h.coin.index, 1)
  h:find_coin(); ok(h.coin.found and not h.coin.gone)
  h:coin_gone(); ok(h.coin.gone)
end)

test("hall coin: a tap on the coin finds it even where the pedestal in front of it is painted", function()
  local items = { { name = "coin", coin = true, interactive = true, mask = false, x = 0, y = 1, w = 0.3, h = 0.3, z = 0 } }
  local coin, pedestal
  for _, it in ipairs(items) do
    if it.coin then coin = it end
  end
  ok(coin)
  -- Any interactive item in front of the coin that covers its centre (room.ts tests hitTestCoin before
  -- hitTestPedestal, whatever is nearer).
  pedestal = { name = "pedestal-front", x = coin.x, y = coin.y, w = coin.w * 4, h = coin.h * 4, z = coin.z + 1,
    interactive = true, mask = false }
  items[#items + 1] = pedestal
  eq(hit.pick(items, coin.x, coin.y).name, "coin")
  -- Off the coin, the pedestal still takes the tap.
  eq(hit.pick(items, coin.x + coin.w * 1.5, coin.y).name, "pedestal-front")
end)

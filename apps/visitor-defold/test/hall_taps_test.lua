local Hall = require "lua.hall"
local Taps = require "lua.hall_taps"
local hit = require "main.hit"
local Window = require "lua.hall_window"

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

local function by_key(items)
  local out = {}
  for _, it in ipairs(items) do out[it.key] = it end
  return out
end

test("hall coin: chosen once from the first page, peeking from behind that painting's frame", function()
  local h = hall({ 0.7, 0.3, 0.2 }) -- right side, slot 1, the frame
  eq(h.coin.index, 1); eq(h.coin.side, 1); eq(h.coin.spot, "frame")
  h:add_page(page(4, 4))
  eq(h.coin.index, 1) -- a second page never moves it
  local layout, items = h:build()
  local k, kh = by_key(items).k, by_key(items).kh
  local p = by_key(items).p2
  ok(k and kh, "drawn and tap target")
  near(k.z, -0.05, 1e-9)
  -- coin.ts attach: wall.width/2 - margin - hidden + width/2 from the painting's centre.
  near(k.x - p.x, p.w / 2 - 0.093 * p.w - 0.45 * 0.3 + 0.15, 1e-9)
  near(k.y, 0.47 + p.h * 0.35, 1e-9)
  -- The tap target is the part outside the painted frame only, in front of the painting.
  near(kh.x - kh.w / 2, p.x + p.w / 2 - 0.093 * p.w, 1e-9)
  near(kh.w, 0.55 * 0.3, 1e-9)
  ok(kh.z > p.z and kh.pick_only and kh.coin)
  eq(hit.pick(items, kh.x, kh.y), kh)
  eq(hit.pick(items, k.x - 0.1, k.y).piece_id, p.piece_id) -- the hidden part is the painting's
  eq(layout.totalLength > 0, true)
end)

test("hall coin: behind the next pedestal when there is one, and gone once found", function()
  local h = hall({ 0.2, 0.3, 0.9 }) -- left side, slot 1, the pedestal after it
  local layout, items = h:build()
  local k = by_key(items).k
  local p2 = by_key(items).p2
  near(k.x, p2.x + p2.w / 2 + 1.2 / 2 - 0.2, 1e-9)
  ok(k.interactive and k.coin and not by_key(items).kh)
  h:find_coin()
  local _, after = h:build()
  -- Found: still drawn while CoinFound shows, but no longer a coin to tap; gone once it has spun away.
  ok(by_key(after).k and not by_key(after).k.coin and not by_key(after).k.interactive and not by_key(after).kh)
  h:coin_gone()
  _, after = h:build()
  ok(not by_key(after).k and not by_key(after).kh)
  eq(#layout.pedestalX > 0, true)
end)

test("hall taps: a safe camera move keeps the tap order; crossing a real bound adds the slot", function()
  local h = Hall.new({})
  h.random = function() return 0.99 end
  h:add_page(page(8, 8))
  local _, built = h:build()
  -- The slots and the lobby's own things; the member door at the lobby's far end (lua/hall.lua
  -- MEMBER_DOOR) and its padlock would make their leaving the first bound crossed from here.
  local items = {}
  for _, it in ipairs(built) do if not it.member_door and it.key ~= "mk" then items[#items + 1] = it end end
  local function taps(cx, half)
    local out = {}
    for _, it in ipairs(Hall.near(items, cx, half)) do out[#out + 1] = it end
    table.sort(out, function(a, b) if a.z ~= b.z then return a.z < b.z end return a.x < b.x end)
    local keys = {}
    for i, it in ipairs(out) do keys[i] = it.key end
    return table.concat(keys, ","), #out
  end
  local lo, hi = Window.bounds(items, 0, 6)
  local before, n = taps(0, 6)
  -- The pure helper says these are the same set, and the tap order (z then x) is identical.
  eq(taps((lo + hi) / 2, 6), before)
  ok(not Window.stale(lo, hi, hi))
  local after, m = taps(hi + 0.01, 6)
  ok(m > n and after ~= before)
  ok(Window.stale(lo, hi, hi + 0.01))
end)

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
  r = Taps.react({ name = "gift-shop-button", url = Hall.GIFT_SHOP_URL })
  eq(r.open, "url"); eq(r.url, "https://www.inspiratiq.art/"); eq(r.earn, nil)
  eq(Taps.react({ name = "door" }).sound, "click")
  eq(Taps.react({ name = "door" }).open, "leave"); eq(Taps.react({ name = "door" }).track, "leave")
  eq(Taps.react({ name = "door", to = "atelier" }).open, nil) -- a door to a room: hall.script goes through it
  eq(Taps.react({ name = "matcha" }).track, "matcha"); eq(Taps.react({ coin = true }).track, "coin")
  r = Taps.react({ name = "help-cat-1" })
  eq(r.sound, "open"); eq(r.earn.source, "secret"); eq(r.earn.feature, "help")
  eq(Taps.react(nil).sound, nil)
end)

test("hall taps: the cat behind the counter, the matcha on it, the board behind the beanbag", function()
  local h = Hall.new({})
  h.random = function() return 0.99 end
  local slots = {}
  for i = 0, 25 do slots[#slots + 1] = { index = i, display = { pieceId = ("%08d-x"):format(i), title = "t", canvas = { w = 2.0525, h = 2.9 } } } end
  h:add_page({ epochId = 33, slots = slots, nextIndex = nil, totalSlots = 26 })
  local layout, items = h:build()
  local by = by_key(items)
  local cat, cup, board = by.c6, by.c7, by.b1
  ok(layout.cafeX and cat and cup and board)
  -- The cat's head, above the counter.
  eq(hit.pick(items, cat.x, cat.y + cat.h * 0.3).name, "cafe-cat")
  -- The cup on the counter, in front of the cat.
  eq(hit.pick(items, cup.x, cup.y).name, "matcha")
  -- The board's top, above the beanbag.
  eq(hit.pick(items, board.x, board.y + board.h * 0.3).name, "guest-board")
  -- The gift shop's button is a link.
  eq(hit.pick(items, by.g6.x, by.g6.y).url, Hall.GIFT_SHOP_URL)
end)

test("hall coin: a tap on the coin finds it even where the pedestal in front of it is painted", function()
  local h = hall({ 0.2, 0.3, 0.9 }) -- left side, slot 1, the pedestal after it
  local _, items = h:build()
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

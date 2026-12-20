-- Vectors from apps/web/src/features/hall/scene/layout.test.ts.
local Layout = require "lua.layout"
local C = require "lua.config"

local function paintings(n) local t = {} for i = 1, n do t[i] = 2.63 end return t end
local function room_at(l, x) for _, r in ipairs(l.rooms) do if x >= r.startX and x < r.endX then return r end end end

test("layout: rooms tile the hall end to end, starting at the entrance", function()
  for _, l in ipairs({ Layout.compute(paintings(5), true), Layout.compute(paintings(25), false), Layout.compute(paintings(40), true) }) do
    eq(l.rooms[1].kind, "entrance"); eq(l.rooms[1].startX, C.lobby.minX)
    for i = 2, #l.rooms do eq(l.rooms[i].startX, l.rooms[i - 1].endX); ok(l.rooms[i].endX > l.rooms[i].startX) end
  end
end)

test("layout: gallery rooms stay within the size limit", function()
  for _, r in ipairs(Layout.compute(paintings(40), true).rooms) do
    if r.kind == "gallery" then ok(r.endX - r.startX <= C.galleryRoom.maxWidth + C.piece.gap, r.key) end
  end
end)

test("layout: paintings, pedestals and landmarks fall in rooms of the right kind", function()
  local l = Layout.compute(paintings(25), true)
  for _, x in ipairs(l.centerX) do eq(room_at(l, x).kind, "gallery") end
  for _, x in ipairs(l.pedestalX) do eq(room_at(l, x).kind, "gallery") end
  eq(room_at(l, l.cafeX).kind, "cafe"); eq(room_at(l, l.guestBoardX).kind, "funZone")
  ok(l.centerX[5] < l.cafeX and l.cafeX < l.centerX[6])
  ok(l.centerX[C.funZone.after + 1] < l.guestBoardX and l.guestBoardX < l.centerX[C.funZone.after + 2], "the Fun Zone follows the third painting")
  eq(room_at(l, l.giftShopX - 0.01).kind, "giftShop"); eq(room_at(l, C.lobby.startX).kind, "entrance")
end)

test("layout: a small hall puts the cafe and gift shop after its last gallery", function()
  local kinds = {}
  for _, r in ipairs(Layout.compute(paintings(5), true).rooms) do kinds[#kinds + 1] = r.kind end
  eq(table.concat(kinds, ","), "entrance,gallery,funZone,gallery,cafe,giftShop")
end)

test("layout: keys of earlier rooms stay the same as more paintings arrive", function()
  local early, later = Layout.compute(paintings(12)).rooms, Layout.compute(paintings(24)).rooms
  for i = 1, #early - 1 do
    eq(later[i].key, early[i].key); eq(later[i].startX, early[i].startX); eq(later[i].endX, early[i].endX)
  end
  eq(later[#early].key, early[#early].key)
end)

test("layout: paintings, cafe and gift shop step round doors", function()
  local doors = { { x = 12, width = 1.96 }, { x = 40, width = 2.6 } }
  local l = Layout.compute(paintings(25), true, doors)
  for _, x in ipairs(l.centerX) do for _, d in ipairs(doors) do ok(math.abs(x - d.x) >= 2.63 / 2 + d.width / 2) end end
  for _, x in ipairs(l.pedestalX) do for _, d in ipairs(doors) do ok(math.abs(x - d.x) > d.width / 2) end end
  ok(l.totalLength > Layout.compute(paintings(25), true).totalLength)
  ok(Layout.compute(paintings(3), false, { { x = 90, width = 2 } }).totalLength > 91)
end)

test("layout: a door under a painting lifts only that painting", function()
  local plain = Layout.compute(paintings(6), true)
  local under = Layout.compute(paintings(6), true, { { x = plain.centerX[3], width = 0.6, top = 0.6 } })
  for i = 1, 6 do eq(under.centerX[i], plain.centerX[i]); eq(plain.lift[i], 0) end
  ok(under.lift[3] > 0.1)
  for i = 1, 6 do if i ~= 3 then eq(under.lift[i], 0) end end
end)

test("layout: the Fun Zone stands early and stays put as pages of paintings arrive", function()
  local early, later = Layout.compute(paintings(12)), Layout.compute(paintings(26), true)
  ok(early.guestBoardX and early.cafeX, "both stand once the first page is in")
  eq(early.guestBoardX, later.guestBoardX); eq(early.cafeX, later.cafeX)
  for i = 1, 12 do eq(early.centerX[i], later.centerX[i]) end
  ok(early.guestBoardX < early.cafeX)
  -- the board's span and the cafe's never overlap, and no painting stands in either
  local board0, board1 = early.guestBoardX - C.guestBoard.lead, early.guestBoardX + C.guestBoard.trail
  for i, x in ipairs(early.centerX) do
    local w = 2.63
    ok(x + w / 2 <= board0 + 1e-9 or x - w / 2 >= board1 - 1e-9, "painting " .. i .. " clear of the Fun Zone")
  end
  -- fewer than four paintings known: not placed yet, so nothing later can be pushed when it arrives
  eq(Layout.compute(paintings(3)).guestBoardX, nil)
end)

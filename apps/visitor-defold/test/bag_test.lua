local B = require "lua.bag"
local O = require "lua.owned"
local A = require "lua.atelier"

local function member(balance, items) return { is_member = true, balance = balance, items = items or {} } end
local BUNNY = { kind = "bunny" }
local function ids(bag) return table.concat(bag.items, " ") end

test("bag: what is tried on hops in ticked, and taken off it stays, unticked", function()
  local w = member(100)
  local hat = { kind = "bunny", bow = "lure-hat" }
  local bag, n = B.sync(B.new(), BUNNY, hat, w)
  eq(n, 1); eq(ids(bag), "bow:lure-hat"); eq(bag.pick["bow:lure-hat"], true)
  bag, n = B.sync(bag, hat, { kind = "bunny", bow = "flower-crown" }, w)
  eq(n, 1); eq(#bag.items, 2); eq(bag.pick["bow:lure-hat"], nil); eq(bag.pick["bow:flower-crown"], true)
  bag, n = B.sync(bag, { kind = "bunny", bow = "flower-crown" }, hat, w)
  eq(n, 0, "back on: already in the bag"); eq(bag.pick["bow:lure-hat"], true); eq(bag.pick["bow:flower-crown"], nil)
  eq(#B.sync(bag, hat, BUNNY, w).items, 2)
end)

test("bag: owned things and free characters never go in, bought ones leave", function()
  local look = { kind = "cat", costume = "kiki", shoes = "cowboy-boots" }
  local bag = B.sync(B.new(), BUNNY, look, member(0, { "costume:cowboy-boots" }))
  eq(ids(bag), "costume:kiki")
  eq(#B.sync(bag, look, look, member(0, { "costume:kiki", "costume:cowboy-boots" })).items, 0)
  eq(ids(B.sync(B.new(), BUNNY, { kind = "otter" }, O.GUEST)), "character:otter")
end)

test("bag: nothing changes until the wallet is known; then what is worn goes in", function()
  local look = { kind = "bunny", top = "cardigan-red" }
  local bag = B.sync(B.new(), BUNNY, look, nil)
  eq(#bag.items, 0)
  bag = B.sync(bag, look, look, member(5))
  eq(ids(bag), "costume:cardigan-red"); eq(bag.pick["costume:cardigan-red"], true)
  B.toggle(bag, "costume:cardigan-red")
  eq(B.sync(bag, look, look, member(9)).pick["costume:cardigan-red"], nil, "a wallet update keeps the player's own tick")
end)

test("bag: the total counts ticked things only", function()
  local bag = B.parse("bow:lure-hat*,costume:kiki*,bow:flower-crown")
  eq(B.total(B.picked(bag)), O.price_of("bow:lure-hat") + O.price_of("costume:kiki"))
  B.toggle(bag, "costume:kiki"); eq(B.total(B.picked(bag)), O.price_of("bow:lure-hat"))
end)

test("bag: the picture wears what is ticked, the last hat tapped on top", function()
  local look = { kind = "otter", bow = "lure-hat", costume = "kiki" }
  local bag = B.parse("character:otter*,bow:lure-hat*,costume:kiki*,bow:flower-crown")
  eq(B.preview(look, bag).bow, "lure-hat")
  B.toggle(bag, "bow:flower-crown"); eq(B.preview(look, bag).bow, "flower-crown")
  B.toggle(bag, "bow:flower-crown"); eq(B.preview(look, bag).bow, "lure-hat")
  B.toggle(bag, "costume:kiki"); eq(B.preview(look, bag).costume, nil)
  B.toggle(bag, "character:otter"); eq(B.preview(look, bag).kind, "bunny")
  eq(look.kind, "otter")
end)

test("bag: it is kept on the device, and rubbish in the save is dropped", function()
  local raw = "bow:lure-hat*,costume:kiki"
  eq(B.encode(B.parse(raw)), raw)
  eq(B.encode(B.parse("bow:lure-hat,bow:lure-hat*,nope:x,costume:made-up,;")), "bow:lure-hat")
  eq(#B.parse(nil).items, 0)
end)

test("bag: a tag says the price, then Yours", function()
  eq(B.tag({ "costume:kiki" }, nil), nil)
  eq(B.tag({ "costume:kiki" }, member(0)), tostring(O.price_of("costume:kiki")))
  local text, own = B.tag({ "costume:kiki" }, member(0, { "costume:kiki" }))
  eq(text, "Yours"); eq(own, true)
  eq(B.tag({ "bow:hibiscus-blue", "bow:hibiscus-pink" }, member(0, { "bow:hibiscus-blue" })), tostring(O.price_of("bow:hibiscus-pink")))
  for _, t in ipairs(A.TAGS) do for _, id in ipairs(t.ids) do ok(O.price_of(id), id) end end
end)

test("bag: the checkout fits every standard size, in both views", function()
  for _, s in ipairs({ { 477, 280 }, { 505, 280 }, { 558, 309 }, { 511, 283 }, { 640, 390 }, { 600, 375 }, { 375, 667 }, { 390, 844 }, { 430, 932 }, { 1180, 820 }, { 1024, 768 }, { 1366, 768 } }) do
    for _, view in ipairs({ "confirm", "done" }) do
      for _, n in ipairs({ 1, 3, 9 }) do
        local W, H = s[1], s[2]
        local name = ("%dx%d %s %d"):format(W, H, view, n)
        local at = B.plan(W, H, {}, H >= 620 and 64 or 0, view, n)
        local p = at.panel
        ok(p.x >= 0 and p.x + p.w <= W and p.y + p.h <= H and at.ribbon.y >= 0, name .. " panel")
        ok(at.close.x + at.close.w <= W and at.close.y >= 0, name .. " close")
        ok(at.list.h >= at.row_h, name .. " a whole row shows " .. at.list.h)
        local below = at.money or at.note
        ok(at.list.y + at.list.h <= below.y + 0.01 and below.y + below.h <= at.buttons.y + 0.01, name .. " in order")
        ok(at.buttons.y + at.buttons.h <= p.y + p.h - 10, name .. " buttons inside")
        ok(at.card.h >= 110 and at.card.y + at.card.h <= p.y + p.h, name .. " card " .. at.card.h)
      end
    end
  end
end)

test("bag: the hop ends where it began", function()
  local y, turn, k = B.hop(1); eq(y, 0); eq(turn, 0); eq(k, 1)
  near(B.hop(0.35), -9, 1e-6)
end)

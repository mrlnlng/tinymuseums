local Layout = require "lua.bakery_layout"

-- 1118 x 620 is what bakery.gui_script lays out, enlarged, for 1366 x 768 and 1920 x 1080 pages, and 650 x 366 is the stage the web page leaves of an 844 x 390 window (lua/screen_scale.lua stage).
local SIZES = { { 320, 568 }, { 390, 844 }, { 844, 390 }, { 650, 366 }, { 768, 1024 }, { 1366, 768 }, { 1118, 620 }, { 1920, 1080 } }

-- Every rect in `list` ({ name, rect }) is in the window and clear of the others; `taps` are at least 44 px.
local function check(W, H, screen, list, taps)
  local at = ("%s %dx%d "):format(screen, W, H)
  for i, a in ipairs(list) do
    local n, b = a[1], a[2]
    ok(b.w > 0 and b.h > 0, at .. n .. " is empty")
    ok(b.x >= -0.01 and b.y >= -0.01 and b.x + b.w <= W + 0.01 and b.y + b.h <= H + 0.01, at .. n .. " leaves the window")
    for j = i + 1, #list do
      local c = list[j][2]
      local apart = b.x + b.w <= c.x + 0.01 or c.x + c.w <= b.x + 0.01 or b.y + b.h <= c.y + 0.01 or c.y + c.h <= b.y + 0.01
      ok(apart, at .. n .. " overlaps " .. list[j][1])
    end
  end
  for _, a in ipairs(taps or {}) do
    ok(a.w >= 44 - 0.01 and a.h >= 44 - 0.01, ("%sa button is %.0fx%.0f"):format(at, a.w, a.h))
  end
end

local function pick(L, names)
  local out = {}
  for _, n in ipairs(names) do if L[n] then out[#out + 1] = { n, L[n] } end end
  return out
end

for _, size in ipairs(SIZES) do
  local W, H = size[1], size[2]
  local at = W .. "x" .. H

  test("bakery shopfront fits " .. at, function()
    for _, pip in ipairs({ false, true }) do
      local L = Layout.shopfront(W, H, pip)
      local list = pick(L, { "pause", "shop", "book", "coins", "title", "notice", "serve", "clear", "scrape", "pastry", "pip", "pip_says", "cat" })
      local taps = { L.pause, L.shop, L.book, L.serve, L.clear, L.scrape }
      for i, p in ipairs(L.places) do
        for _, n in ipairs({ "bubble", "bust", "bar" }) do list[#list + 1] = { n .. i, p[n] } end
        taps[#taps + 1] = p.tap
        ok(p.bubble.w >= 40 and p.bust.h >= 48, at .. " a customer is too small to read")
      end
      eq(#L.places, 4)
      for _, open in ipairs(Layout.KINDS) do
        local menu, cards = Layout.menu(L.tray, open[1]), {}
        ok(menu.cells[open[1]])
        for _, kind in ipairs(Layout.KINDS) do
          cards[#cards + 1] = { "tab " .. kind[1], menu.tabs[kind[1]] }
          ok(menu.all or menu.tabs[kind[1]].h >= 44 and menu.tabs[kind[1]].w >= 44)
          for i, b in ipairs(menu.cells[kind[1]] or {}) do
            cards[#cards + 1] = { kind[1] .. i, b }
            ok(b.h >= 44 - 0.01 and b.w >= 44 - 0.01, at .. (" a card is %.0fx%.0f"):format(b.w, b.h))
          end
        end
        for _, one in ipairs(list) do cards[#cards + 1] = one end
        check(W, H, "menu", cards)
      end
      check(W, H, "shopfront", list, taps)
      ok(L.pastry.w >= (W < 330 and 0.5 or 0.6) * math.min(W, H) or L.pastry.w >= W - 40, "the pastry is the largest clear area")
      for _, p in ipairs(L.places) do ok(L.pastry.w > 2 * p.tap.w, "the pastry is larger than a customer") end
      check(W, H, "empty bench", { { "still", L.still } })
    end
  end)

  test("bakery slip fits beside the pastry and clear of the buttons " .. at, function()
    for _, pip in ipairs({ false, true }) do
      local L = Layout.shopfront(W, H, pip)
      local list = pick(L, { "slip", "pause", "shop", "book", "coins", "serve", "clear", "scrape", "tray" })
      for i, p in ipairs(L.places) do list[#list + 1] = { "tap" .. i, p.tap } end
      check(W, H, "slip", list)
      ok(L.slip.h >= 42 and L.slip.w >= 100, at .. (" the slip is only %.0fx%.0f"):format(L.slip.w, L.slip.h))
      -- The drawing reaches 134 units of a picture whose top starts at least 39/512 down.
      ok(L.slip.x + L.slip.w <= L.pastry.x or L.slip.x >= L.pastry.x + L.pastry.w - 0.01
        or L.slip.y + L.slip.h <= L.pastry.y + L.pastry.h * 39 / 512, at .. " the slip hides the pastry")
    end
  end)

  test("bakery cards fit " .. at, function()
    local L = Layout.card(W, H)
    check(W, H, "card", pick(L, { "title", "sub", "row", "primary", "shop", "book", "art", "body" }), { L.primary, L.shop, L.book })
    L = Layout.pause(W, H)
    local list = pick(L, { "title", "help", "resume", "leave" })
    for i, b in ipairs(L.toggles) do list[#list + 1] = { "toggle" .. i, b } end
    check(W, H, "pause", list, { L.resume, L.leave, unpack(L.toggles) })
    L = Layout.book(W, H)
    list = pick(L, { "title", "sub", "close" })
    for i, b in ipairs(L.cells) do list[#list + 1] = { "cell" .. i, b } end
    check(W, H, "book", list, { L.close, unpack(L.cells) })
    eq(#L.cells, 12)
  end)

  test("bakery shop fits " .. at, function()
    local L = Layout.shop(W, H)
    local list, taps = pick(L, { "title", "coins", "close" }), { L.close }
    for i, o in ipairs(L.offers) do
      for _, n in ipairs({ "art", "title", "text", "buy", "example" }) do
        if o[n] then list[#list + 1] = { n .. i, o[n] } end
      end
      taps[#taps + 1] = o.buy
    end
    check(W, H, "shop", list, taps)
  end)

  test("bakery table fits " .. at, function()
    local L = Layout.table(W, H)
    check(W, H, "table", pick(L, { "text", "next" }), { L.next })
    ok(L.cake.x - L.cake.side / 2 >= 0 and L.cake.x + L.cake.side / 2 <= W, "the whole cake shows")
    for i, b in ipairs(L.regulars) do ok(b.x >= -0.01 and b.x + b.w <= W + 0.01 and b.y >= 0, "regular " .. i .. " shows") end
  end)
end

test("bakery icing stops at the pastry's edge and starts again where the pointer returns", function()
  local x0, y0, x1, y1, off = Layout.on_pastry(0, 0, 200, 0, 150)
  eq(x0, 0); near(x1, 150, 1e-6); eq(off, true)
  x0, y0, x1, y1, off = Layout.on_pastry(0, 200, 0, 100, 150)
  near(y0, 150, 1e-6); eq(y1, 100); eq(off, false)
  x0, y0, x1, y1, off = Layout.on_pastry(-200, 0, 200, 0, 150)
  near(x0, -150, 1e-6); near(x1, 150, 1e-6); eq(off, true)
  eq(Layout.on_pastry(200, 0, 200, 50, 150), nil)
  eq(Layout.on_pastry(200, 0, 300, 0, 150), nil)
  eq(Layout.on_pastry(10, 10, 10, 10, 150), 10)
  eq(Layout.on_pastry(200, 0, 200, 0, 150), nil)
end)

test("bakery drawings keep their corners and gaps", function()
  eq(#Layout.simplify({ { 0, 0 }, { 5, 0.1 }, { 10, 0 }, { 10, 10 } }, 1), 3)
  eq(#Layout.simplify({ { 0, 0 }, { 10, 0 }, { 10, 10 }, { 0, 0 } }, 1), 4)
  local lines = Layout.lines({ { 0, 0, 2, 0, 1 }, { 4, 0, 6, 0, 1 }, { 30, 0, 32, 0, 1 }, { 33, 0, 34, 0, 2 } })
  eq(#lines, 3)
  eq(#lines[1], 3)
end)

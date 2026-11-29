local Card = require "lua.presence_card"

local function box(b, x, y, w, h, msg)
  near(b.x, x, 0.15, msg .. " x"); near(b.y, y, 0.15, msg .. " y")
  if w then near(b.w, w, 0.15, msg .. " w") end
  if h then near(b.h, h, 0.15, msg .. " h") end
end

test("presence card: an open room's door is its wallpaper and hearts; anything else is closed", function()
  local d = Card.door(200, { open = true, published = {
    { id = "wall1", kind = "finish", ref = "wallpaper-pink-stripes", zone = "wallpaper", x = 0 },
    { id = "base1", kind = "finish", ref = "baseboard-short", zone = "baseboard", x = 0 } } })
  eq(d.open, true); eq(d.wallpaper, "wallpaper-pink-stripes"); eq(d.hearts, 1); eq(d.max_hearts, 5)
  local plain = Card.door(200, { open = true, published = {} })
  eq(plain.wallpaper, "wallpaper-cream", "the theme's default"); eq(plain.hearts, 0)
  local bad = Card.door(200, { open = true, published = { { id = "x", kind = "finish", ref = "wallpaper-ornate", zone = "wallpaper", x = 0 } } })
  eq(bad.wallpaper, "wallpaper-cream", "a malformed list counts as empty")
  eq(Card.door(200, { open = false }).open, false)
  eq(Card.door(404, nil).open, false)
  eq(Card.door(0, nil).open, false)
end)

test("presence card: the door's label says checking, visit or closed", function()
  eq(Card.door_label(nil, "Plum Otter"), "Checking Plum Otter's room")
  eq(Card.door_label({ open = true }, "Plum Otter"), "Visit Plum Otter's room")
  eq(Card.door_label({ open = false }, "Mossy Wren"), "Mossy Wren's room is closed")
end)

test("presence card: laid out as the web's at 390x844 (tools/presence-web-ref.mjs boxes)", function()
  -- Open, one heart of five, over a visitor at x 195 whose head is at 420.
  local L = Card.layout(73.8, 14.3, { open = true, hearts = 1, max_hearts = 5 }, 195, 420, 390)
  box(L.card, 110.1, 312, 169.8, 78, "card")
  box(L.window, 120.1, 322, 50, 58, "window")
  box(L.name, 180.1, 335.3, nil, nil, "name")
  eq(#L.hearts, 5)
  box(L.hearts[1], 180.1, 353.6, nil, nil, "heart 1"); box(L.hearts[2], 188.8, 353.6, nil, nil, "heart 2")
  eq(L.hearts[1].full, true); eq(L.hearts[2].full, false)
  box(L.door, 251.9, 298, 42, 42, "door")
  -- Closed, near the left edge: kept 8 px in, the tail still pointing at the visitor.
  local C = Card.layout(74.8, 14.3, { open = false, hearts = 0, max_hearts = 5 }, 60, 420, 390)
  box(C.card, 8.1, 312, 170.8, 78, "closed card")
  box(C.name, 78.1, 341.8, nil, nil, "closed name")
  box(C.door, 150.9, 298, 42, 42, "closed door")
  eq(#C.hearts, 0)
  near(C.tail, 60 - (8.1 + 170.8 / 2), 0.15, "tail")
end)

test("presence card: it pops in over 0.22 s and the lit door glows every 1.6 s", function()
  local a, s = Card.pop(0)
  near(a, 0, 1e-6); near(s, 0.85, 1e-6)
  a, s = Card.pop(1)
  eq(a, 1); eq(s, 1)
  local _, mid = Card.pop(0.11)
  ok(mid > 1, "overshoots")
  near(Card.glow(0), 0, 1e-9); near(Card.glow(0.8), 1, 1e-9); near(Card.glow(1.6), 0, 1e-9)
end)

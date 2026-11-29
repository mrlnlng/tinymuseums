local A11y = require "lua.a11y"

local items = {
  { key = "p2", x = 10, w = 2, title = "Totoro's Starry Night", artist = "Test Artist" },
  { key = "q2", x = 10, w = 0.86 }, -- a plaque: no title, not listed
  { key = "p1", x = 6, w = 2, title = "Jiji Learns to Fish", artist = "Test Artist" },
  { key = "p3", x = 30, w = 2, title = "Far Away" },
}

test("a11y: artworks in view are listed left to right with their artist", function()
  local e = A11y.entries(items, 8, 4)
  eq(#e, 2)
  eq(e[1].label, "Jiji Learns to Fish, by Test Artist"); eq(e[2].id, "p2")
  eq(A11y.entries(items, 30, 2)[1].label, "Far Away")
end)

test("a11y: the signature changes exactly when the list does", function()
  local a = A11y.signature(A11y.entries(items, 8, 4))
  eq(A11y.signature(A11y.entries(items, 8.5, 4)), a)
  ok(A11y.signature(A11y.entries(items, 30, 2)) ~= a)
end)

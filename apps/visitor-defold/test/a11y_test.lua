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

test("a11y: controls keep their names, roles and CSS boxes", function()
  local c = A11y.controls({
    { id = "start", label = "Start Visit", x = 111.2, y = 415.6, w = 167.7, h = 44.8 },
    { id = "login", label = "Log in", role = "link", x = 177.5, y = 529 },
    { id = "nameless", x = 1, y = 2 }, -- no label: not exposed
    { label = "No id" }, -- no id: not exposed
  })
  eq(#c, 2)
  eq(c[1].id, "start"); eq(c[1].label, "Start Visit"); eq(c[1].role, "button")
  eq(c[1].x, 111.2); eq(c[1].h, 44.8)
  eq(c[2].role, "link"); eq(c[2].w, 0); eq(c[2].h, 0)
end)

test("a11y: the controls' signature changes when a name, role or box changes", function()
  local a = A11y.controls({ { id = "next", label = "Next", x = 10, y = 20, w = 30, h = 44 } })
  local same = A11y.controls({ { id = "next", label = "Next", x = 10, y = 20, w = 30, h = 44 } })
  eq(A11y.control_signature(same), A11y.control_signature(a))
  local moved = A11y.controls({ { id = "next", label = "Next", x = 10, y = 21, w = 30, h = 44 } })
  ok(A11y.control_signature(moved) ~= A11y.control_signature(a))
  local renamed = A11y.controls({ { id = "next", label = "Done", x = 10, y = 20, w = 30, h = 44 } })
  ok(A11y.control_signature(renamed) ~= A11y.control_signature(a))
  local advance = A11y.controls({ { id = "next", label = "Next", x = 10, y = 20, w = 30, h = 44, advance = true } })
  eq(advance[1].advance, true)
  ok(A11y.control_signature(advance) ~= A11y.control_signature(a))
end)

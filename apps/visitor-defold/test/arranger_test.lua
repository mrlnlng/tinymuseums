-- lua/arranger.lua against HallArranger.tsx and decorate/logic.ts, and the web's boxes at 390x844
-- (scripts/arranger-web-ref.mjs with scripts/fixture-arranger.json: three paintings hung, two to add).
local A = require "lua.arranger"

local function box_near(got, want, slack, what)
  for _, k in ipairs({ "x", "y", "w", "h" }) do near(got[k], want[k], slack or 0.6, what .. "." .. k) end
end

test("arranger: the order comes from the draft, else the published hall, by x then id", function()
  local draft = { { id = "b", kind = "painting", ref = "two", x = 10 }, { id = "a", kind = "painting", ref = "one", x = 0 }, { id = "c", kind = "prop", ref = "mug", x = 5 } }
  eq(table.concat(A.current_order(draft, {}), ","), "one,two")
  eq(table.concat(A.current_order({}, { { id = "z", kind = "painting", ref = "pub", x = 0 } }), ","), "pub")
  eq(table.concat(A.current_order({ { id = "b", kind = "painting", ref = "B", x = 0 }, { id = "a", kind = "painting", ref = "A", x = 0 } }, {}), ","), "A,B")
end)

test("arranger: a saved empty draft wins over the published hall, and a fresh hall starts from the floor order", function()
  -- draftVersion > 0 means a draft exists even when every painting was taken down.
  eq(#A.current_order({}, { { id = "z", kind = "painting", ref = "pub", x = 0 } }, 3), 0)
  eq(table.concat(A.current_order({}, { { id = "z", kind = "painting", ref = "pub", x = 0 } }, 0), ","), "pub")
  eq(table.concat(A.starting_order({ { id = "one" }, { id = "two" }, { title = "no id" } }), ","), "one,two")
  -- A painting already in a fixed frame hangs there, not in the fresh hall's row.
  eq(table.concat(A.starting_order({ { id = "one" }, { id = "two" } }, { two = true }), ","), "one")
  eq(#A.starting_order(nil), 0)
end)

test("arranger: placements every 10 along the wall, ids from the piece", function()
  local p = A.placements({ "a1b2c3d4-0001-4000-8000-000000000001", "x" })
  eq(p[1].id, "p-a1b2c3d40001"); eq(p[1].x, 0); eq(p[2].x, 10); eq(p[2].zone, "wall")
  eq(A.encode({ "x" }), '{"placements":[{"id":"p-x","kind":"painting","ref":"x","zone":"wall","x":0}]}')
end)

test("arranger: up, down, remove and add", function()
  local o = { "a", "b", "c" }
  eq(A.move(o, 1, -1), nil); eq(A.move(o, 3, 1), nil)
  eq(table.concat(A.move(o, 1, 1), ""), "bac"); eq(table.concat(o, ""), "abc")
  eq(table.concat(A.remove(o, "b"), ""), "ac")
  eq(A.add(o, "a"), o); eq(table.concat(A.add(o, "d"), ""), "abcd")
  local left = A.unplaced({ { id = "a" }, { id = "z" } }, o)
  eq(#left, 1); eq(left[1].id, "z")
end)

test("arranger: the card is laid out where the web puts it", function()
  local L = A.layout(390, 844, { placed = 3, unplaced = 2, error_lines = 0 })
  box_near(L.card, { x = 16, y = 219.3, w = 358, h = 405.4 }, 0.6, "card")
  box_near(L.close, { x = 338, y = 241.3, w = 22, h = 26 }, 0.6, "close")
  box_near(L.heading1, { x = 30, y = 277.3, w = 330, h = 16.5 }, 0.6, "heading1")
  box_near(L.heading2, { x = 30, y = 453.8, w = 330, h = 16.5 }, 0.6, "heading2")
  near(L.list1.y, 299.8, 0.6, "first row"); near(L.list2.y, 476.3, 0.6, "first add row")
  near(L.footer.y + L.footer.h / 2, 580.2 + 28.6 / 2, 0.6, "footer")
  local r = A.row({ x = 30, y = 299.8, w = 328 }, true, { 27, 40, 55 })
  box_near(r.index, { x = 37, y = 316.8, w = 15, h = 10 }, 0.6, "index")
  box_near(r.thumb, { x = 58, y = 305.8, w = 40, h = 32 }, 0.6, "thumb")
  box_near(r.buttons[1], { x = 223, y = 312, w = 27, h = 19.5 }, 0.6, "up")
  box_near(r.buttons[3], { x = 296, y = 312, w = 55, h = 19.5 }, 0.6, "remove")
  near(r.name.x, 104, 0.6, "name")
  local add = A.row({ x = 30, y = 476.3, w = 328 }, false, { 34 })
  box_near(add.thumb, { x = 37, y = 482.3, w = 40, h = 32 }, 0.6, "add thumb")
  box_near(add.buttons[1], { x = 317, y = 488.5, w = 34, h = 19.5 }, 0.6, "add")
  local b = A.open_button(390, 844, 78.8, 0)
  box_near(b, { x = 16, y = 801, w = 110.8, h = 27 }, 0.6, "open")
end)

test("arranger: long lists scroll inside their share of the height", function()
  local L = A.layout(390, 844, { placed = 10, unplaced = 0, error_lines = 0 })
  near(L.list1.h, 0.24 * 844, 1e-9); ok(L.list1.full > L.list1.h)
  ok(L.list2.empty); near(L.list2.h, A.EMPTY_H, 1e-9)
end)

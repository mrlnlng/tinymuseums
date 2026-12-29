local G = require "lua.guestboard"

-- Boxes measured from the web guest board (getBoundingClientRect) at 390x844.
local function box(r, x, y, w, h, msg)
  near(r.x, x, 0.1, msg .. " x"); near(r.y, y, 0.1, msg .. " y")
  if w then near(r.w, w, 0.1, msg .. " w") end
  if h then near(r.h, h, 0.1, msg .. " h") end
end

test("guestboard: the board screen matches the web at 390x844", function()
  local L = G.layout(390, 844)
  box(L.stage, 0, 75.34, 390, 693.33, "stage")
  box(L.heading, 0, 173.43, 381, nil, "heading"); near(L.heading_font, 26.208, 0.01)
  box(L.board_whole, 8.81, 200.68, 372.2, 287.02, "board")
  box(L.intro, 34.47, 498.4, 312.02, nil, "intro"); near(L.intro_font, 20.28, 0.01); near(L.intro_line, 28.29, 0.01)
  box(L.add, 112.66, 635.05, 155.25, 54.16, "add"); near(L.button_font, 27.105, 0.01)
  box(L.pins[1], 54.58, 357.1, 42.42, 41.06, "pin 1")
  box(L.pins[13], 300.98, 401.59, 43.91, 42.48, "pin 13")
  local n = G.note(L.pins[1], L.stage.w, "short")
  box(n.message, 58.03, 360.96, 35.52, 29.34, "pin 1 message"); near(n.message_font, 3.23375, 0.01)
  box(n.name, 58, 391.54, 35.58, nil, "pin 1 name"); near(n.name_font, 2.36872, 0.01)
end)

test("guestboard: the read and compose screens match the web at 390x844", function()
  local L = G.layout(390, 844)
  box(L.board_close, -173.73, 137.73, 736.7, 568.09, "close board")
  box(L.held_read, 65.36, 343.99, 259.27, 250.95, "read note")
  box(L.held_compose, 65.36, 383.73, 259.27, 250.95, "compose note")
  box(L.foot, 128.53, 674.77, 155.25, 54.16, "foot button")
  box(L.prev, 7.56, 443.27, 41.17, 23.47, "prev"); box(L.next, 330.41, 443.27, 41.17, 23.47, "next")
  box(L.reminder, 42.27, 320.01, 296.42, nil, "reminder"); near(L.reminder_font, 11.505, 0.01)
  local n = G.note(L.held_read, L.stage.w, "short")
  box(n.message, 82.05, 363.26, 225.89, 186.95, "read message"); near(n.message_font, 20.5812, 0.02)
  box(n.name, 81.78, 558.1, 226.42, 18.09, "read name"); near(n.name_font, 15.0758, 0.02)
  near(G.note(L.held_read, L.stage.w, "medium").message_font, 16.465, 0.02)
end)

test("guestboard: a wide screen keeps the stage 9:16 in the middle", function()
  local L = G.layout(1280, 720)
  near(L.stage.w, 405); near(L.stage.h, 720); near(L.stage.x, (1280 - 405) / 2)
end)

test("guestboard: message length classes, characters and trimming", function()
  eq(G.message_length("hi"), "short")
  eq(G.message_length(("a"):rep(131)), "medium")
  eq(G.message_length(("a"):rep(200) .. "\n"), "long")
  eq(G.length("héllo"), 5); eq(G.cut("héllo", 2), "hé"); eq(G.cut("ab", 5), "ab")
  ok(not G.can_publish({ name = " ", message = "x" })); ok(G.can_publish({ name = "Jo", message = " x " }))
end)

test("guestboard: pages flatten once each, invalid notes dropped", function()
  local a = { id = "a", name = "A", message = "m", color = "pink" }
  local p1 = G.page_notes({ notes = { a, { id = "b", name = "B", message = "m", color = "blue" } }, nextCursor = "c" })
  eq(#p1, 1)
  eq(#G.flatten({ p1, { a, { id = "c", name = "C", message = "m", color = "green" } } }), 2)
  eq(G.page_path(nil), "api/guestboard?limit=50")
  eq(G.page_path("2026-11-28T10:00:00.000Z|n1"), "api/guestboard?limit=50&cursor=2026-11-28T10%3A00%3A00.000Z%7Cn1")
end)

test("guestboard: a posted note is pinned first, and taken out again when the post fails", function()
  local pages = { G.page({ notes = { { id = "a", name = "A", message = "m", color = "pink" }, { id = "bad" } }, nextCursor = "c1" }),
    G.page({ notes = { { id = "b", name = "B", message = "m", color = "green" } }, nextCursor = nil }) }
  eq(#pages[1].notes, 1); eq(pages[1].next, "c1"); eq(pages[2].next, false)
  ok(not G.has_more(pages))
  local pending = { id = "pending-1", name = "P", message = "hi", color = "pink" }
  local with = G.pinned(pages, pending)
  local list = G.notes_of(with)
  eq(list[1].id, "pending-1"); eq(list[2].id, "a"); eq(list[3].id, "b")
  eq(#G.notes_of(pages), 2) -- the old pages are left alone
  eq(G.notes_of(G.without(with, "pending-1"))[1].id, "a")
  eq(G.notes_of(G.pinned({}, pending))[1].id, "pending-1")
  eq(G.page_path("a b"), "api/guestboard?limit=50&cursor=a%20b")
end)

test("guestboard: what a failed post says, the carousel's snap and the name's ellipsis", function()
  eq(G.post_error(0, nil), G.POST_FAILED)
  eq(G.post_error(422, { error = "Please keep it kind." }), "Please keep it kind.")
  eq(G.post_error(500, nil), G.REJECTED)
  eq(G.snap(2, -100, 390, 5), 3); eq(G.snap(2, 30, 390, 5), 2); eq(G.snap(1, 200, 390, 5), 1); eq(G.snap(5, -900, 390, 5), 5)
  local w = function(s) return G.length(s) * 10 end
  eq(G.ellipsis("short", 100, w), "short")
  eq(G.ellipsis("a much longer name", 100, w), "a much lo…")
  ok(G.can_publish({ message = " hi ", name = "x" })); ok(not G.can_publish({ message = "  ", name = "x" }))
end)

test("guest board: the hall's board carries its notes over its picture, nothing standing before them", function()
  local scene = require("lua.hall_scene").build { plan = require("lua.hall_plan").new { slots = 26, doors = 0 }, slots = {}, doors = {} }
  local board, sit = scene.by_key.b1, scene.by_key.b3
  local x, y, w, h = G.hall_box(board, { x = board.x, y = board.y - 1, w = 8, h = 18.3 }, 390, 844)
  local ppu = 844 / 18.3
  near(w, board.w * ppu); near(h, board.h * ppu); near(x + w / 2, 195); near(y + h / 2, 422 - ppu)
  ok(board.x + board.w / 2 < sit.x - sit.w / 2)
  for _, p in ipairs(G.pins({ x = x, y = y, w = w, h = h })) do
    ok(p.x >= x and p.y >= y and p.x + p.w <= x + w and p.y + p.h <= y + h)
  end
end)

test("guest board: on a wide window its notes still show left and right of the project's own width", function()
  local cam = { w = 26.7, h = 15 } -- 1366 x 768
  local half = 26.7 * 844 / 15 / 2
  ok(G.in_view(-300, 100, 250, 180, cam, 390, 844) and G.in_view(500, 100, 250, 180, cam, 390, 844))
  ok(not G.in_view(195 - half - 251, 100, 250, 180, cam, 390, 844) and not G.in_view(195 + half + 1, 100, 250, 180, cam, 390, 844))
  ok(not G.in_view(100, 845, 250, 180, cam, 390, 844) and not G.in_view(100, -181, 250, 180, cam, 390, 844))
end)

test("guest board: the compose stage rises over a phone keyboard, not over a browser bar (useKeyboardLift.ts)", function()
  eq(G.keyboard_lift(844, 760, 0, 330, 700), 0)
  eq(G.keyboard_lift(844, 500, 0, 330, 700), 265)
  eq(G.keyboard_lift(844, 500, 0, 100, 200), 0)
  -- A short sideways phone: centring would push the note's top off screen, so its top stays 8 px in.
  eq(G.keyboard_lift(309, 139, 0, 60, 280), 52)
end)

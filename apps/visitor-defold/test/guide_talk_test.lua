local G = require "lua.guide_talk"

test("guide talk: the guide by the door, the invite a guest hears, the offer (door-guide.ts, room.ts, GuideTalk.tsx)", function()
  local s = G.spot({ x = 10, under = true, to = "atelier", guide = { npc = "percy", lines = { "a" } } }, 1.2)
  near(s.x, 10.82); eq(s.floor_y, -0.08); eq(s.npc, "percy")
  eq(s.to, "atelier"); eq(s.guide.npc, "percy")
  eq(G.spot({ x = 0, guide = { npc = "moss" } }, 2).floor_y, -0.26)
  local b = G.box(s)
  near(b.w, 256 * 0.68 / 192); ok(b.hint_y < b.y + b.h / 2 and b.hint_y > b.y)
  eq(G.near(s, 9.3), true); eq(G.near(s, 9.2), false)
  eq(G.facing(s, 5), -1); eq(G.facing(s, 12), 1)
  local lines = G.lines({ lines = { "Hi." } }, false)
  eq(#lines, 2); eq(lines[2], G.ACCOUNT_INVITE)
  eq(#G.lines({ lines = { "Hi." } }, true), 1)
  eq(#G.lines({ lines = { "Hi.", G.ACCOUNT_INVITE } }, false), 2)
  eq(#G.lines({ lines = { "Hi." } }, false, false), 1, "the demo asks for no account before letter 4")
  eq(#G.lines({ lines = { "Hi." } }, true, false), 1)
  eq(G.offer("pond"), "Take me to the pond"); eq(G.offer("atelier"), "Take me to the fashion area")
end)

test("guide talk: Wade's pond-door guide greets in a bubble with a fresh short line each approach", function()
  local guide = G.pond_guide()
  eq(guide.npc, "moss"); eq(guide.bubble, true); eq(#guide.lines, 3)
  local spot = G.spot({ x = 17.3, under = true, to = "pond", guide = guide }, 0.643)
  eq(G.bubble_guide(spot), true)
  eq(G.bubble_guide(G.spot({ x = 0, guide = { npc = "pip", lines = { "a" } } }, 1)), false)
  eq(G.bubble_line(spot, 1), guide.lines[1])
  eq(G.bubble_line(spot, 3), guide.lines[3])
  eq(G.bubble_line(spot, 4), guide.lines[1], "the lines rotate")
  eq(G.bubble_line({ guide = { lines = {} } }, 2), "Come on in, friend!", "a guide with no lines still invites")
  -- The hall gives a published pond door its greeter even when the door data has no guide yet.
  local Hall = require "lua.hall"
  local hall = Hall.new({ { id = "hall-pond-1", to = "pond", x = 17.3, style = "forest", scale = 0.3,
    width = 0.643, height = 0.84, under = true } })
  eq(hall.door_defs[1].guide.npc, "moss")
  eq(hall.door_defs[1].guide.bubble, true)
  local _, items = hall:build()
  local door, guide_item
  for _, item in ipairs(items) do
    if item.key == "d1" then door = item end
    if item.key == "gd1" then guide_item = item end
  end
  ok(door.interactive, "the pond door still accepts a tap")
  eq(guide_item.guide.npc, "moss")
  ok(guide_item.spot.x < door.x - door.w / 2, "Wade stands beside the door")
end)

test("guide talk: the card sits on the bottom of a phone, the buttons wrap when they do not fit", function()
  local measure = function(_, px, text, width)
    local w = #text * px * 0.55
    if not width then return w, px * 1.45 end
    return math.min(w, width), math.ceil(w / width) * px * 1.45
  end
  local L = G.layout(390, 844, "The pond is just through here.", { "Maybe later", "Take me to the pond" }, measure)
  eq(L.card.x, 16); eq(L.card.w, 358); near(L.card.y + L.card.h, 824)
  eq(L.face.w, 64); eq(L.line.px, 15)
  eq(L.buttons[1].x < L.buttons[2].x or L.buttons[1].y < L.buttons[2].y, true)
  near(L.buttons[2].x + L.buttons[2].w, L.line.x + L.line.w)
  local one = G.layout(390, 844, "Hi.", { "Next" }, measure)
  ok(one.card.h < L.card.h)
end)

test("guide talk: a phone card is the web's 343x158.5 box, its line 15 px and wrapped twice", function()
  local measure = function(_, px, text, width)
    local w = #text * px * 0.55
    if not width then return w, px * 1.45 end
    return math.min(w, width), math.ceil(w / width) * px * 1.45
  end
  -- museum.css at a 375 px phone: width min(100%, 520) of 343, .guide-talk-line 15 px with min-height
  -- 2.9em; "Hello there! This door leads to the pond." wraps to two lines (H2-8).
  local L = G.layout(375, 667, "Hello there! This door leads to the pond.", { "Next" }, measure)
  near(L.card.x, 16, 0.01); near(L.card.w, 343, 0.01)
  near(L.card.y, 488.5, 0.01); near(L.card.h, 158.5, 0.01)
  eq(L.line.px, 15); eq(L.line.lines, 2); near(L.line.w, 249, 0.01)
end)

test("guide talk: Wade stands beside the pond door, on its other side when a plaque takes his", function()
  local wade = { x = 17.3, under = true, to = "pond", guide = { npc = "moss", bubble = true } }
  -- No plaque in the way: the usual spot just left of the door.
  near(G.spot(wade, 0.643, {}).x, 17.3 - 0.643 / 2 - 0.22)
  -- Totoro's Starry Night hangs over the door; its plaque (x 16.17..17.03, y 0.39..0.81) is where he stood.
  local plaque = { l = 16.17, r = 17.03, b = 0.39, t = 0.81 }
  local s = G.spot(wade, 0.643, { plaque })
  near(s.x, 17.3 + 0.643 / 2 + 0.22, 1e-9)
  -- The door under the right half of Mononoke's Meadow: he has room on his own side.
  local meadow = { l = 20.54, r = 21.4, b = 0.39, t = 0.81 }
  near(G.spot({ x = 22.35, under = true, to = "pond", guide = wade.guide }, 0.643, { meadow }).x, 22.35 - 0.643 / 2 - 0.22)
  -- With both sides taken he stands past the plaque nearer the door; one on the wall above his head is no bother.
  local second = { l = 17.7, r = 19.5, b = 0.39, t = 0.81 }
  near(G.spot(wade, 0.643, { plaque, second }).x, plaque.l - G.BODY_HALF)
  near(G.spot(wade, 0.643, { { l = 16.17, r = 17.03, b = 2.0, t = 2.4 } }).x, 17.3 - 0.643 / 2 - 0.22)
  -- A right-hand guide with the left taken too steps right, past the plaque.
  local right = G.spot({ x = 10, under = true, to = "atelier", guide = { npc = "percy" } }, 1.2, { { l = 10.7, r = 11.6, b = 0, t = 0.5 }, { l = 7, r = 9.5, b = 0, t = 0.5 } })
  near(right.x, 11.6 + G.BODY_HALF)
end)

-- lua/signs.lua: the boards and words of the hall's signs, and the straight hall's plaque over each labelled door.
local Signs = require "lua.signs"
local Layers = require "lua.layers"
-- The hall as lua/hall_scene.lua builds it, with one painting and the two room doors.
local Plan = require "lua.hall_plan"
local plan = Plan.new { slots = 1, doors = 0 }
local scene = require("lua.hall_scene").build { plan = plan, total = 1, member = true, member_sign = { label = "Juniper and Otto's Den" },
  slots = { { display = { pieceId = "0123456789", title = "Jiji Learns to Fish", canvas = { w = 2.05, h = 2.9 } } } },
  doors = require("lua.hall_doors").place({ { id = "a", to = "atelier", label = "Costume Atelier" }, { id = "p", to = "pond", style = "forest" } }) }
local function near(a, b) ok(math.abs(a - b) < 1e-3, ("%s ~= %s"):format(a, b)) end

test("signs: the labels sit in the hall's overlay, under the visitor it must not hide", function()
  ok(Signs.LABEL_Z < Layers.PLAYER - 0.02, "the visitor and its floor shadow draw over the sign text and arrow")
  ok(Signs.LABEL_Z > Layers.NPC.badge, "the overlay text still draws over the NPC layer")
  ok(Signs.LABEL_Z > Signs.SIGN.z, "and over its plaques")
end)

test("signs: only doors with a label get a plaque and their name over it", function()
  local d = Signs.doors({ { x = -3.6, scale = 1, label = "Atelier" }, { x = 17.3, scale = 0.3, label = "" }, { x = 30, label = nil } })
  eq(#d.labels, 1); eq(#d.plaques, 3)
  eq(d.labels[1].text, "ATELIER")
  near(d.labels[1].y, 3.007) -- a full-height door's sign hangs where the entrance's does
  local small = Signs.doors({ { x = 5, scale = 0.5, label = "Pond" } })
  near(small.labels[1].y, 3.007 - 1.4)
end)

test("signs: a member's long room name wraps onto two readable lines; a fixed door's sign is unchanged", function()
  local function lines(name) local l, k = Signs.fit(name); return table.concat(l, "|"), k end
  eq(lines("Mimi Moss"), "Mimi Moss"); eq(select(2, lines("Mimi Moss")), 1)
  eq(lines("Juniper and Otto's Den"), "Juniper and|Otto's Den")
  eq(lines("Bartholomew Featherstonehaugh the Third of Kent"), "Bartholomew|Featherstonehau...")
  eq(lines("Featherstonehaughington"), "Featherstonehau...")
  eq(lines("Élodie Éléonore Ève"), "Élodie|Éléonore Ève")
  for _, name in ipairs({ "Bartholomew Featherstonehaugh the Third of Kent", "a b c d e f g h i j k l m n o p q r s", "Featherstonehaughington" }) do
    local _, k = lines(name); ok(k >= Signs.FIT_MIN, name)
  end
  local long = Signs.doors({ { x = -5, scale = 1, label = "Juniper and Otto's Den", fit = true } })
  eq(#long.labels, 2); ok(long.labels[1].y > long.labels[2].y, "the first line is on top")
  eq(long.plaques[1].image, "glow"); ok(long.plaques[1].z < long.plaques[2].z, "the glow is behind the plaque")
  near(long.plaques[2].y - long.plaques[2].h / 2, 3.007 - Signs.SIGN.height / 2) -- the same foot as a one-line plaque
  eq(Signs.doors({ { x = 1, scale = 1, label = "Costume Atelier" } }).plaques[1].image, "plaque-l")
end)

test("signs: every sign's words stay on its board, clear of the ribbon's tails, however wide they come out", function()
  local titles = 0
  for _, s in ipairs(scene.signs) do
    if s.kind ~= "post" then
      for _, wide in ipairs({ 4, 9, 20 }) do
        local em = Signs.em(s, wide)
        ok(em > 0 and em * wide <= s.w - 0.3, s.key .. " across")
        local top, foot = Signs.line_y(s, 1, em) + em / 2, Signs.line_y(s, #s.lines, em) - em / 2
        ok(top < s.y + s.h / 2 and foot > s.y - s.h / 2, s.key .. " up and down")
        near((top + foot) / 2, s.y)
      end
      if s.kind == "title" then titles = titles + 1 end
    end
  end
  eq(titles, 2)
end)

test("signs: short words do not outgrow a door's sign; the signpost keeps its own size", function()
  for _, s in ipairs(scene.signs) do
    if s.kind ~= "title" then ok(Signs.em(s, 0.5) == s.em, s.key) end
  end
end)

test("signs: those near the view exist, made before they come into it", function()
  local s = { x = 0, y = 0, w = 3, h = 1 }
  local cam = { x = 0, y = 0, w = 20, h = 18 }
  ok(Signs.near(s, cam))
  ok(not Signs.near(s, { x = 40, y = 0, w = 20, h = 18 })); ok(not Signs.near(s, { x = 0, y = 40, w = 20, h = 18 }))
  ok(not Signs.moved(cam, { x = 1, y = -1, w = 20, h = 18 }), "a small step changes nothing")
  ok(Signs.moved(cam, { x = 0, y = 3, w = 20, h = 18 })); ok(Signs.moved(cam, { x = 0, y = 0, w = 11, h = 18 }))
  -- Just out of view after the longest unnoticed walk: already there.
  ok(Signs.STEP < Signs.MARGIN)
end)

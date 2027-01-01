-- lua/signs.lua: the boards and words of the hall's signs.
local Signs = require "lua.signs"
-- The hall as lua/hall_scene.lua builds it, with one painting and the two room doors.
local Plan = require "lua.hall_plan"
local plan = Plan.new { slots = 1, doors = 0 }
local scene = require("lua.hall_scene").build { plan = plan, total = 1, member = true, member_sign = { label = "Juniper and Otto's Den" },
  slots = { { display = { pieceId = "0123456789", title = "Jiji Learns to Fish", canvas = { w = 2.05, h = 2.9 } } } },
  doors = require("lua.hall_doors").place({ { id = "a", to = "atelier", label = "Costume Atelier" }, { id = "p", to = "pond", style = "forest" } }) }
local function near(a, b) ok(math.abs(a - b) < 1e-3, ("%s ~= %s"):format(a, b)) end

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
end)

test("signs: every sign's words stay on its board, clear of the ribbon's tails, however wide they come out", function()
  for _, s in ipairs(scene.signs) do
    if s.kind ~= "post" then
      for _, wide in ipairs({ 4, 9, 20 }) do
        local em = Signs.em(s, wide)
        ok(em > 0 and em * wide <= s.w - 30 * Plan.U, s.key .. " across")
        local top, foot = Signs.line_y(s, 1, em) + em / 2, Signs.line_y(s, #s.lines, em) - em / 2
        ok(top < s.y + s.h / 2 and foot > s.y - s.h / 2, s.key .. " up and down")
        near((top + foot) / 2, s.y)
      end
    end
  end
end)

test("signs: short words do not outgrow a door's sign", function()
  for _, s in ipairs(scene.signs) do
    ok(s.kind == "post" or Signs.em(s, 0.5) == s.em, s.key)
  end
end)

test("signs: they are looked at again once the view has moved a step, long before one made ahead comes into it", function()
  local cam = { x = 0, y = 0, w = 20, h = 18 }
  ok(not Signs.moved(cam, { x = 0.5, y = -0.5, w = 20, h = 18 }), "a small step changes nothing")
  ok(Signs.moved(cam, { x = 0, y = 3, w = 20, h = 18 })); ok(Signs.moved(cam, { x = 0, y = 0, w = 11, h = 18 }))
  ok(Signs.STEP < Signs.MARGIN)
end)

test("signs: the balcony's names are hidden from the ground floor under it, and theirs from up there", function()
  local hidden = 0
  for _, s in ipairs(scene.signs) do
    if s.kind ~= "post" and plan.room_at(s.x).id == "great" then
      ok(Signs.hidden(s, plan, true) ~= Signs.hidden(s, plan, false), s.key .. " belongs to one floor")
      if Signs.hidden(s, plan, true) then hidden = hidden + 1; ok(s.y > Plan.UPSTAIRS, s.key) end
      if s.key == "up-1" then ok(not Signs.hidden(s, plan, true), "the stair's own name, over its opening") end
    else ok(not Signs.hidden(s, plan, true) and not Signs.hidden(s, plan, false), s.key) end
  end
  ok(hidden >= 3)
  ok(Signs.low({ y = Plan.WALL - 9, h = 18 }) and not Signs.low({ y = Plan.UPSTAIRS + Plan.WALL - 9, h = 18 }))
end)

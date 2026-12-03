local Pointer = require "lua.pointer"
local Clock = require "lua.clock"
local Traversal = require "lua.traversal"
local HallInput = require "lua.hall_input"

test("pointer: a press that stays inside the slop is a tap; one that wanders is a drag, even back home", function()
  local p = Pointer.new()
  Pointer.press(p, 100, 100)
  eq(Pointer.move(p, 105, 100, 12), "drag")
  eq(Pointer.release(p, 105, 100, 12), "tap")
  Pointer.press(p, 100, 100)
  Pointer.move(p, 140, 100, 12)
  eq(Pointer.release(p, 100, 100, 12), "release")
end)

test("pointer: a suspend mid-drag ends it, and later moves are ignored until the next press", function()
  local p = Pointer.new()
  Pointer.press(p, 100, 100)
  Pointer.move(p, 80, 100, 12)
  eq(Pointer.interrupt(p), "release")
  eq(Pointer.move(p, 400, 100, 12), nil)  -- the same finger in the resized canvas's coordinates
  eq(Pointer.release(p, 400, 100, 12), nil)
  eq(Pointer.interrupt(p), nil)
  eq(Pointer.press(p, 50, 50), "press")
end)

test("pointer + traversal: a drag cut by a resize leaves the camera where it was, with no fling", function()
  local t = Traversal.new()
  t:reset(5); t:set_view(0.01, 3.6)
  t:press(500); t:drag(480)
  for _ = 1, 3 do t:update(1 / 60, -3.6, 40) end
  t:cancel_drag() -- what the hall does when Pointer.interrupt returns "release"
  local x = t.camera_x
  t:drag(100)   -- a stray move from the resized canvas after the drag ended
  for _ = 1, 3 do t:update(1 / 60, -3.6, 40) end
  ok(math.abs(t.camera_x - x) < 0.2, ("camera moved %.3f after the drag ended"):format(t.camera_x - x))
end)

test("traversal: a suspend longer than 0.25 s is not replayed", function()
  local count, step = Traversal.steps(3)
  ok(count * step <= 0.25 + 1e-9)
  count, step = Traversal.steps(0.12)
  ok(math.abs(count * step - 0.12) < 1e-9); ok(step <= 0.05 + 1e-9)
end)

test("clock: never runs backwards", function()
  local t = { 10, 10.5, 10.2, 11 }
  local i = 0
  local c = Clock.new(function() i = math.min(i + 1, #t); return t[i] end)
  eq(c.now(), 10.5); eq(c.now(), 10.5); eq(c.now(), 11)
end)

test("pointer + traversal: a resize mid-drag carries the drag into the new pixels without a jump", function()
  local p, t = Pointer.new(), Traversal.new()
  t:reset(5); t:set_view(0.01, 3.6)
  Pointer.press(p, 600, 300); t:press(600)
  t:drag(580)
  local x = t.camera_x
  -- The canvas drops from ratio 3 to 2: the same finger now reads at two thirds of its old pixels.
  Pointer.rescale(p, 2 / 3, 2 / 3); t:rescale_pointer(2 / 3)
  t:set_view(0.015, 3.6)
  t:drag(580 * 2 / 3)
  ok(math.abs(t.camera_x - x) < 1e-9, "the rescaled finger at rest moved the camera")
  eq(Pointer.move(p, 400 * 2 / 3, 200, 12), "drag")
  eq(Pointer.release(p, 600 * 2 / 3, 300 * 2 / 3, 8), "release")
end)

test("hall input: the pond door's box is inside the visitor's, so a tap on it from close by jumps the visitor", function()
  -- assets/hall-pages/epoch-33/doors.json hall-pond-1: x 17.3, scale 0.3 -> 0.84 tall, foot -0.26, so
  -- its middle y is 0.16; the visitor's box is config.character: feet 0.12, height 1.36, and
  -- HallInput.under reaches 1.36 * 0.45 up and 1.36 * 0.28 aside. The door is inset behind the
  -- visitor, so only standing clear of it leaves the door tappable (stage.ts handleClick jumps the
  -- character ahead of what stands behind it).
  local function figure_at(x) return { x = x, y = 0.12, height = 1.36 } end
  ok(HallInput.under(figure_at(17.3 - 0.37), 17.3, 0.16), "0.37 away: the visitor takes the tap")
  ok(not HallInput.under(figure_at(17.3 - 0.4), 17.3, 0.16), "0.4 away: clear, but only by 1.36 * 0.28 - 0.4")
  ok(not HallInput.under(figure_at(17.3 - 1.4), 17.3, 0.16), "1.4 away: clear with room to spare")
end)

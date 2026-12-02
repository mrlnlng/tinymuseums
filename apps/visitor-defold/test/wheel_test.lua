-- TM WHEEL: the browser's accumulated deltas become traversal.ts's per-event amount and a panel's deltaY.
local Wheel = require "lua.wheel"

test("wheel: the web's wheel amount is deltaY unless |deltaX| is larger, either sign", function()
  eq(Wheel.amount(0, 100), 100, "vertical")
  eq(Wheel.amount(0, -100), -100, "vertical up")
  eq(Wheel.amount(-120, 30), -120, "horizontal wins")
  eq(Wheel.amount(30, -120), -120, "vertical wins")
  eq(Wheel.amount(40, 40), 40, "tie is deltaY")
  eq(Wheel.amount(0, 0), 0, "no motion")
end)

test("wheel: the one-call '<amount>,<deltaY>' answer parses both, and empty or garbled answers are no wheel", function()
  local a, y = Wheel.parse("100,100")
  eq(a, 100, "vertical amount"); eq(y, 100, "vertical y")
  a, y = Wheel.parse("-4.5,0")
  eq(a, -4.5, "sideways amount"); eq(y, 0, "sideways has no vertical scroll (R6-7)")
  -- R6-6: per event the template adds +100 (sideways) then -90 (up); the frame's amount is their sum,
  -- not the frame's larger total axis.
  a, y = Wheel.parse("10,-90")
  eq(a, 10, "diagonal pair amount"); eq(y, -90, "diagonal pair y")
  a = Wheel.parse("1e-7,0"); eq(a, 1e-7, "exponent")
  a, y = Wheel.parse(""); eq(a, 0, "empty"); eq(y, 0, "empty y")
  a, y = Wheel.parse("nope,still"); eq(a, 0, "junk"); eq(y, 0, "junk y")
  a, y = Wheel.parse(nil); eq(a, 0, "nil"); eq(y, 0, "nil y")
end)

test("wheel: off html5 there is no accumulator: read, read_y and drain are no wheel", function()
  eq(Wheel.read(), 0, "read")
  eq(Wheel.read_y(), 0, "read_y")
  Wheel.drain()
end)

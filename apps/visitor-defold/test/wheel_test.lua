-- TM WHEEL: the browser's accumulated delta becomes the one signed amount the web's traversal.ts uses.
local Wheel = require "lua.wheel"

test("wheel: the web's wheel amount is deltaY unless |deltaX| is larger, either sign", function()
  eq(Wheel.amount(0, 100), 100, "vertical")
  eq(Wheel.amount(0, -100), -100, "vertical up")
  eq(Wheel.amount(-120, 30), -120, "horizontal wins")
  eq(Wheel.amount(30, -120), -120, "vertical wins")
  eq(Wheel.amount(40, 40), 40, "tie is deltaY")
  eq(Wheel.amount(0, 0), 0, "no motion")
end)

test("wheel: the one-call '<deltaY>,<deltaX>' answer parses, and empty or garbled answers are no wheel", function()
  eq(Wheel.parse("100,0"), 100, "vertical")
  eq(Wheel.parse("0,-4.5"), -4.5, "horizontal")
  eq(Wheel.parse("-600,0"), -600, "negative y")
  eq(Wheel.parse("1e-7,0"), 1e-7, "exponent")
  eq(Wheel.parse(""), 0, "empty")
  eq(Wheel.parse("nope,still"), 0, "junk")
  eq(Wheel.parse(nil), 0, "nil")
end)

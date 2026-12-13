-- lua/text_input.lua: the estimated native keyboard top (Defold has no keyboard-height API).
local TextInput = require "lua.text_input"

test("keyboard: no keyboard leaves the full height", function()
  eq(TextInput.visible_bottom(844, 390, false), 390)
  eq(TextInput.visible_bottom(390, 844, false), 844)
end)

test("keyboard: landscape keyboard covers 57% of the height", function()
  local b = TextInput.visible_bottom(844, 390, true)
  ok(math.abs(b - 390 * 0.43) < 0.001, "landscape bottom " .. b)
end)

test("keyboard: portrait keyboard covers 42% of the height", function()
  local b = TextInput.visible_bottom(390, 844, true)
  ok(math.abs(b - 844 * 0.58) < 0.001, "portrait bottom " .. b)
end)

test("keyboard: a square stage counts as portrait", function()
  ok(math.abs(TextInput.visible_bottom(500, 500, true) - 290) < 0.001, "square")
end)

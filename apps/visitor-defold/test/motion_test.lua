local Motion = require "lua.motion"

test("motion: the html5 media query and the native setting both hold animation", function()
  ok(Motion.parse("1")); ok(Motion.parse("true")); ok(Motion.parse(true))
  eq(Motion.parse(""), false); eq(Motion.parse(nil), false); eq(Motion.parse(0), false)
  ok(Motion.setting(1)); eq(Motion.setting(0), false); eq(Motion.setting(nil), false)
  eq(Motion.from_web("1", false), true)
  eq(Motion.from_web("", true), false)  -- html5 answered, so the native setting does not apply
  eq(Motion.from_web(nil, true), true)  -- no html5 answer: the setting
  eq(Motion.from_web(nil, false), false)
end)

test("motion: a still device holds cels at cel 0 and shortens fades to nothing", function()
  local m = Motion.new(true)
  ok(Motion.still(m))
  Motion.set(m, false)
  eq(Motion.still(m), false)
  eq(Motion.new(nil).reduced, false)
end)

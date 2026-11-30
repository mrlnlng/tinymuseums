-- lua/landing.lua against the web landing's boxes at 390x844 (tools/measure-landing.mjs).
local Landing = require "lua.landing"

local function at(r, x, y, w, h)
  for k, v in pairs({ x = x, y = y, w = w, h = h }) do
    ok(math.abs(r[k] - v) < 0.7, ("%s %s ~= %s"):format(k, r[k], v))
  end
end

test("landing: the plaque, words and buttons land where the web puts them", function()
  local l = Landing.layout(390, 844)
  at(l.plaque, 74.1, 252.2, 241.8, 119.3)
  ok(math.abs(l.kicker.y - 270.1) < 0.7)
  ok(math.abs(l.start.x - 111.2) < 0.7 and math.abs(l.start.y - 415.6) < 0.7)
  ok(math.abs(l.start.w - 167.7) < 0.7 and math.abs(l.start.h - 44.8) < 0.7)
  ok(math.abs(l.create.y - 471.3) < 0.7)
  ok(math.abs(l.login.y - 529) < 0.7)
end)

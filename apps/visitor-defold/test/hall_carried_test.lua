local Carried = require "lua.hall_carried"
local Sockets = require "lua.hall_sockets"

test("carried: a tap takes the cup from the counter, it flies 0.75 s into the paw, a second tap sends it home", function()
  local c = Carried.new()
  local home = Carried.home(Carried.MATCHA, { x = 10, y = 0.77, w = 4.96, h = 2.3 })
  near(home.x, 10 + 0.131 * 4.96); near(home.y, 0.77 + 0.036 * 2.3); near(home.width, 0.274)
  local paw = { x = 8, y = 0.5, width = 0.2, rotation = -20, flip = 1 }
  eq(Carried.update(c, 0.1, paw, home, 7.8), nil)
  eq(Carried.toggle(c), true)
  local mid = Carried.update(c, 0.375, paw, home, 7.8)
  -- Halfway: over both ends by the arc, turned half a spin (leftwards: counter-clockwise).
  ok(mid.y > home.y and mid.y > paw.y, "arcs up")
  near(mid.x, (home.x + paw.x) / 2 * 1, 0.6)
  eq(Carried.toggle(c), false) -- in flight a tap does nothing
  Carried.update(c, 0.4, paw, home, 7.8)
  eq(c.state, "held")
  eq(Carried.held(c), true)
  local held = Carried.update(c, 0.016, paw, home, 7.8)
  eq(held, paw)
  eq(Carried.toggle(c), true)
  eq(c.state, "back")
  local p = Carried.update(c, 0.74, paw, home, 7.8)
  ok(p and math.abs(p.x - home.x) < 0.05)
  eq(Carried.update(c, 0.02, paw, home, 7.8), nil)
  eq(c.state, "away")
end)

test("carried: on the paw the cup leans with the arm and mirrors when the character faces left", function()
  local r = Carried.on_paw({ x = 0, y = 0 }, { x = 0.3, y = 0 }, 1, 14)
  near(r.width, 0.3); eq(r.flip, 1); near(r.rotation, -14)
  local l = Carried.on_paw({ x = 0, y = 0 }, { x = -0.3, y = 0 }, -1, 14)
  eq(l.flip, -1); near(l.rotation, -14) -- drawn mirrored: turned flip * rotation
  -- An arm raised 10 degrees (world counter-clockwise) turns the cup with it.
  local up = Carried.on_paw({ x = 0, y = 0 }, { x = math.cos(math.rad(10)), y = math.sin(math.rad(10)) }, 1, 14)
  near(up.rotation, -14 + 10, 1e-9)
end)

test("carried: every body has a paw socket on arm_R and a helm socket on its head (config.ts)", function()
  for _, kind in ipairs({ "bunny", "cat", "otter", "bruce", "cheese" }) do
    eq(Sockets[kind].matcha.bone, "arm_R")
    eq(Sockets[kind].helm.bone, "head")
    eq(#Sockets[kind].matcha.at, 3)
  end
end)

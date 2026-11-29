local Rig = require "lua.rig"

test("rig: walking blends in over 0.18 s and steps at the hall's speed", function()
  local s = Rig.state("right")
  Rig.step(s, 0.09, true, "right", 1, 1)
  near(s.walk, 0.5, 1e-9); near(s.phase, 0.09, 1e-9)
  Rig.step(s, 0.2, true, "right", 3, 1) -- steps cap at 1.5x
  near(s.phase, 0.09 + 0.2 * 1.5, 1e-9); eq(s.walk, 1)
  Rig.step(s, 0.2, false, "right", 0, 1)
  eq(s.walk, 0); eq(s.speed, 0)
end)

test("rig: a turn runs from 1 to -1 in 0.18 s, passing edge-on with a hop", function()
  local s = Rig.state("right")
  Rig.step(s, 0.09, false, "left", 0, 1)
  near(s.turn, 0, 1e-9)
  local sx, sy, y = Rig.pose(s, Rig.SPECS.bunny)
  near(math.abs(sx), 0.04, 1e-9); near(sy, 1.05, 1e-9); ok(y > 0)
  Rig.step(s, 0.09, false, "left", 0, 1)
  eq(s.turn, -1)
  sx = Rig.pose(s, Rig.SPECS.bunny)
  near(sx, -1, 1e-9)
end)

test("rig: a jump squash keeps the feet line (squashY) where it was", function()
  local s = Rig.state("right")
  Rig.step(s, 0.016, false, "right", 0, 1, { squash = -0.2, rise = 0, lift = 0, airborne = false })
  local _, sy, y = Rig.pose(s, Rig.SPECS.bunny)
  local squash_line = Rig.canvas_y(Rig.SPECS.bunny.squashY)
  near(squash_line * sy + y, squash_line, 1e-9)
end)

test("rig: placed so spriteTop to feet is the character's height", function()
  local k, feet, center = Rig.place(Rig.SPECS.bunny, 1.36)
  near(k * (2162 - 248) / 1000, 1.36, 1e-9)
  near(feet, (1194 - 2162) / 1000, 1e-12); near(center, (872 - 834) / 1000, 1e-12)
end)

test("rig: costumes show by dress, bow or top, and hide what they replace", function()
  local parts = {
    { node = "kiki_bow", costume = "kiki", part = "bow", hides = "" },
    { node = "kiki_body", costume = "kiki", part = "body", hides = "bowtie, ear_L" },
    { node = "cardigan", costume = "cardigan-red", part = "body", hides = "bowtie" },
  }
  local e = Rig.costumes(parts, nil, nil, nil)
  eq(e.kiki_bow, false); eq(e.kiki_body, false); eq(e.bowtie, nil)
  e = Rig.costumes(parts, "kiki", nil, "cardigan-red")
  eq(e.kiki_body, true); eq(e.cardigan, true); eq(e.kiki_bow, false); eq(e.bowtie, false); eq(e.ear_L, false)
  e = Rig.costumes(parts, nil, "kiki", nil)
  eq(e.kiki_bow, true); eq(e.kiki_body, false)
end)

test("rig: the floor shadow narrows through a turn and fades in the air", function()
  local s = Rig.state("right")
  local k = 0.7
  local dx, dy, w, h, a = Rig.shadow(s, Rig.SPECS.bunny, k)
  near(dx, k * (900 - 872) / 1000, 1e-12); near(dy, k * (2162 - 2128) / 1000, 1e-12)
  near(w, k * 0.82, 1e-12); near(h, k * 0.11, 1e-12); eq(a, 1)
  s.turn = 0
  dx, dy, w, h, a = Rig.shadow(s, Rig.SPECS.bunny, k)
  near(w, k * 0.82 * 0.6, 1e-12); near(a, 1 - 0.18, 1e-12)
  s.turn, s.air = -1, 1
  dx, dy, w, h, a = Rig.shadow(s, Rig.SPECS.bunny, k)
  ok(dx < 0); eq(a, 0)
end)

test("rig: plane angle sums the chain's turns about z and wraps", function()
  local function qz(a) return { x = 0, y = 0, z = math.sin(a / 2), w = math.cos(a / 2) } end
  near(Rig.plane_angle({ qz(0.1), qz(0.2) }), 0.3, 1e-12)
  near(Rig.plane_angle({ qz(3), qz(1) }), 4 - 2 * math.pi, 1e-12)
  near(Rig.plane_angle({ { x = 0, y = 1, z = 0, w = 0 }, qz(0.1) }), 0.1, 1e-12)
end)

test("rig: the bow trails a chest turn by at most 0.2 rad and settles back on it", function()
  local b = Rig.bow_state()
  local turn = Rig.bow(b, 1 / 60, 1, 0, 1, 1, true)
  near(b.angle, 1 - 0.2, 1e-12)
  near(turn, -0.2 + math.rad(1.5) * math.sin(b.clock * 1.9), 1e-12)
  for _ = 1, 600 do Rig.bow(b, 1 / 60, 1, 0, 1, 1, true) end
  near(b.angle, 1, 1e-3); near(b.spin, 0, 1e-2)
end)

test("rig: the bow is kicked by a turn and a start, and holds still while hidden", function()
  local b = Rig.bow_state()
  Rig.bow(b, 1 / 60, 0, 0, 1, 1, true)
  Rig.bow(b, 1 / 60, 0, 0, -1, 1, true)
  ok(b.angle < 0, "a facing change swings it")
  local c = Rig.bow_state()
  Rig.bow(c, 0.1, 0, 1, 1, 0, true)
  ok(c.angle < 0, "a start leaves it behind")
  local before = c.angle
  Rig.bow(c, 0.1, 0.5, 0, -1, 0, false)
  eq(c.angle, before); eq(c.last_sign, -1); eq(c.last_speed, 0)
end)

test("rig: a long frame steps the bow's spring at most 1/30 s", function()
  local b = Rig.bow_state()
  Rig.bow(b, 5, 0.1, 0, 1, 1, true)
  near(b.spin, -70 * -0.1 / 30, 1e-12)
  ok(math.abs(b.angle - 0.1) <= 0.2)
end)

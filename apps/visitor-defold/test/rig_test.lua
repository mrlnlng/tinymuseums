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
  eq(e.kiki_bow, false); eq(e.kiki_body, false); eq(e.bowtie, true); eq(e.ear_L, true)
  e = Rig.costumes(parts, "kiki", nil, "cardigan-red")
  eq(e.kiki_body, true); eq(e.cardigan, true); eq(e.kiki_bow, false); eq(e.bowtie, false); eq(e.ear_L, false)
  e = Rig.costumes(parts, nil, "kiki", nil)
  eq(e.kiki_bow, true); eq(e.kiki_body, false); eq(e.bowtie, true); eq(e.ear_L, true)
  -- A hidden body part comes back when nothing hides it: the otter's star, the cat's ribbon.
  local hides_star = { { node = "hat", costume = "daisy-clip", part = "bow", hides = "otter_star" } }
  eq(Rig.costumes(hides_star, nil, "daisy-clip", nil).otter_star, false)
  eq(Rig.costumes(hides_star, nil, nil, nil).otter_star, true)
end)

test("rig: a dress's parts stand in at DRESS_UNDER_TOP under a top", function()
  local parts = {
    { node = "dress", costume = "kiki", part = "body", hides = "bowtie", order = 9 },
    { node = "dress_under", costume = "kiki", part = "body", hides = "bowtie", order = 3.4, under_of = "dress" },
    { node = "dress_bow", costume = "kiki", part = "bow", hides = "", order = 17 },
    { node = "cardigan", costume = "cardigan-red", part = "body", hides = "", order = 3.5 },
  }
  local e = Rig.costumes(parts, "kiki", "kiki", "cardigan-red")
  eq(e.dress, false); eq(e.dress_under, true); eq(e.cardigan, true); eq(e.dress_bow, true)
  e = Rig.costumes(parts, "kiki", nil, nil)
  eq(e.dress, true); eq(e.dress_under, false); eq(e.cardigan, false); eq(e.dress_bow, false)
  -- A top alone does not lower a dress that is not worn.
  e = Rig.costumes(parts, nil, nil, "cardigan-red")
  eq(e.dress, false); eq(e.dress_under, false); eq(e.cardigan, true)
  -- An under-top part stays under the cardigan's lowest piece but above the torso and far arm.
  ok(Rig.depth(3.5) > Rig.depth(Rig.DRESS_UNDER_TOP))
  ok(Rig.depth(Rig.DRESS_UNDER_TOP + 0.009) < Rig.depth(3.5))
end)

test("rig: draw order maps to one increasing z step, pin depth included", function()
  eq(Rig.Z_PER_ORDER, 0.001)
  eq(Rig.depth(0), 0)
  near(Rig.depth(3.2), 0.0032, 1e-12)
  ok(Rig.depth(3.2) < Rig.depth(4)) -- far arm behind near arm
  ok(Rig.depth(9) < Rig.depth(10)) -- dress behind the Kiki paw
  ok(Rig.depth(12) < Rig.depth(17) and Rig.depth(17) < Rig.depth(18)) -- chest bow under the headpieces
  ok(Rig.depth(18) > Rig.depth(12))
  -- A pinned bow at order 12 rides the rig's own scale, as the meshes do.
  local k = 0.71
  near(k * Rig.depth(12), 0.00852, 1e-12)
end)

test("rig: the floor shadow narrows through a turn and fades in the air", function()
  local s = Rig.state("right")
  local k = 0.7
  local dx, dy, w, h, a = Rig.shadow(s, Rig.SPECS.bunny, k)
  near(dx, k * (900 - 872) / 1000, 1e-12); near(dy, k * (2162 - 2128) / 1000, 1e-12)
  near(w, k * 0.82, 1e-12); near(h, k * 0.11, 1e-12); eq(a, 1)
  s.turn = 0 -- edge-on, the turn's hop lifts it 0.03
  dx, dy, w, h, a = Rig.shadow(s, Rig.SPECS.bunny, k)
  near(w, k * 0.82 * 0.6 * (1 - 0.075), 1e-12); near(h, k * 0.11 * (1 - 0.075), 1e-12); near(a, 1 - 0.18, 1e-12)
  s.turn = 1 -- a foot 0.1 up shrinks it by a quarter and fades it to 0.4
  dx, dy, w, h, a = Rig.shadow(s, Rig.SPECS.bunny, k, 0.1)
  near(w, k * 0.82 * 0.75, 1e-12); near(h, k * 0.11 * 0.75, 1e-12); near(a, 0.4, 1e-12)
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

test("rig: the higher foot's lift above its rest, never below 0", function()
  local feet = { { rest_y = -0.916 }, { rest_y = -0.926 } }
  eq(Rig.foot_lift({ -0.92, -0.93 }, feet), 0)
  near(Rig.foot_lift({ -0.916, -0.826 }, feet), 0.1, 1e-12)
end)

test("rig: the clip: idle at rest, walk by phase, one blinking stride when due, the jump by rise", function()
  local clips = { jump_levels = 9, jump_step = 1.01, jump_duration = 9.08, blink_phase = 0.5 }
  local half = function() return 0.5 end
  local s = Rig.state("right")
  local name, cursor, blend = Rig.clip(s, 0.016, clips, half)
  eq(name, "idle"); eq(cursor, nil); eq(blend, 0.1)
  s.walk, s.phase = 1, 0.3
  name, cursor, blend = Rig.clip(s, 0.016, clips, half)
  eq(name, "walk"); near(cursor, 0.3, 1e-12); eq(blend, 0)
  -- The first blink is due at 2 + 0.5 x 3 = 3.5 s; it waits for the stride's blink phase.
  s.clock = 3.6
  eq(Rig.clip(s, 0, clips, half), "walk")
  s.phase = 0.51
  eq(Rig.clip(s, 0, clips, half), "walk_blink")
  s.phase = 0.6
  eq(Rig.clip(s, 0, clips, half), "walk_blink")
  s.phase = 0.7
  eq(Rig.clip(s, 0, clips, half), "walk")
  near(s.next_blink, 3.6 + 2.2 + 0.5 * 3.5, 1e-12)
  -- In the air: level 0 leaving the floor (rise 1) .. 8 coming down (rise -1), at the walk's phase.
  s.air, s.rise, s.phase = 0.5, 1, 0.25
  name, cursor, blend = Rig.clip(s, 0, clips, half)
  eq(name, "jump"); near(cursor, 0.25 / 9.08, 1e-12); eq(blend, 0.08)
  s.rise = -1
  near(select(2, Rig.clip(s, 0, clips, half)), (8 * 1.01 + 0.25) / 9.08, 1e-12)
  s.rise = 0
  near(select(2, Rig.clip(s, 0, clips, half)), (4 * 1.01 + 0.25) / 9.08, 1e-12)
  s.air = 0 -- landing blends back out as fast
  eq(select(3, Rig.clip(s, 0, clips, half)), 0.08)
end)

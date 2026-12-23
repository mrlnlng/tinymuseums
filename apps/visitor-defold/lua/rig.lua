-- The web hall's character rigs without three.js: rig-motion.ts (walk, turn, jump state) ported as is,
-- the parts of rig.ts render() that size, turn and squash the model, where the model stands in the
-- world, the floor shadow, the chest bow's spring and costume-visibility.ts. Breathing, head sway, ear
-- twitches and blinks are baked into the model's idle clip, blinks while walking and the jump pose into
-- clips of their own (tools/export-characters.mjs); M.clip picks one. No Defold calls.
local M = {}

-- rig.ts SPECS: the fixed frame in the 1668 x 2388 layer canvas. The standing character spans
-- spriteTop to feet; centerX is the body's middle.
-- aspect: the web rig canvas's width / height (rig.ts SPECS frame); w_per_h: canvas width per character
-- height, which sizes the entrance mirror's reflection and decides when it is in the glass
-- (mirror-reflection.ts uses canvasHeight * rig.aspect).
M.SPECS = {
  bunny = { aspect = 1520 / (2262 - 48), w_per_h = 1520 / (2162 - 248), frame = { spriteTop = 248, feet = 2162, centerX = 872 }, squashY = 2143, shadow = { x = 900, y = 2128, width = 820, height = 110 } },
  cat = { aspect = 1740 / (2245 - 100), w_per_h = 1740 / (2145 - 225), frame = { spriteTop = 225, feet = 2145, centerX = 840 }, squashY = 2125, shadow = { x = 935, y = 2128, width = 860, height = 110 } },
  otter = { aspect = 1640 / (2280 - 100), w_per_h = 1640 / (2170 - 266), frame = { spriteTop = 266, feet = 2170, centerX = 800 }, squashY = 2150, shadow = { x = 900, y = 2150, width = 880, height = 110 } },
  cheese = { aspect = 1740 / (2280 - 100), w_per_h = 1740 / (2180 - 268), frame = { spriteTop = 268, feet = 2180, centerX = 850 }, squashY = 2160, shadow = { x = 950, y = 2160, width = 880, height = 110 } },
  bruce = { aspect = 1740 / (2262 - 100), w_per_h = 1740 / (2162 - 250), frame = { spriteTop = 250, feet = 2162, centerX = 834 }, squashY = 2143, shadow = { x = 910, y = 2140, width = 880, height = 110 } },
}

-- rig.ts canvasToModel: model units are canvas px / 1000 from (834, 1194), y up.
function M.canvas_x(x) return (x - 834) / 1000 end
function M.canvas_y(y) return (1194 - y) / 1000 end

-- tools/export-characters.mjs Z_PER_ORDER: one model-space z step per web draw order. A mesh's node z
-- is this times its order; a sprite pinned to a bone is placed at the same depth with the rig's scale.
M.Z_PER_ORDER = 0.001
-- rig.ts DRESS_UNDER_TOP: where a dress's own parts draw while a top covers it.
M.DRESS_UNDER_TOP = 3.4
-- The highest draw order in the exported rigs (the headpieces), for a reflection's depth budget.
M.MAX_ORDER = 18
function M.depth(order) return M.Z_PER_ORDER * order end

-- rig-motion.ts -----------------------------------------------------------------------------------
local WALK_BLEND_SECONDS, TURN_SECONDS, MIN_STEP_RATE, AIR_BLEND_SECONDS, MAX_STEP_RATE = 0.18, 0.18, 0.6, 0.08, 1.5

function M.state(facing)
  return { phase = 0, walk = 0, turn = facing == "left" and -1 or 1, speed = 0, squash = 0, rise = 0, air = 0, lift = 0 }
end

local function approach(value, target, step)
  if value < target then return math.min(target, value + step) end
  return math.max(target, value - step)
end

-- jump: { squash, rise, lift, airborne } or nil for grounded.
function M.step(s, dt, moving, facing, speed, cycle_seconds, jump)
  jump = jump or { squash = 0, rise = 0, lift = 0, airborne = false }
  if moving and s.walk == 0 then s.phase = 0 end
  s.walk = approach(s.walk, moving and 1 or 0, dt / WALK_BLEND_SECONDS)
  s.speed = moving and speed or 0
  local rate = math.min(MAX_STEP_RATE, math.max(MIN_STEP_RATE, speed))
  if s.walk > 0 then s.phase = (s.phase + (dt / cycle_seconds) * rate) % 1 end
  s.turn = approach(s.turn, facing == "right" and 1 or -1, (dt * 2) / TURN_SECONDS)
  s.squash, s.rise, s.lift = jump.squash, jump.rise, jump.lift
  s.air = approach(s.air, jump.airborne and 1 or 0, dt / AIR_BLEND_SECONDS)
end

-- rig.ts render() ---------------------------------------------------------------------------------

-- The walk weight eased as render() eases it (smoothstep).
function M.walk_weight(s) return s.walk * s.walk * (3 - 2 * s.walk) end

-- The model's own scale and lift, in model units: turning squeezes it edge-on with a small hop, a jump
-- squashes it against the floor (around squashY) and stretches it in the air.
function M.pose(s, spec)
  local across = math.sin(s.turn * math.pi / 2)
  local sign = across >= 0 and 1 or -1
  local hop = 1 - across * across
  local sx = sign * math.max(0.04, math.abs(across)) * (1 - 0.6 * s.squash)
  local sy = (1 + 0.05 * hop) * (1 + s.squash)
  local y = M.canvas_y(spec.squashY) * (1 - sy) + 0.03 * hop
  return sx, sy, y
end

-- World units per model unit for a character `height` tall (spriteTop to feet, as the old sprite),
-- and the model origin's offset from the character's feet and body middle, in model units.
function M.place(spec, height)
  local f = spec.frame
  local k = height / ((f.feet - f.spriteTop) / 1000)
  return k, M.canvas_y(f.feet), M.canvas_x(f.centerX)
end

-- The floor shadow (rig.ts render): centre and size in world units relative to the character's feet
-- and body middle, and its opacity. It narrows edge-on through a turn, shrinks and fades as a foot
-- lifts (foot_lift: model units, M.foot_lift) or the turn hops, and fades out in the air.
function M.shadow(s, spec, k, foot_lift)
  local sh, f = spec.shadow, spec.frame
  local across = math.abs(math.sin(s.turn * math.pi / 2))
  local sign = math.sin(s.turn * math.pi / 2) >= 0 and 1 or -1
  local hop = 1 - across * across
  local lift = (foot_lift or 0) + 0.03 * hop
  local shrink = math.max(0, 1 - 2.5 * lift)
  local width = k * sh.width / 1000 * math.max(0.6, across) * shrink
  return k * sign * (sh.x - f.centerX) / 1000, k * (f.feet - sh.y) / 1000, width, k * sh.height / 1000 * shrink,
    math.max(0, 1 - 6 * lift) * (1 - s.air)
end

-- rig.ts render's lift: how far the higher foot stands above its rest, in model units. ys: each foot's
-- model-space y now; feet: the generated rig's feet ({ rest_y }).
function M.foot_lift(ys, feet)
  local lift = 0
  for i, foot in ipairs(feet) do lift = math.max(lift, ys[i] - foot.rest_y) end
  return lift
end

-- Which baked clip stands the rig, and where (normalised cursor), with the blend into it (s): "idle" at
-- rest (it plays on its own); "walk" by phase; "walk_blink" for one stride when rig.ts's blink clock
-- (every 2.2-5.7 s) comes due; "jump" whenever the jump pose shows (air > 0), at the nearest baked rise.
-- clips: the generated rig's clips; random: math.random or a test's.
local function pick(s, dt, clips, random)
  random = random or math.random
  s.clock = (s.clock or 0) + dt
  s.next_blink = s.next_blink or 2 + random() * 3
  local w = M.walk_weight(s)
  local phase = w > 0 and (s.phase > 0.5 and 1 - (1 - s.phase) * w or s.phase * w) or 0
  if s.air > 0 then
    local level = math.floor((1 - s.rise) / 2 * (clips.jump_levels - 1) + 0.5)
    return "jump", (level * clips.jump_step + phase) / clips.jump_duration
  end
  if w == 0 then s.blinking = false; return "idle" end
  local at, span = clips.blink_phase, 0.14
  if s.blinking then
    if s.phase < at or s.phase > at + span then
      s.blinking = false
      s.next_blink = s.clock + 2.2 + random() * 3.5
    end
  elseif w == 1 and s.clock >= s.next_blink and s.phase >= at and s.phase < at + 0.05 then
    s.blinking = true
  end
  return s.blinking and "walk_blink" or "walk", phase
end

function M.clip(s, dt, clips, random)
  local name, cursor = pick(s, dt, clips, random)
  local blend = (name == "jump" or s.last_clip == "jump") and AIR_BLEND_SECONDS or name == "idle" and 0.1 or 0
  s.last_clip = name
  return name, cursor, blend
end

-- rig.ts planeAngle: the sum of each bone's turn in the picture's plane, wrapped to [-pi, pi].
-- quats: { x, y, z, w } local rotations, the bone first.
function M.plane_angle(quats)
  local angle = 0
  for _, q in ipairs(quats) do angle = angle + 2 * math.atan2(q.z, q.w) end
  return math.atan2(math.sin(angle), math.cos(angle))
end

-- The chest bow hangs from its knot and trails the chest's sway (`body`, its plane angle), starts,
-- stops and turns: rig.ts render()'s 70/5 spring, the trail held to +-0.2 rad, a 1.5 degree sway.
-- Returns the bow's turn about its knot, in the bone's plane. `sign` is the facing (1 or -1), `idle`
-- 1 - the walk weight. A hidden bow keeps its angle but still tracks speed and facing.
function M.bow_state() return { angle = 0, spin = 0, turn = 0, clock = 0, last_speed = 0, last_sign = 0 } end

function M.bow(b, dt, body, speed, sign, idle, visible)
  b.clock = b.clock + dt
  if dt > 0 and visible then
    local step = math.min(dt, 1 / 30)
    local accel = (speed - b.last_speed) / dt
    if b.last_sign ~= 0 and sign ~= b.last_sign then b.spin = b.spin - 1.5 end
    b.spin = b.spin + (-70 * (b.angle - body) - 5 * b.spin) * step - accel * dt
    b.angle = b.angle + b.spin * step
    local trail = math.max(-0.2, math.min(0.2, b.angle - body))
    b.angle = body + trail
    b.turn = trail + math.rad(1.5) * math.sin(b.clock * 1.9) * (0.4 + 0.6 * idle)
  end
  b.last_speed, b.last_sign = speed, sign
  return b.turn
end

-- costume-visibility.ts: parts = { { node, costume, part, hides, order, under_of } }. Returns
-- enabled[node] = true/false for every costume part and every body part any of them can hide. Every name
-- in a hides list starts visible, so a body part returns when the costume that hid it comes off; a
-- dress's under-top copy (under_of) stands in for its original while another costume is worn over it.
function M.costumes(parts, dress, bow, top, shoes)
  local stacked = top ~= nil and top ~= dress
  local enabled = {}
  for _, p in ipairs(parts) do
    for name in (p.hides or ""):gmatch("[^,%s]+") do
      if enabled[name] == nil then enabled[name] = true end
    end
  end
  local has_under = {}
  for _, p in ipairs(parts) do if p.under_of then has_under[p.under_of] = true end end
  for _, p in ipairs(parts) do
    local visible
    if p.under_of then
      visible = stacked and dress == p.costume
    elseif p.part == "bow" then
      visible = bow == p.costume
    elseif p.part == "shoe" then
      visible = shoes == p.costume
    elseif dress == p.costume and stacked and has_under[p.node] then
      visible = false -- its under-top copy draws instead
    else
      visible = dress == p.costume or top == p.costume
    end
    enabled[p.node] = visible
  end
  for _, p in ipairs(parts) do
    if enabled[p.node] then
      for name in (p.hides or ""):gmatch("[^,%s]+") do enabled[name] = false end
    end
  end
  return enabled
end

return M

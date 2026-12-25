-- Another visitor's character: one instance of a body's rig collection (main/characters/<kind>_rig),
-- dressed and posed as main/hall.script poses the local visitor's (rig.ts render()).
-- Call from the script that owns the collection factories.
local Rig = require "lua.rig"
local C = require "lua.config"
local Booth = require "lua.booth"
local Worn = require "main.booth_worn"

local M = {}

local RIGS = {
  bunny = require "main.characters.bunny_rig",
  cat = require "main.characters.cat_rig",
  otter = require "main.characters.otter_rig",
  bruce = require "main.characters.bruce_rig",
  cheese = require "main.characters.cheese_rig",
}

-- ids: what collectionfactory.create returned.
function M.new(kind, ids, facing)
  local rig = ids[hash("/rig")]
  local f = { kind = kind, ids = ids, go = rig, model = msg.url(nil, rig, "model"), shadow_go = ids[hash("/shadow")],
    state = Rig.state(facing > 0 and "right" or "left"), bow = Rig.bow_state(), pins = {}, worn = {}, anim = "idle" }
  f.shadow_url = msg.url(nil, f.shadow_go, "sprite")
  model.play_anim(f.model, "idle", go.PLAYBACK_LOOP_FORWARD, { offset = math.random() })
  for _, pin in ipairs(RIGS[kind].pins) do
    local id = ids[hash("/" .. pin.name)]
    local url = msg.url(nil, id, "sprite")
    go.set(url, "size", vmath.vector3(pin.w, pin.h, 0))
    local chain = {}
    for i, name in ipairs(pin.chain) do chain[i] = model.get_go(f.model, name) end
    f.pins[#f.pins + 1] = { name = pin.name, id = id, url = url, bone = model.get_go(f.model, pin.bone), chain = chain,
      q = vmath.quat(pin.q[1], pin.q[2], pin.q[3], pin.q[4]), at = vmath.vector3(pin.x, pin.y, pin.z), order = pin.order,
      knot = vmath.vector3(pin.knot[1], pin.knot[2], pin.knot[3]), rigid = pin.rigid }
  end
  return f
end

function M.dress(f, dress, bow, top, shoes, props)
  local enabled = Rig.costumes(RIGS[f.kind].parts, dress, bow, top, shoes)
  Booth.hide_own_bow(enabled, props)
  for node, on in pairs(enabled) do pcall(model.set_mesh_enabled, f.model, node, on) end
  for _, p in ipairs(f.pins) do
    p.hidden = enabled[p.name] == false
    msg.post(p.url, p.hidden and "disable" or "enable")
  end
end

function M.delete(f)
  go.delete(f.ids)
  for _, s in pairs(f.worn) do go.delete(s.id) end
end

-- v: the visitor (lua/presence_peers.lua visitors()); b: { height, centerY, z } of a character here.
-- hop: world units to lift them by (a jump, a speech bubble's hop); jump: traversal's jump_pose.
function M.pose(f, dt, v, b, z, hop, jump)
  local r, spec, m = f.state, Rig.SPECS[f.kind], f.model
  local speed = math.abs(v.vx)
  Rig.step(r, dt, speed > 0.12, v.facing > 0 and "right" or "left", speed / C.move.maxSpeed, 1, jump)
  local w = Rig.walk_weight(r)
  local anim, cursor, blend
  if r.air > 0 or f.anim == "jump" then anim, cursor, blend = Rig.clip(r, dt, RIGS[f.kind].clips) end
  if anim ~= "jump" then anim = w > 0 and "walk" or "idle" end
  if anim ~= f.anim then
    f.anim = anim
    if anim ~= "idle" then model.play_anim(m, anim, go.PLAYBACK_LOOP_FORWARD, { playback_rate = 0, blend_duration = blend })
    else model.play_anim(m, "idle", go.PLAYBACK_LOOP_FORWARD, { offset = math.random(), blend_duration = blend or 0.1 }) end
  end
  if anim == "jump" then go.set(m, "cursor", cursor) end
  if anim == "walk" then go.set(m, "cursor", r.phase > 0.5 and 1 - (1 - r.phase) * w or r.phase * w) end
  local sx, sy, lift = Rig.pose(r, spec)
  local k, feet, center = Rig.place(spec, b.height)
  local x, cy = v.x, b.centerY + hop
  -- The running somersault turns them about their middle, as main/hall.script turns "bunny".
  local spin = vmath.quat_rotation_z(math.rad(-(jump and jump.flip or 0)))
  local at_go = vmath.vector3(x, cy, z) + vmath.rotate(spin, vmath.vector3(-k * sx * center, -b.height / 2 - k * feet + k * lift, 0))
  go.set_position(at_go, f.go)
  go.set_rotation(spin, f.go)
  go.set_scale(vmath.vector3(k * math.abs(sx), k * sy, k), f.go)
  local ox = x - k * sx * center
  go.set(m, "mirror", vmath.vector4(sx < 0 and -1 or 1, ox, 0, 0))
  local sdx, sdy, sw, shh, sa = Rig.shadow(r, spec, k)
  go.set_position(vmath.vector3(x + sdx, b.centerY - b.height / 2 + sdy, z - 0.02), f.shadow_go)
  go.set(f.shadow_url, "size", vmath.vector3(sw, shh, 0))
  go.set(f.shadow_url, "tint.w", sa)
  -- Bone transforms are last frame's: carry each piece by what the figure has moved since, or it slips off
  -- the body in a walk (boots showed the foot behind them).
  local stood = go.get_world_position(f.go)
  local move_x, move_y = at_go.x - stood.x, at_go.y - stood.y
  for _, p in ipairs(f.pins) do
    local chain = {}
    for i, bone in ipairs(p.chain) do chain[i] = go.get_rotation(bone) end
    local turn = p.rigid and 0 or Rig.bow(f.bow, dt, Rig.plane_angle(chain), r.speed, sx < 0 and -1 or 1, 1 - w, not p.hidden)
    local c, s = math.cos(turn), math.sin(turn)
    local dx, dy = p.at.x - p.knot.x, p.at.y - p.knot.y
    local at = go.get_world_transform(p.bone) * vmath.vector4(p.knot.x + c * dx - s * dy, p.knot.y + s * dx + c * dy, p.at.z, 1)
    local q = go.get_world_rotation(p.bone) * vmath.quat_rotation_z(turn) * p.q
    local ws = go.get_world_scale(p.bone)
    at.x, at.y = at.x + move_x, at.y + move_y
    if sx < 0 then at.x = 2 * ox - at.x; q = vmath.quat(q.x, -q.y, -q.z, q.w) end
    go.set_position(vmath.vector3(at.x, at.y, z + k * Rig.depth(p.order)), p.id)
    go.set_rotation(q, p.id)
    go.set_scale(vmath.vector3(math.abs(ws.x), math.abs(ws.y), 1), p.id)
    sprite.set_hflip(p.url, sx < 0)
  end
  if v.props then Worn.draw(f.worn, v.props, { kind = f.kind, model = m, mirrored = sx < 0, ox = ox, move_x = move_x, move_y = move_y, z = z, k = k }) end
end

return M

-- The visitor's rig in a room other than the hall: the same loading, dressing and posing as
-- main/hall.script (rig_loaded, load_rig, apply_outfit, pose_rig), for a room script's `self` with a
-- "bunny" game object, its four *_rig collection factories and self.rig = Rig.state(...).
-- shortcut: copied from hall.script rather than shared, so this stream leaves the hall alone; move the
-- hall onto this module when the streams have merged.
local Rig = require "lua.rig"
local RIGS = {
  bunny = require "main.characters.bunny_rig",
  cat = require "main.characters.cat_rig",
  otter = require "main.characters.otter_rig",
  bruce = require "main.characters.bruce_rig",
  cheese = require "main.characters.cheese_rig",
}
local M = { RIGS = RIGS }

local function probe(line)
  if html5 then html5.run("console.log(" .. string.format("%q", line) .. ")") else print(line) end
end

function M.apply_outfit(self)
  if not self.rig_model then return end
  local o = self.outfit or {}
  local enabled = Rig.costumes(RIGS[self.rig_kind].parts, o.dress, o.bow, o.top, o.shoes)
  for node, on in pairs(enabled) do
    if not pcall(model.set_mesh_enabled, self.rig_model, node, on) and node ~= "bowtie" then probe("TM_RIG no mesh " .. node) end
  end
  for _, p in ipairs(self.pins or {}) do
    p.hidden = enabled[p.name] == false
    msg.post(p.url, p.hidden and "disable" or "enable")
  end
end

local function play_idle(self, blend)
  model.play_anim(self.rig_model, "idle", go.PLAYBACK_LOOP_FORWARD, { offset = math.random(), blend_duration = blend })
end

local function rig_loaded(self, kind, ids)
  local rig = ids[hash("/rig")]
  self.rig_ids, self.rig_go = ids, rig
  self.rig_model = msg.url(nil, rig, "model")
  self.shadow_go, self.shadow_url = ids[hash("/shadow")], msg.url(nil, ids[hash("/shadow")], "sprite")
  go.set_parent(rig, "bunny", false)
  play_idle(self, 0)
  self.rig_anim = "idle"
  self.pins = {}
  self.bow = Rig.bow_state()
  for _, pin in ipairs(RIGS[kind].pins) do
    local id = ids[hash("/" .. pin.name)]
    local url = msg.url(nil, id, "sprite")
    go.set(url, "size", vmath.vector3(pin.w, pin.h, 0))
    local chain = {}
    for i, name in ipairs(pin.chain) do chain[i] = model.get_go(self.rig_model, name) end
    self.pins[#self.pins + 1] = { name = pin.name, id = id, url = url, bone = model.get_go(self.rig_model, pin.bone), chain = chain,
      q = vmath.quat(pin.q[1], pin.q[2], pin.q[3], pin.q[4]), at = vmath.vector3(pin.x, pin.y, pin.z), order = pin.order,
      knot = vmath.vector3(pin.knot[1], pin.knot[2], pin.knot[3]), rigid = pin.rigid }
  end
  msg.post("bunny#sprite", "disable")
  M.apply_outfit(self)
  probe("TM_RIG ready " .. kind)
end

function M.load(self, kind)
  if self.rig_kind == kind then return end
  if self.rig_ids then
    go.delete(self.rig_ids)
    collectionfactory.unload("#" .. self.rig_kind .. "_rig")
    self.rig_ids, self.rig_go, self.rig_model, self.pins = nil, nil, nil, nil
    msg.post("bunny#sprite", "enable")
  end
  self.rig_kind = kind
  self.rig_spec = Rig.SPECS[kind]
  collectionfactory.load("#" .. kind .. "_rig", function(self, url, ok)
    if self.rig_kind ~= kind then return collectionfactory.unload(url) end
    if ok then rig_loaded(self, kind, collectionfactory.create(url)) else probe("TM_RIG load failed " .. kind) end
  end)
end

function M.pose(self, dt, t, b)
  local r, spec, m = self.rig, self.rig_spec, self.rig_model
  local w = Rig.walk_weight(r)
  local anim = w > 0 and "walk" or "idle"
  if anim ~= self.rig_anim then
    self.rig_anim = anim
    if anim == "walk" then model.play_anim(m, "walk", go.PLAYBACK_LOOP_FORWARD, { playback_rate = 0 })
    else play_idle(self, 0.1) end
  end
  if anim == "walk" then go.set(m, "cursor", r.phase > 0.5 and 1 - (1 - r.phase) * w or r.phase * w) end
  local sx, sy, lift = Rig.pose(r, spec)
  local k, feet, center = Rig.place(spec, b.height)
  go.set_position(vmath.vector3(-k * sx * center, -b.height / 2 - k * feet + k * lift, 0), self.rig_go)
  go.set_scale(vmath.vector3(k * math.abs(sx), k * sy, k), self.rig_go)
  local ox = t.x - k * sx * center
  go.set(m, "mirror", vmath.vector4(sx < 0 and -1 or 1, ox, 0, 0))
  local sdx, sdy, sw, shh, sa = Rig.shadow(r, spec, k)
  go.set_position(vmath.vector3(t.x + sdx, b.centerY - b.height / 2 + sdy, b.z - 0.02), self.shadow_go)
  go.set(self.shadow_url, "size", vmath.vector3(sw, shh, 0))
  go.set(self.shadow_url, "tint.w", sa * (self.dimmed or 1)) -- setOpacity fades the floor shadow too
  -- Bone transforms are last frame's: carry each piece by what the figure has moved since, or it slips off
  -- the body in a walk (boots showed the foot behind them).
  local stood, own, body = go.get_world_position(self.rig_go), go.get_position(self.rig_go), go.get_position("bunny")
  local move_x, move_y = ox - stood.x, body.y + own.y - stood.y
  for _, p in ipairs(self.pins) do
    local chain = {}
    for i, bone in ipairs(p.chain) do chain[i] = go.get_rotation(bone) end
    local turn = p.rigid and 0 or Rig.bow(self.bow, dt, Rig.plane_angle(chain), r.speed, sx < 0 and -1 or 1, 1 - w, not p.hidden)
    local c, s = math.cos(turn), math.sin(turn)
    local dx, dy = p.at.x - p.knot.x, p.at.y - p.knot.y
    local at = go.get_world_transform(p.bone) * vmath.vector4(p.knot.x + c * dx - s * dy, p.knot.y + s * dx + c * dy, p.at.z, 1)
    local q = go.get_world_rotation(p.bone) * vmath.quat_rotation_z(turn) * p.q
    local ws = go.get_world_scale(p.bone)
    at.x, at.y = at.x + move_x, at.y + move_y
    if sx < 0 then at.x = 2 * ox - at.x; q = vmath.quat(q.x, -q.y, -q.z, q.w) end
    go.set_position(vmath.vector3(at.x, at.y, b.z + k * Rig.depth(p.order)), p.id)
    go.set_rotation(q, p.id)
    go.set_scale(vmath.vector3(math.abs(ws.x), math.abs(ws.y), 1), p.id)
    sprite.set_hflip(p.url, sx < 0)
  end
end

return M

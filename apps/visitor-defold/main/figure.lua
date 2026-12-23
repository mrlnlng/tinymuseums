-- A dressed character rig in a room that is not the hall: main/hall.script's load_rig, apply_outfit and
-- pose_rig as an object, so a room can stand more than one (the atelier's visitor and its closet's
-- figure). The calling script needs a dynamic collection factory per body, "#<kind>_rig", and calls
-- every method from its own callbacks (go.* act in the caller's collection).
local Rig = require "lua.rig"

local RIGS = {
  bunny = require "main.characters.bunny_rig",
  cat = require "main.characters.cat_rig",
  otter = require "main.characters.otter_rig",
  bruce = require "main.characters.bruce_rig",
  cheese = require "main.characters.cheese_rig",
}

local M = {}
M.__index = M
local LOADING = {}
local NO_CLIP = vmath.vector4(-1e5, -1e5, 1e5, 1e5)
local RECT, OVAL = vmath.vector4(0, 0, 0, 0), vmath.vector4(1, 0, 0, 0) -- clip_oval: the window, or its ellipse

-- look: { kind, costume, bow, top, shoes }; ready(figure) once the rig stands, failed() if it cannot load.
function M.new(look, ready, failed)
  local f = setmetatable({ rig = Rig.state("right"), bow = Rig.bow_state(), pins = {}, mesh_on = {}, ready = ready, failed = failed, visible = true }, M)
  f:wear(look)
  return f
end

-- Enabling a mesh appends it to the model's draw list, so a costume toggled from a `pairs` walk can
-- land behind the body it belongs over. Toggle in ascending draw order, once per change: the last
-- enabled layer is the one the web paints last, and equal orders break by node name (not by hash).
local function dress(f)
  if not f.model then return end
  local parts = RIGS[f.kind].parts
  local enabled = Rig.costumes(parts, f.look.costume, f.look.bow, f.look.top, f.look.shoes)
  local rank = {}
  for _, p in ipairs(parts) do rank[p.node] = p.order or 0 end
  local nodes = {}
  for node, on in pairs(enabled) do nodes[#nodes + 1] = { node = node, on = on, order = rank[node] or 0 } end
  table.sort(nodes, function(a, b)
    if a.order ~= b.order then return a.order < b.order end
    return a.node < b.node
  end)
  for _, n in ipairs(nodes) do
    if f.mesh_on[n.node] ~= n.on then
      pcall(model.set_mesh_enabled, f.model, n.node, n.on)
      f.mesh_on[n.node] = n.on
    end
  end
  for _, p in ipairs(f.pins) do p.hidden = enabled[p.name] == false end
  f:show(f.visible)
end

local function play_idle(f, blend)
  model.play_anim(f.model, "idle", go.PLAYBACK_LOOP_FORWARD, { offset = math.random(), blend_duration = blend })
  f.anim = "idle"
end

-- Rig.clip's choice played on model m, given the clip playing (current); "idle" starts at random.
-- Returns the clip now playing.
function M.play(current, m, r, dt, clips)
  local anim, cursor, blend = Rig.clip(r, dt, clips)
  if anim ~= current then
    if anim == "jump" or anim == "walk_blink" then
      local line = "TM_RIG clip " .. anim
      if html5 then html5.run("console.log(" .. string.format("%q", line) .. ")") else print(line) end
    end
    if anim == "idle" then model.play_anim(m, "idle", go.PLAYBACK_LOOP_FORWARD, { offset = math.random(), blend_duration = blend })
    else model.play_anim(m, anim, go.PLAYBACK_LOOP_FORWARD, { playback_rate = 0, blend_duration = blend }) end
  end
  if cursor then go.set(m, "cursor", cursor) end
  return anim
end

-- Rig.foot_lift from the feet's bones (last frame's pose), in the model's own units.
function M.foot_lift(m, rig_go, feet)
  local base, scale = go.get_world_position(rig_go), go.get_world_scale(rig_go)
  local ys = {}
  for i, foot in ipairs(feet) do
    local at = go.get_world_transform(model.get_go(m, foot.bone)) * vmath.vector4(foot.x, foot.y, foot.z, 1)
    ys[i] = (at.y - base.y) / scale.y
  end
  return Rig.foot_lift(ys, feet)
end

local function loaded(f, kind, ids)
  f.ids = ids
  f.go = ids[hash("/rig")]
  f.model = msg.url(nil, f.go, "model")
  f.shadow_go = ids[hash("/shadow")]
  f.shadow_url = msg.url(nil, f.shadow_go, "sprite")
  f.pins = {}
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
  play_idle(f, 0)
  dress(f)
  if f.ready then f.ready(f) end
end

local function unload(f)
  if f.ids then go.delete(f.ids) end
  -- A new model starts with every mesh on, so what the old one had hidden must be hidden again.
  f.ids, f.go, f.model, f.pins, f.mesh_on = nil, nil, nil, {}, {}
end

-- A new body loads its rig (the old one stands until then); the same body only changes clothes.
function M:wear(look)
  self.look = look
  local kind = RIGS[look.kind] and look.kind or "bunny"
  if kind == self.kind then return dress(self) end
  self.kind = kind
  self.spec = Rig.SPECS[kind]
  local factory_url = msg.url("#" .. kind .. "_rig")
  local key = tostring(factory_url)
  local function done(ok)
    if self.kind ~= kind or self.deleted then return end
    if not ok then
      if self.failed then self.failed() end
      return print("TM_RIG load failed " .. kind)
    end
    unload(self)
    loaded(self, kind, collectionfactory.create(factory_url))
  end
  -- One load per factory at a time: several figures of one body (the mirror's) wait on the same load.
  if LOADING[key] then LOADING[key][#LOADING[key] + 1] = done; return end
  LOADING[key] = { done }
  collectionfactory.load(factory_url, function(_, _, ok)
    local waiting = LOADING[key]
    LOADING[key] = nil
    for _, f in ipairs(waiting) do f(ok) end
  end)
end

function M:show(on)
  self.visible = on
  if not self.ids then return end
  for _, id in pairs(self.ids) do msg.post(id, on and "enable" or "disable") end
  for _, p in ipairs(self.pins) do if p.hidden then msg.post(p.url, "disable") end end
end

function M:delete()
  self.deleted = true
  unload(self)
end

-- o: { x, base (the foot line: hall centerY - height / 2), height, z, dt, moving, facing ("left"|"right"),
-- speed (0..1), jump (traversal jump_pose) }. pose_rig in main/hall.script.
function M:pose(o)
  Rig.step(self.rig, o.dt, o.moving, o.facing, o.speed or 0, 1, o.jump)
  if not self.model then return end
  local r, spec, m = self.rig, self.spec, self.model
  local w = Rig.walk_weight(r)
  self.anim = M.play(self.anim, m, r, o.dt, RIGS[self.kind].clips)
  -- o.clip: a window in framebuffer px { x0, y0, x1, y1 } (a mirror's glass); o.oval: only the ellipse
  -- inside it (the atelier's oval glass); o.alpha: its opacity.
  local clip = o.clip and vmath.vector4(o.clip[1], o.clip[2], o.clip[3], o.clip[4]) or NO_CLIP
  local shape = o.clip and o.oval and OVAL or RECT
  local a = o.alpha or 1
  go.set(m, "clip", clip)
  go.set(m, "clip_oval", shape)
  go.set(m, "tint", vmath.vector4(a, a, a, a))
  for _, p in ipairs(self.pins) do go.set(p.url, "clip", clip); go.set(p.url, "clip_oval", shape); go.set(p.url, "tint.w", a) end
  local sx, sy, lift = Rig.pose(r, spec)
  local k, feet, center = Rig.place(spec, o.height)
  local rise = o.rise or 0
  local ox = o.x - k * sx * center
  go.set_position(vmath.vector3(ox, o.base + rise - k * feet + k * lift, o.z), self.go)
  go.set_scale(vmath.vector3(k * math.abs(sx), k * sy, k), self.go)
  go.set(m, "mirror", vmath.vector4(sx < 0 and -1 or 1, ox, 0, 0))
  local sdx, sdy, sw, shh, sa = Rig.shadow(r, spec, k, M.foot_lift(m, self.go, RIGS[self.kind].feet))
  go.set_position(vmath.vector3(o.x + sdx, o.base + sdy, o.z - 0.02), self.shadow_go)
  go.set(self.shadow_url, "size", vmath.vector3(sw, shh, 0))
  go.set(self.shadow_url, "clip", clip)
  go.set(self.shadow_url, "clip_oval", shape)
  go.set(self.shadow_url, "tint.w", o.shadow == false and 0 or sa * a)
  -- Bone transforms are last frame's: carry each piece by what the figure has moved since, or it slips off
  -- the body in a walk (boots showed the foot behind them).
  local stood = go.get_world_position(self.go)
  local move_x, move_y = ox - stood.x, o.base + rise - k * feet + k * lift - stood.y
  for _, p in ipairs(self.pins) do
    local chain = {}
    for i, bone in ipairs(p.chain) do chain[i] = go.get_rotation(bone) end
    local turn = p.rigid and 0 or Rig.bow(self.bow, o.dt, Rig.plane_angle(chain), r.speed, sx < 0 and -1 or 1, 1 - w, not p.hidden)
    local c, s = math.cos(turn), math.sin(turn)
    local dx, dy = p.at.x - p.knot.x, p.at.y - p.knot.y
    local at = go.get_world_transform(p.bone) * vmath.vector4(p.knot.x + c * dx - s * dy, p.knot.y + s * dx + c * dy, p.at.z, 1)
    local q = go.get_world_rotation(p.bone) * vmath.quat_rotation_z(turn) * p.q
    local ws = go.get_world_scale(p.bone)
    at.x, at.y = at.x + move_x, at.y + move_y
    if sx < 0 then at.x = 2 * ox - at.x; q = vmath.quat(q.x, -q.y, -q.z, q.w) end
    -- A hair above a model mesh of the same order: the web paints attachments after the body.
    go.set_position(vmath.vector3(at.x, at.y, o.z + k * (Rig.depth(p.order) + 0.0001)), p.id)
    go.set_rotation(q, p.id)
    go.set_scale(vmath.vector3(math.abs(ws.x), math.abs(ws.y), 1), p.id)
    sprite.set_hflip(p.url, sx < 0)
  end
end

return M

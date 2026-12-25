-- A dressed character: its body and the costumes it wears, each a collection of its own (tools/split-characters.mjs)
-- that the web build downloads only when somebody wears it (lua/character_packs.lua). The hall, the rooms, the pond,
-- the atelier and the other visitors all stand their characters with this.
--
-- What is on screen changes only when all of the next look is here: until then the old one stands and moves as it
-- did. A look asked for later replaces one still loading. The new pieces are posed, clear, for two frames first,
-- because a bone's place is known a frame late, and are then shown as the old ones go.
--
-- The calling script's game object needs one collection factory, `load_dynamically` and `dynamic_prototype`, and
-- calls every function here from its own callbacks (go.* act in the caller's collection).
local Rig = require "lua.rig"
local Packs = require "lua.character_packs"

local M = {
  RIGS = {
    bunny = require "main.characters.bunny_rig",
    cat = require "main.characters.cat_rig",
    otter = require "main.characters.otter_rig",
    bruce = require "main.characters.bruce_rig",
    cheese = require "main.characters.cheese_rig",
  },
  WARM = 2, -- frames a new piece is posed before it shows
  PATIENCE = 20, -- seconds without any character before the plain bunny stands in for one still loading
}
local RIGS = M.RIGS
local WHITE, CLEAR = vmath.vector4(1, 1, 1, 1), vmath.vector4(0, 0, 0, 0) -- premultiplied: gone is every channel at 0
local NO_CLIP, RECT = vmath.vector4(-1e5, -1e5, 1e5, 1e5), vmath.vector4(0, 0, 0, 0)

for _, rig in pairs(RIGS) do
  rig.owner, rig.order = {}, {}
  for _, p in ipairs(rig.parts) do rig.owner[p.node], rig.order[p.node] = p.costume, p.order or 0 end
end

local function probe(line)
  if html5 then html5.run("console.log(" .. string.format("%q", line) .. ")") else print(line) end
end

-- factory: the collection factory's address. o: { parent = game object the body rides, remote = another visitor's,
-- hide(enabled) = the caller's last word on which parts show, ready(doll) = a body has just come to stand }.
function M.new(factory, o)
  o = o or {}
  return { factory = factory, parent = o.parent, remote = o.remote, hide = o.hide, ready = o.ready, visible = true, tint = WHITE, pin_tint = WHITE }
end

-- The costumes of `look` this body has, each once.
local function wanted(kind, look)
  local list, seen = {}, {}
  for _, slot in ipairs({ "costume", "top", "bow", "shoes" }) do
    local id = look[slot]
    if id and RIGS[kind].groups[id] and not seen[id] then seen[id] = true; list[#list + 1] = id end
  end
  return list
end

-- The packs a look needs; the default bunny's body comes with the game.
function M.packs(look)
  local kind, names = RIGS[look.kind] and look.kind or "bunny", {}
  if kind ~= "bunny" then names[1] = kind end
  for _, id in ipairs(wanted(kind, look)) do names[#names + 1] = kind .. "-" .. id end
  return names
end

local function packs_state(d, look)
  local state = "ready"
  for _, name in ipairs(M.packs(look)) do
    local s = Packs.want(name, d.remote)
    if s == "failed" or (s == "loading" and state == "ready") then state = s end
  end
  return state
end

-- Creates the collection at `path` and hands over its ids; false when the factory is busy (ask again next frame).
-- An instance keeps its own resources, so the factory is free for the next collection straight away.
function M.spawn(factory, path, done)
  if collectionfactory.get_status(factory) ~= collectionfactory.STATUS_UNLOADED then return false end
  collectionfactory.set_prototype(factory, path)
  collectionfactory.load(factory, function(_, url, ok)
    local ids = ok and collectionfactory.create(url) or nil
    collectionfactory.unload(url)
    if not ids then probe("TM_RIG load failed " .. path) end
    done(ids)
  end)
  return true
end

local function add_pins(s, ids, costume)
  for _, pin in ipairs(RIGS[s.kind].pins) do
    if RIGS[s.kind].owner[pin.name] == costume then
      local id = ids[hash("/" .. pin.name)]
      local url = msg.url(nil, id, "sprite")
      go.set(url, "size", vmath.vector3(pin.w, pin.h, 0))
      go.set(url, "tint", CLEAR)
      local chain = {}
      for i, name in ipairs(pin.chain) do chain[i] = model.get_go(s.model, name) end
      s.pins[#s.pins + 1] = { name = pin.name, costume = costume, id = id, url = url, bone = model.get_go(s.model, pin.bone), chain = chain,
        q = vmath.quat(pin.q[1], pin.q[2], pin.q[3], pin.q[4]), at = vmath.vector3(pin.x, pin.y, pin.z), order = pin.order or 0,
        knot = vmath.vector3(pin.knot[1], pin.knot[2], pin.knot[3]), rigid = pin.rigid }
    end
  end
end

-- `m` in step with the body: the same clip at the same place in it.
local function join(s, m)
  local anim = s.anim or "idle"
  if anim == "idle" then model.play_anim(m, "idle", go.PLAYBACK_LOOP_FORWARD, { offset = go.get(s.model, "cursor") })
  else
    model.play_anim(m, anim, go.PLAYBACK_LOOP_FORWARD, { playback_rate = 0 })
    go.set(m, "cursor", go.get(s.model, "cursor"))
  end
end

local function new_model(d, s, ids)
  local id = ids[hash("/rig")]
  local m = msg.url(nil, id, "model")
  go.set(m, "tint", CLEAR)
  s.models[#s.models + 1] = m
  return id, m
end

local function hide_if_covered(d, ids)
  if not d.visible then for _, id in pairs(ids) do msg.post(id, "disable") end end
end

local function new_stand(d, kind, ids)
  local s = { kind = kind, spec = Rig.SPECS[kind], ids = ids, models = {}, pins = {}, groups = {}, mesh_on = {}, bow = Rig.bow_state(), blend = 0, warm = 0 }
  s.go, s.model = new_model(d, s, ids)
  s.shadow_go = ids[hash("/shadow")]
  s.shadow_url = msg.url(nil, s.shadow_go, "sprite")
  go.set(s.shadow_url, "tint.w", 0)
  if d.parent then go.set_parent(s.go, d.parent, false) end
  model.play_anim(s.model, "idle", go.PLAYBACK_LOOP_FORWARD, { offset = math.random() })
  s.anim = "idle"
  add_pins(s, ids, nil)
  hide_if_covered(d, ids)
  return s
end

local function add_group(d, s, costume, ids)
  local g = { ids = ids }
  if RIGS[s.kind].groups[costume].mesh then
    local id
    id, g.model = new_model(d, s, ids)
    go.set_parent(id, s.go, false)
    join(s, g.model)
  end
  s.groups[costume] = g
  add_pins(s, ids, costume)
  s.warm = 0
  hide_if_covered(d, ids)
end

local function discard(ids)
  for _, id in pairs(ids) do msg.post(id, "disable") end -- a deleted object is still drawn once
  go.delete(ids)
end

local function remove_group(s, costume)
  local g = s.groups[costume]
  s.groups[costume] = nil
  for i = #s.models, 1, -1 do if s.models[i] == g.model then table.remove(s.models, i) end end
  for i = #s.pins, 1, -1 do if s.pins[i].costume == costume then table.remove(s.pins, i) end end
  discard(g.ids)
end

local function remove_stand(s)
  if not s then return end
  s.gone = true
  for costume in pairs(s.groups) do remove_group(s, costume) end
  discard(s.ids)
end

local function paint(d)
  local s = d.stand
  if not s then return end
  for _, m in ipairs(s.models) do go.set(m, "tint", d.tint) end
  for costume, g in pairs(s.groups) do if not g.shown and g.model then go.set(g.model, "tint", CLEAR) end end
  for _, p in ipairs(s.pins) do
    go.set(p.url, "tint", (p.costume == nil or s.groups[p.costume].shown) and d.pin_tint or CLEAR)
  end
end

-- Which parts show, for the look the character stands in. Enabling a mesh appends it to the model's draw list, so
-- they go in draw order, once per change.
local function dress(d)
  local s, look = d.stand, d.worn
  local rig = RIGS[s.kind]
  local enabled = Rig.costumes(rig.parts, look.costume, look.bow, look.top, look.shoes)
  if d.hide then d.hide(enabled) end
  local nodes = {}
  for node, on in pairs(enabled) do nodes[#nodes + 1] = { node = node, on = on, order = rig.order[node] or 0 } end
  table.sort(nodes, function(a, b)
    if a.order ~= b.order then return a.order < b.order end
    return a.node < b.node
  end)
  for _, n in ipairs(nodes) do
    local costume = rig.owner[n.node]
    local g = costume and s.groups[costume]
    local m = costume and (g and g.model) or not costume and s.model or nil
    if m and s.mesh_on[n.node] ~= n.on then
      pcall(model.set_mesh_enabled, m, n.node, n.on) -- a pinned piece has no mesh
      s.mesh_on[n.node] = n.on
    end
  end
  for _, p in ipairs(s.pins) do
    p.hidden = enabled[p.name] == false
    p.shown = d.visible and not p.hidden
    msg.post(p.url, p.shown and "enable" or "disable")
  end
end

-- The caller's `hide` would answer differently now.
function M.redress(d) if d.stand then dress(d) end end

-- s, with everything `look` needs on it, becomes what is seen.
local function show_look(d, s, look)
  local old = d.stand
  d.stand, d.worn = s, look
  if d.next == s then d.next = nil end
  local keep = {}
  for _, id in ipairs(wanted(s.kind, look)) do keep[id] = true end
  local gone = {}
  for id, g in pairs(s.groups) do
    if not keep[id] then gone[#gone + 1] = id
    elseif not g.shown then
      g.shown = true
      if g.model then join(s, g.model) end
    end
  end
  for _, id in ipairs(gone) do
    for node, costume in pairs(RIGS[s.kind].owner) do if costume == id then s.mesh_on[node] = nil end end
    remove_group(s, id)
  end
  dress(d)
  paint(d)
  if old ~= s then
    remove_stand(old)
    probe("TM_RIG ready " .. s.kind)
    if d.ready then d.ready(d) end
  end
  probe(("TM_RIG outfit %s %s %s"):format(look.costume or "-", look.bow or "-", look.top or "-"))
end

local function step_towards(d, look)
  local kind = RIGS[look.kind] and look.kind or "bunny"
  if d.next and (d.next.kind ~= kind or (d.stand and d.stand.kind == kind)) then remove_stand(d.next); d.next = nil end
  local s = d.stand and d.stand.kind == kind and d.stand or d.next
  if d.loading then return end
  local path, arrived
  if not s then
    path = "/main/characters/" .. kind .. "_rig.collectionc"
    arrived = function(ids) d.next = new_stand(d, kind, ids) end
  else
    for _, id in ipairs(wanted(kind, look)) do
      if not s.groups[id] then
        path = ("/main/characters/wear/%s-%s.collectionc"):format(kind, id)
        arrived = function(ids) if s.gone then discard(ids) else add_group(d, s, id, ids) end end
        break
      end
    end
  end
  if path then
    if socket.gettime() < (d.again or 0) then return end
    d.loading = M.spawn(d.factory, path, function(ids)
      d.loading = false
      if not ids then d.again = socket.gettime() + 1
      elseif d.deleted then discard(ids)
      else arrived(ids) end
    end)
    return
  end
  local new = s ~= d.stand
  for _, g in pairs(s.groups) do new = new or not g.shown end
  if new and d.visible and (s.warm < M.WARM or s.blend > 0) then return end
  show_look(d, s, look)
  return true
end

-- look: { kind, costume, bow, top, shoes }. Asked for once; M.update brings it.
function M.wear(d, look)
  d.goal, d.since = look, socket.gettime()
  M.update(d)
end

-- Every frame, before the pose.
function M.update(d)
  local look = d.goal
  if not look or d.worn == look or d.deleted then return end
  local state = packs_state(d, look)
  if state ~= "ready" then
    if d.stand or (state ~= "failed" and socket.gettime() - d.since < M.PATIENCE) then return end
    -- Nobody is standing and this look will be a while: its plain body if that is here, or the bunny, until it comes.
    local plain = { kind = look.kind }
    if packs_state(d, plain) ~= "ready" then plain.kind = "bunny" end
    d.plain = d.plain and d.plain.kind == plain.kind and d.plain or plain
    look = d.plain
  end
  step_towards(d, look)
end

function M.show(d, on)
  d.visible = on
  local s = d.stand
  for _, stand in ipairs(M.stands(d)) do
    for _, id in pairs(stand.ids) do msg.post(id, on and "enable" or "disable") end
    for _, g in pairs(stand.groups) do for _, id in pairs(g.ids) do msg.post(id, on and "enable" or "disable") end end
  end
  if s then
    for _, p in ipairs(s.pins) do
      p.shown = on and not p.hidden
      if p.hidden then msg.post(p.url, "disable") end
    end
  end
end

-- The colour the whole character is multiplied by; pins: the pinned pieces', when that differs.
function M.set_tint(d, tint, pins)
  d.tint, d.pin_tint = tint, pins or tint
  paint(d)
end

function M.delete(d)
  d.deleted = true
  remove_stand(d.stand)
  remove_stand(d.next)
  d.stand, d.next = nil, nil
end

-- Clip `anim` on every model of the character, at `cursor` when the caller drives it, with `blend` seconds into it.
function M.play(d, dt, anim, cursor, blend)
  local offset
  for _, s in ipairs(M.stands(d)) do
    s.blend = math.max(0, s.blend - dt)
    if anim ~= s.anim then
      offset = offset or math.random() -- the idle clip twitches and blinks at fixed times: start it anywhere
      for _, m in ipairs(s.models) do
        if anim == "idle" then model.play_anim(m, "idle", go.PLAYBACK_LOOP_FORWARD, { offset = offset, blend_duration = blend })
        else model.play_anim(m, anim, go.PLAYBACK_LOOP_FORWARD, { playback_rate = 0, blend_duration = blend }) end
      end
      s.anim, s.blend = anim, blend or 0
    end
    if cursor then for _, m in ipairs(s.models) do go.set(m, "cursor", cursor) end end
  end
end

-- The body that shows and the one about to.
function M.stands(d)
  if d.stand and d.next then return { d.stand, d.next } end
  return { d.stand or d.next }
end

-- rig.ts render's lift from the feet's bones (last frame's pose), in the model's own units.
local function foot_lift(s)
  local base, scale = go.get_world_position(s.go), go.get_world_scale(s.go)
  local ys = {}
  for i, foot in ipairs(RIGS[s.kind].feet) do
    local at = go.get_world_transform(model.get_go(s.model, foot.bone)) * vmath.vector4(foot.x, foot.y, foot.z, 1)
    ys[i] = (at.y - base.y) / scale.y
  end
  return Rig.foot_lift(ys, RIGS[s.kind].feet)
end

-- rig.ts render(): the model turned, squashed and lifted, its floor shadow, and its pinned pieces on their bones.
-- r: the Rig.state. o: { x, y = the middle of the body, height, z, floor = the foot line, spin = a somersault's
-- rotation (a parent carries its own), feet = the shadow follows the feet, shade = the shadow's opacity, over = how
-- far a pinned piece stands over a mesh of its own order, clip and oval = a mirror's glass }.
-- Returns where the shown body ended up, for what the caller hangs on it; nil while none stands.
function M.pose(d, dt, r, o)
  local shown
  for _, s in ipairs(M.stands(d)) do
    local spec, m = s.spec, s.model
    local sx, sy, lift = Rig.pose(r, spec)
    local k, feet, center = Rig.place(spec, o.height)
    local off = vmath.vector3(-k * sx * center, -o.height / 2 - k * feet + k * lift, 0)
    local at_x, at_y = o.x + off.x, o.y + off.y
    if d.parent then go.set_position(off, s.go)
    else
      if o.spin then off = vmath.rotate(o.spin, off); at_x, at_y = o.x + off.x, o.y + off.y; go.set_rotation(o.spin, s.go) end
      go.set_position(vmath.vector3(at_x, at_y, o.z), s.go)
    end
    -- Defold refuses a negative scale; rig.ts's mirroring (scale.x < 0) is done in the painted shader.
    go.set_scale(vmath.vector3(k * math.abs(sx), k * sy, k), s.go)
    local ox = o.x - k * sx * center
    local mirror = vmath.vector4(sx < 0 and -1 or 1, ox, 0, 0)
    for _, part in ipairs(s.models) do go.set(part, "mirror", mirror) end
    if o.glass then
      local clip, oval = o.clip or NO_CLIP, o.oval or RECT
      for _, part in ipairs(s.models) do go.set(part, "clip", clip); go.set(part, "clip_oval", oval) end
      for _, p in ipairs(s.pins) do go.set(p.url, "clip", clip); go.set(p.url, "clip_oval", oval) end
      go.set(s.shadow_url, "clip", clip)
      go.set(s.shadow_url, "clip_oval", oval)
    end
    -- The floor shadow stays on the floor through a jump and fades out in the air.
    local sdx, sdy, sw, sh, sa = Rig.shadow(r, spec, k, o.feet and foot_lift(s) or nil)
    go.set_position(vmath.vector3(o.x + sdx, o.floor + sdy, o.z - 0.02), s.shadow_go)
    go.set(s.shadow_url, "size", vmath.vector3(sw, sh, 0))
    go.set(s.shadow_url, "tint.w", s == d.stand and sa * (o.shade or 1) or 0)
    -- Pinned pieces follow their bone in world space, mirrored about the same x as the model, turned about their
    -- knot by the bow's spring. Bone transforms are last frame's: carry each piece by what the figure has moved
    -- since, or it slips off the body in a walk (boots showed the foot behind them).
    local stood = go.get_world_position(s.go)
    local move_x, move_y = at_x - stood.x, at_y - stood.y
    local still = 1 - Rig.walk_weight(r)
    for _, p in ipairs(s.pins) do
      local chain = {}
      for i, bone in ipairs(p.chain) do chain[i] = go.get_rotation(bone) end
      local turn = p.rigid and 0 or Rig.bow(s.bow, dt, Rig.plane_angle(chain), r.speed, sx < 0 and -1 or 1, still, not p.hidden)
      local c, n = math.cos(turn), math.sin(turn)
      local dx, dy = p.at.x - p.knot.x, p.at.y - p.knot.y
      local at = go.get_world_transform(p.bone) * vmath.vector4(p.knot.x + c * dx - n * dy, p.knot.y + n * dx + c * dy, p.at.z, 1)
      local q = go.get_world_rotation(p.bone) * vmath.quat_rotation_z(turn) * p.q
      local ws = go.get_world_scale(p.bone)
      at.x, at.y = at.x + move_x, at.y + move_y
      if sx < 0 then at.x = 2 * ox - at.x; q = vmath.quat(q.x, -q.y, -q.z, q.w) end
      go.set_position(vmath.vector3(at.x, at.y, o.z + k * (Rig.depth(p.order) + (o.over or 0))), p.id)
      go.set_rotation(q, p.id)
      go.set_scale(vmath.vector3(math.abs(ws.x), math.abs(ws.y), 1), p.id)
      sprite.set_hflip(p.url, sx < 0)
    end
    s.warm = s.warm + 1
    if s == d.stand then shown = { kind = s.kind, model = m, mirrored = sx < 0, sx = sx, ox = ox, move_x = move_x, move_y = move_y, z = o.z, k = k } end
  end
  return shown
end

return M

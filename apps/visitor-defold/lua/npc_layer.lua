-- Who of the museum's NPCs a side room shows each frame, where, facing which way, on which cel, with which
-- emote (apps/web/src/features/npcs/npc-layer.ts update()): the faces that keep a post there, and in a
-- personal room its staff or the device's local wanderers. The hall has its own (lua/npc_hall.lua). The
-- Defold side (main/npcs.script) only loads sheets and draws. No Defold calls.
local Cast = require "lua.npc_cast"
local Wander = require "lua.npc_wander"
local M = {}

local PLAYER_FOCUS = 1.5
local WAVE_MS = 2500
local WAVE_COOLDOWN_MS = 25000
local SPAWN_MIN_MS, SPAWN_SPAN_MS = 40000, 50000
local DEPARTED_MS = 60000
local MIN_FLOOR_WIDTH = 2
local MEET_DISTANCE = 1
local FADE_MS = 250 -- npc-layer.ts FADE_MS
local FLAT = { lift = 0, scale = 1 }

function M.new(room, rand)
  return setmetatable({ room = room, rand = rand or math.random, posts = {}, wanderers = {}, departed = {},
    started = false, cap = 0, next_spawn = math.huge, staff_signature = "" }, { __index = M })
end

local function fade_in(v, now)
  v.appear_at = v.appear_at or now
  v.opacity = math.min(1, (now - v.appear_at) / FADE_MS)
  return v.opacity
end

-- Returns true once the face has faded out and may be removed.
local function fade_out(v, now)
  if not v.fade_out_at then v.fade_out_at, v.fade_from = now, v.opacity or 1 end
  local left = 1 - (now - v.fade_out_at) / FADE_MS
  v.opacity = math.max(0, v.fade_from * left)
  return left <= 0
end

-- The walk cel follows the distance covered, so a planted foot lands on cel 0 at the stop; standing,
-- the idle timeline runs from when it stopped (cast.ts idleCel). scale: a figure further back paints a
-- shorter stride (npc-layer.ts depthScale).
function M.cel(view, walk, now_ms, still, scale)
  if walk then
    view.idle_since = nil
    local stride = Cast.member(view.id).stride * (scale or 1)
    local loops = math.max(1, math.floor(walk.length / math.max(stride, 1e-9) + 0.5))
    local eff = walk.length / loops
    local travelled = math.min(walk.length, math.max(0, walk.done))
    return "walk", eff > 0 and math.floor(travelled / eff * Cast.FRAME.count) % Cast.FRAME.count or 0
  end
  view.idle_since = view.idle_since or now_ms
  return "idle", still and 0 or Cast.idle_cel(now_ms - view.idle_since)
end

local function departed_recently(self, id, now)
  local at = self.departed[id]
  return at ~= nil and now - at < DEPARTED_MS
end

local function pick_wanderer(self, now)
  local eligible = {}
  for _, id in ipairs(Cast.WANDERER_IDS) do
    local taken = false
    for _, w in ipairs(self.wanderers) do if w.wanderer.id == id then taken = true end end
    if not taken and not departed_recently(self, id, now) then eligible[#eligible + 1] = id end
  end
  if #eligible == 0 then return nil end
  return eligible[math.floor(self.rand() * #eligible) + 1]
end

local function spawn(self, id, x, job, staff)
  self.wanderers[#self.wanderers + 1] = { id = id, staff = staff or false,
    wanderer = Wander.create(id, x, self.rand, job or Cast.JOBS[id]) }
end

-- The personal room's staff are local wanderers: Gus and Juno keep walking and
-- working. Rebuild them only when the room sends a new set (a redraw), not every frame, so their walk
-- carries on through ordinary updates.
local function staff_signature(staff)
  local ids = {}
  for _, s in ipairs(staff or {}) do if s.wanders then ids[#ids + 1] = s.id .. "@" .. tostring(s.x) end end
  table.sort(ids)
  return table.concat(ids, ",")
end

local function sync_staff(self, staff)
  local signature = staff_signature(staff)
  if signature == self.staff_signature then return end
  self.staff_signature = signature
  -- The owner's room is the staff's room: a local face already walking there does not join them (it
  -- is the same character as one of the staff, or an extra face the room never had). A visitor's
  -- room sends no staff and keeps its local wanderers unchanged.
  self.wanderers = {}
  for _, s in ipairs(staff or {}) do
    if s.wanders then spawn(self, s.id, s.x, s.job, true) end
  end
end

local function start_wanderers(self, min_x, max_x, player_x, now)
  self.started = true
  self.cap = 1 + math.floor(self.rand() * 2)
  -- Spawning across the whole floor can put every local face off screen; gather them by the visitor.
  local base = math.min(max_x - 0.5, math.max(min_x + 0.5, player_x))
  for i = 0, self.cap - 1 do
    local id = pick_wanderer(self, now)
    if not id then break end
    local offset = (i - (self.cap - 1) / 2) * 1.3 + (self.rand() - 0.5) * 0.6
    spawn(self, id, math.min(max_x - 0.5, math.max(min_x + 0.5, base + offset)))
  end
  self.next_spawn = now + SPAWN_MIN_MS + self.rand() * SPAWN_SPAN_MS
end

local function spawn_at_door(self, info, now)
  if #self.wanderers >= self.cap then return end
  local id = pick_wanderer(self, now)
  if not id then return end
  local doors = {}
  for _, p in ipairs(info.places) do if p.kind == "door" then doors[#doors + 1] = p.x end end
  local x = #doors > 0 and doors[math.floor(self.rand() * #doors) + 1] or info.minX + 0.5 + self.rand() * (info.maxX - info.minX - 1)
  spawn(self, id, math.min(info.maxX, math.max(info.minX, x)))
end

-- f = { dt (s), now (ms, monotonic), info, player_x, player_d, staff (lua/npc_places.lua), talk = the id being
-- talked to, still (reduced motion) }.
-- Returns the NPCs to draw: { id, x, facing, sheet = "walk"|"idle", cel, emote, opacity, ... }.
function M:update(f)
  local now, info, player_x, talk = f.now, f.info, f.player_x, f.talk
  sync_staff(self, f.staff)

  local out = {}
  for _, s in ipairs(f.staff or {}) do
    if not s.wanders then
      local v = self.posts[s.id] or { id = s.id, wave_until = -math.huge, wave_ready = -math.huge }
      self.posts[s.id] = v
      local near = s.id ~= talk and math.abs(player_x - s.x) <= PLAYER_FOCUS
      if near and not v.was_near and now >= v.wave_ready then
        v.wave_until, v.wave_ready = now + WAVE_MS, now + WAVE_COOLDOWN_MS
      end
      v.was_near = near
      local waving = s.id ~= talk and now < v.wave_until
      local facing = s.facing
      if s.id == talk or (waving and player_x ~= s.x) then facing = player_x > s.x and 1 or -1 end
      local place = info.ground and info.ground.place(0) or FLAT
      local sheet, cel = M.cel(v, nil, now, f.still)
      out[#out + 1] = { id = s.id, x = s.x, facing = facing, sheet = sheet, cel = cel, emote = waving and "👋" or nil,
        scale = place.scale, lift = place.lift, front = info.ground and 0 < (f.player_d or 0) or nil,
        opacity = fade_in(v, now) }
    end
  end

  for i = #self.wanderers, 1, -1 do
    local view = self.wanderers[i]
    local w = view.wanderer
    if w.mode == "gone" then
      if fade_out(view, now) then
        table.remove(self.wanderers, i)
        self.departed[w.id] = now
      else
        view.fading = true
      end
    end
  end

  -- A visitor's room sends no staff; local faces walk there instead.
  if self.room == "personal" and self.staff_signature == "" then
    local wide = info.maxX - info.minX >= MIN_FLOOR_WIDTH
    if not self.started and wide then start_wanderers(self, info.minX, info.maxX, player_x, now) end
    if self.started and now >= self.next_spawn then
      self.next_spawn = now + SPAWN_MIN_MS + self.rand() * SPAWN_SPAN_MS
      if wide then spawn_at_door(self, info, now) end
    end
  end

  for _, view in ipairs(self.wanderers) do
    local w = view.wanderer
    if w.mode ~= "gone" then
      if w.id == talk then
        -- The face being talked to stops, drops any walk or greeting, and stays put.
        if w.mode == "walk" or w.mode == "leave" or w.mode == "greet" or w.mode == "meet" then
          w.mode, w.walk, w.stopX, w.partner = "idle", nil, nil, nil
        end
        if player_x ~= w.x then w.facing = player_x > w.x and 1 or -1 end
      else
        local others = {}
        for _, o in ipairs(self.wanderers) do
          if o ~= view and o.wanderer.mode ~= "gone" then
            others[#others + 1] = { id = o.wanderer.id, x = o.wanderer.x, stopX = o.wanderer.stopX }
          end
        end
        -- Staff stay in the owner's room and, under reduced motion, hold their spread-out spots.
        if not (view.staff and f.still) then
          Wander.step(w, f.dt, { info = info, playerX = player_x, others = others, speed = Cast.NPC_WALK_SPEED,
            rand = self.rand, stay = view.staff })
        end
      end
    end
  end

  -- step can stall when two meetable wanderers stand within reach; pair them here.
  local paired = {}
  for i = 1, #self.wanderers do
    local a_view, a = self.wanderers[i], self.wanderers[i].wanderer
    -- Staff keep working rather than stopping for a long NPC-to-NPC meeting; their talk is the
    -- visitor's, as before.
    if not a_view.staff and not paired[a.id] and a.id ~= talk and a.mode ~= "gone" and Wander.wants_to_meet(a) then
      for j = i + 1, #self.wanderers do
        local b_view, b = self.wanderers[j], self.wanderers[j].wanderer
        if not b_view.staff and not paired[b.id] and b.id ~= talk and b.mode ~= "gone" and Wander.wants_to_meet(b) and math.abs(a.x - b.x) <= MEET_DISTANCE then
          Wander.start_meeting(a, b, self.rand)
          paired[a.id], paired[b.id] = true, true
          break
        end
      end
    end
  end

  for _, view in ipairs(self.wanderers) do
    local w = view.wanderer
    local gone = w.mode == "gone"
    if not gone or view.fading then
      local frozen = w.id == talk
      local walk = not frozen and (w.mode == "walk" or w.mode == "leave") and w.walk or nil
      local facing = frozen and (player_x > w.x and 1 or -1) or w.facing
      if walk and math.abs(walk.to.x - walk.from.x) > 1e-6 then facing = walk.to.x > walk.from.x and 1 or -1 end
      local sheet, cel = M.cel(view, walk, now, gone or f.still)
      out[#out + 1] = { id = w.id, x = w.x, facing = facing, sheet = sheet, cel = cel, emote = w.emote,
        staff = view.staff or nil, mode = w.mode, opacity = gone and view.opacity or fade_in(view, now) }
    end
  end
  return out
end

return M

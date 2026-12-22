-- Who of the museum's NPCs a room shows each frame, where, facing which way, on which cel, with which
-- emote (apps/web/src/features/npcs/npc-layer.ts update()): the shared residents from the schedule
-- and the device's local wanderers. The Defold side (main/npcs.script) only loads sheets and draws.
-- No Defold calls.
local Cast = require "lua.npc_cast"
local Schedule = require "lua.npc_schedule"
local Wander = require "lua.npc_wander"
local Places = require "lua.npc_places"
local M = {}

local MAX_DRAWN = 5
-- The hall keeps a small, stable cast: the four nearest its entrance.
local HALL_MAX_DRAWN = 4
local HALL_ENTRANCE_X = 0
local PLAYER_FOCUS = 1.5
local WAVE_MS = 2500
local WAVE_COOLDOWN_MS = 25000
local SPAWN_MIN_MS, SPAWN_SPAN_MS = 40000, 50000
local DEPARTED_MS = 60000
local MIN_FLOOR_WIDTH = 2
local MEET_DISTANCE = 1
local FADE_MS = 250 -- npc-layer.ts FADE_MS: side rooms fade a face in and out; the hall does not.

function M.new(room, rand)
  return setmetatable({ room = room, rand = rand or math.random, residents = {}, wanderers = {}, departed = {},
    started = false, cap = 0, next_spawn = math.huge, staff_signature = "" }, { __index = M })
end

local function view_of(views, id)
  local v = views[id]
  if not v then v = { id = id, wave_until = -math.huge, wave_ready = -math.huge, opacity = 0 }; views[id] = v end
  return v
end

-- A side room's faces appear and disappear over FADE_MS; the hall keeps them fully present.
local function fade_in(v, now, instant)
  if instant then
    v.appear_at, v.fade_out_at, v.opacity = nil, nil, 1
    return 1
  end
  if v.fade_out_at then
    -- Reappeared mid-fade: carry on from the opacity already on screen (npc-layer.ts).
    v.appear_at, v.fade_out_at = now - (v.opacity or 0) * FADE_MS, nil
  elseif not v.appear_at then
    v.appear_at = now
  end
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

local function pick_wanderer(self, now, guides)
  local eligible = {}
  for _, id in ipairs(Cast.WANDERER_IDS) do
    local taken = false
    for _, w in ipairs(self.wanderers) do if w.wanderer.id == id then taken = true end end
    if not guides[id] and not taken and not departed_recently(self, id, now) then eligible[#eligible + 1] = id end
  end
  if #eligible == 0 then return nil end
  return eligible[math.floor(self.rand() * #eligible) + 1]
end

local function spawn(self, id, x, job, staff)
  self.wanderers[#self.wanderers + 1] = { id = id, staff = staff or false,
    wanderer = Wander.create(id, x, self.rand, job or Cast.JOBS[id]),
    wave_until = -math.huge, wave_ready = -math.huge }
end

-- The personal room's staff are local wanderers, like the hall's: Gus and Juno keep walking and
-- working, while Percy stays the fixed mailbox face. Rebuild them only when the room sends a new set
-- (a redraw), not every frame, so their walk carries on through ordinary updates. A local face that
-- already has a staff id is dropped rather than drawn twice.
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
  for i = #self.wanderers, 1, -1 do
    if self.wanderers[i].staff then table.remove(self.wanderers, i) end
  end
  -- The owner's room is the staff's room: a hall face already walking there does not join them (it
  -- is the same character as one of the staff, or an extra face the room never had). A visitor's
  -- room sends no staff and keeps its local wanderers unchanged.
  local owner = false
  for _, s in ipairs(staff or {}) do if s.wanders then owner = true end end
  for i = #self.wanderers, 1, -1 do
    if owner then table.remove(self.wanderers, i) end
  end
  for _, s in ipairs(staff or {}) do
    if s.wanders then spawn(self, s.id, s.x, s.job, true) end
  end
end

local function start_wanderers(self, min_x, max_x, player_x, now, taken)
  self.started = true
  -- The hall already has its residents; one local face keeps the cast small and stable.
  self.cap = self.room == "hall" and 1 or 1 + math.floor(self.rand() * 2)
  if self.room == "atelier" then self.cap, self.next_spawn = 0, math.huge return end
  -- Spawning across the whole floor can put every local face off screen; gather them by the visitor.
  local base = math.min(max_x - 0.5, math.max(min_x + 0.5, player_x))
  if self.room == "pond" then
    self.cap = 1
    if not taken.moss and not departed_recently(self, "moss", now) then spawn(self, "moss", base) end
    self.next_spawn = math.huge
    return
  end
  for i = 0, self.cap - 1 do
    local id = pick_wanderer(self, now, taken)
    if not id then break end
    local offset = (i - (self.cap - 1) / 2) * 1.3 + (self.rand() - 0.5) * 0.6
    spawn(self, id, math.min(max_x - 0.5, math.max(min_x + 0.5, base + offset)))
  end
  self.next_spawn = now + SPAWN_MIN_MS + self.rand() * SPAWN_SPAN_MS
end

local function spawn_at_door(self, info, now, taken)
  if self.room == "pond" or #self.wanderers >= self.cap then return end
  local id = pick_wanderer(self, now, taken)
  if not id then return end
  local doors = {}
  for _, p in ipairs(info.places) do if p.kind == "door" then doors[#doors + 1] = p.x end end
  local x = #doors > 0 and doors[math.floor(self.rand() * #doors) + 1] or info.minX + 0.5 + self.rand() * (info.maxX - info.minX - 1)
  spawn(self, id, math.min(info.maxX, math.max(info.minX, x)))
end

-- f = { dt (s), now (ms, monotonic), clock (ms, wall clock: the shared schedule), info, player_x,
-- guides = { [id] = true } (characters keeping a door), still (reduced motion) }.
-- Returns the NPCs to draw: { id, x, facing, sheet = "walk"|"idle", cel, emote }.
function M:update(f)
  local now, info, player_x, guides = f.now, f.info, f.player_x, f.guides or {}
  local talk = f.talk
  local hall = self.room == "hall"
  -- The owner's room sends its staff: Gus and Juno join the local wanderers, while Percy (when a
  -- letter waits) stays the fixed mailbox face. A visitor's room sends none and is unchanged.
  sync_staff(self, self.room == "personal" and f.staff or nil)
  local shown = {}
  local posted = {}
  for _, s in ipairs(f.staff or {}) do posted[s.id] = true end
  for _, s in ipairs(Schedule.residents_at(f.clock, { room = self.room, info = info })) do
    -- The pond has one face, Wade; every other scheduled resident is a hall/atelier one.
    if s.room == self.room and s.x and not guides[s.id] and not Places.KEEPER_IDS[s.id] and self.room ~= "atelier" and not (self.room == "pond" and posted[s.id]) and (self.room ~= "pond" or s.id == "moss") then shown[#shown + 1] = s end
  end
  -- Fixed faces stay at their posts. Wandering staff join the room's other local faces.
  for _, s in ipairs(f.staff or {}) do
    if not s.wanders and not guides[s.id] then
      shown[#shown + 1] = { id = s.id, room = self.room, x = s.x, facing = s.facing or 1, staff = true,
        floor_y = s.floor_y, counter_top = s.counter_top }
    end
  end
  -- A local wanderer never doubles a fixed staff face; the room already has that character.
  local taken = guides
  if #(f.staff or {}) > 0 then
    taken = {}
    for id in pairs(guides) do taken[id] = true end
    for _, s in ipairs(f.staff) do taken[s.id] = true end
  end
  if hall then
    -- The hall keeps the faces it has shown: when the shared schedule walks a resident away, they stay
    -- at their last spot and keep idling rather than vanishing.
    local present = {}
    for _, s in ipairs(shown) do present[s.id] = true end
    for id, v in pairs(self.residents) do
      if not present[id] and v.last_x and not guides[id] then
        shown[#shown + 1] = { id = id, room = "hall", x = v.last_x, facing = v.last_facing }
      end
    end
    table.sort(shown, function(a, b)
      if (a.staff or false) ~= (b.staff or false) then return a.staff == true end
      local da, db = math.abs(a.x - HALL_ENTRANCE_X), math.abs(b.x - HALL_ENTRANCE_X)
      if da ~= db then return da < db end
      return a.id < b.id
    end)
  end

  local out, neighbours = {}, {}
  local FLAT = { lift = 0, scale = 1 }
  if not hall then
    -- A resident the schedule has moved elsewhere fades out rather than vanishing (npc-layer.ts).
    local present, leaving = {}, {}
    for _, s in ipairs(shown) do present[s.id] = true end
    for id, v in pairs(self.residents) do
      if not present[id] and not guides[id] and v.last_x then
        if fade_out(v, now) then leaving[#leaving + 1] = id
        else shown[#shown + 1] = { id = id, room = self.room, x = v.last_x, facing = v.last_facing, fade = true } end
      end
    end
    for _, id in ipairs(leaving) do self.residents[id] = nil end
  end

  local limit = hall and HALL_MAX_DRAWN or MAX_DRAWN
  -- A fixed keeper is always drawn: it does not take one of the hall's few resident places.
  if hall then
    for _, s in ipairs(shown) do if s.staff then limit = limit + 1 end end
  end
  local resident_limit = math.min(#shown, limit)
  for i = 1, resident_limit do
    local s = shown[i]
    local v = view_of(self.residents, s.id)
    if s.id == talk then
      -- Talking holds a resident where the visitor found them, turned to the visitor.
      if v.last_x then s.x = v.last_x end
      s.walk, s.emote, s.meetingWith = nil, nil, nil
      s.facing = player_x > s.x and 1 or -1
    end
    local near = s.id ~= talk and math.abs(player_x - s.x) <= PLAYER_FOCUS
    if near and not v.was_near and not s.walk and not s.meetingWith and now >= v.wave_ready then
      v.wave_until, v.wave_ready = now + WAVE_MS, now + WAVE_COOLDOWN_MS
    end
    v.was_near = near
    local facing = s.facing
    if s.walk and math.abs(s.walk.to.x - s.walk.from.x) > 1e-6 then facing = s.walk.to.x > s.walk.from.x and 1 or -1 end
    local waving = s.id ~= talk and now < v.wave_until
    if s.id == talk then facing = player_x > s.x and 1 or -1
    elseif waving and player_x ~= s.x then facing = player_x > s.x and 1 or -1 end
    v.last_x, v.last_facing = s.x, facing
    local d = info.ground and (s.d or 0) or 0
    local place = info.ground and info.ground.place(d) or FLAT
    local scale = place.scale or 1
    local sheet, cel = M.cel(v, (not s.fade) and s.walk or nil, now, s.fade and true or f.still, scale)
    out[#out + 1] = { id = s.id, x = s.x, facing = facing, sheet = sheet, cel = cel, emote = s.emote or (waving and "👋" or nil),
      d = d, scale = scale, lift = place.lift or 0, floor_y = s.floor_y, counter_top = s.counter_top, front = info.ground and d < (f.player_d or 0) or nil,
      opacity = s.fade and v.opacity or fade_in(v, now, hall) }
    neighbours[#neighbours + 1] = { id = s.id, x = s.x, canMeet = false, stopX = s.walk and s.walk.to.x or s.x }
  end

  for i = #self.wanderers, 1, -1 do
    local view = self.wanderers[i]
    local w = view.wanderer
    -- A live door can assign a guide after this room already spawned its local wanderer.
    if guides[w.id] then
      table.remove(self.wanderers, i)
    elseif w.mode == "gone" then
      -- The hall never fades a face away; side rooms fade a wanderer out before removing it.
      if hall or fade_out(view, now) then
        table.remove(self.wanderers, i)
        self.departed[w.id] = now
      else
        view.fading = true
      end
    end
  end

  local owner = false
  for _, s in ipairs(f.staff or {}) do if s.wanders then owner = true end end
  local width = info.maxX - info.minX
  if not self.started and not owner and width >= MIN_FLOOR_WIDTH then start_wanderers(self, info.minX, info.maxX, player_x, now, taken) end
  if self.started and not owner and now >= self.next_spawn then
    self.next_spawn = now + SPAWN_MIN_MS + self.rand() * SPAWN_SPAN_MS
    if width >= MIN_FLOOR_WIDTH then spawn_at_door(self, info, now, taken) end
  end

  for _, view in ipairs(self.wanderers) do
    local w = view.wanderer
    if w.mode ~= "gone" then
      if w.id == talk then
        -- The face being talked to stops, drops any walk or greeting, and stays put.
        if w.mode == "walk" or w.mode == "leave" or w.mode == "greet" or w.mode == "meet" then
          w.mode, w.walk, w.walkRoute, w.walkTime, w.stopX, w.partner = "idle", nil, {}, 0, nil, nil
        end
        if player_x ~= w.x then w.facing = player_x > w.x and 1 or -1 end
      else
        local others = {}
        for _, o in ipairs(self.wanderers) do
          if o ~= view and o.wanderer.mode ~= "gone" then
            others[#others + 1] = { id = o.wanderer.id, x = o.wanderer.x, canMeet = Wander.wants_to_meet(o.wanderer), stopX = o.wanderer.stopX }
          end
        end
        for _, n in ipairs(neighbours) do others[#others + 1] = n end
        -- Staff stay in the owner's room and, under reduced motion, hold their spread-out spots.
        local stay = view.staff or hall or self.room == "pond"
        if not (view.staff and f.still) then
          Wander.step(w, f.dt, { info = info, playerX = player_x, others = others, speed = Cast.NPC_WALK_SPEED,
            rand = self.rand, stay = stay })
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

  local wanderer_limit = math.max(0, limit - resident_limit)
  for i, view in ipairs(self.wanderers) do
    local w = view.wanderer
    local gone = w.mode == "gone"
    -- Staff always draw: the owner's room must not lose a face to the local-wanderer cap.
    if (not gone and (i <= wanderer_limit or view.staff)) or (gone and view.fading) then
      local frozen = w.id == talk
      local walk = not frozen and (w.mode == "walk" or w.mode == "leave") and w.walk or nil
      local facing = frozen and (player_x > w.x and 1 or -1) or w.facing
      if walk and math.abs(walk.to.x - walk.from.x) > 1e-6 then facing = walk.to.x > walk.from.x and 1 or -1 end
      local d = info.ground and (w.d or 0) or 0
      local place = info.ground and info.ground.place(d) or FLAT
      local scale = place.scale or 1
      local sheet, cel = M.cel(view, walk, now, gone and true or f.still, scale)
      if not gone then view.last_x, view.last_facing = w.x, facing end
      out[#out + 1] = { id = w.id, x = w.x, facing = facing, sheet = sheet, cel = cel, emote = frozen and nil or w.emote,
        d = d, scale = scale, lift = place.lift or 0, front = info.ground and d < (f.player_d or 0) or nil,
        staff = view.staff or nil, mode = w.mode, opacity = gone and view.opacity or fade_in(view, now, hall) }
    end
  end
  return out
end

return M

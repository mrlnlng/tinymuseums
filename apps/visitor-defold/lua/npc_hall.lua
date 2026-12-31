-- The hall's residents on its floor plan (lua/hall_plan.lua): who is there, where they stand or stroll, facing which
-- way, on which cel, with which emote. The shifts and the shared strolls come from the wall clock, so every device
-- sees the same faces in the same spots. An update reuses its tables, and a route is found once a visit.
-- No Defold calls.
local Plan = require "lua.hall_plan"
local Floor = require "lua.hall_floor"
local Level = require "lua.hall_level"
local Cast = require "lua.npc_cast"
local Layer = require "lua.npc_layer"
local Schedule = require "lua.npc_schedule"
local M = {}

local U = Plan.U
local HIGH = 82 * U -- half a visitor, as everywhere else in the museum (lua/npc_cast.lua)
local FIGURE = 192 * Cast.WORLD_PER_PX -- the painted figure's height at scale 1
local SPEED, REST = 66 * U, 2.5        -- a second; seconds at each end of a stroll
local START_GAP = 146 * U              -- how far beside the visitor the local face starts
local WAVE_NEAR, GREET_NEAR, WAVE_SECONDS, COOLDOWN = 164 * U, 131 * U, 2.5, 25
M.TALK_NEAR = 300 * U -- a tap from further off is a tap on the floor
local BEHIND = 0.05
local MAX_DT = 0.25                    -- a tab back from the background moves on by one step
-- Besides the four at their posts: the two on shift, one local face, and room for one who stayed on.
M.MOST = 4
local SHIFTS, LOCALS = { "opal", "tuck", "sorrel", "kip" }, { "pip", "bram", "button" }

-- Behind their desks. `top`: where the counter hides them, as a share of the desk's height; only what is above shows and
-- takes taps.
local DESKS = {
  { id = "bun", stand = "npc-ochre", desk = "gift-shop", top = 0.45 },
  { id = "sprig", stand = "npc-sothebys", desk = "sothebys-desk", top = 1 - 50 / 284 },
}

function M.new(rand)
  return setmetatable({ rand = rand or math.random, posts = {}, guides = {}, taken = {}, people = {}, out = {} }, { __index = M })
end

local function face(id, x, y, facing, h)
  return { id = id, x = x, y = y, facing = facing, scale = (h or HIGH) / FIGURE, wave_until = -1, wave_ready = -1, step = { length = 0, done = 0 } }
end

local function stroll_of(walk)
  local a, b = walk[1], walk[2]
  local length = math.sqrt((b.x - a.x) ^ 2 + (b.y - a.y) ^ 2)
  return { a = a, b = b, length = length, seconds = length / SPEED }
end

-- A bigger plan moves nothing, so whoever is already here carries on.
function M:set_plan(plan)
  self.plan, self.strolls, self.posts = plan, {}, {}
  for id, p in pairs(plan.people) do if p.walk then self.strolls[id] = stroll_of(p.walk) end end
  local percy = plan.people.percy
  self.posts[1] = face("percy", percy.x, percy.y, percy.left and -1 or 1)
  local stands = {}
  for _, s in ipairs(plan.stands) do stands[s.id] = s end
  for _, k in ipairs(DESKS) do
    local s, desk = stands[k.stand], stands[k.desk]
    local e = face(k.id, s.x, desk.y, -1, s.h)
    local top = desk.h * k.top
    e.behind_desk = true
    e.lift, e.hide_shadow = s.y - desk.y, true
    _, e.counter_top = Plan.world(0, desk.y, top)
    if s.crop then
      -- The plan crops Ochre at the counter's top: the counter hides that part of him.
      e.lift = top - (1 - s.crop) * s.h
    end
    self.posts[#self.posts + 1] = e
  end
end

-- A door's guide keeps their door, and is nobody else in the hall (lua/hall_scene.lua `spot`).
function M:set_guides(spots)
  self.guides, self.taken = {}, {}
  for _, s in ipairs(spots) do
    local e = face(s.npc, s.fx, s.fy, s.facing)
    e.guide = true
    self.guides[#self.guides + 1], self.taken[s.npc] = e, true
  end
end

local function turn(e, dx)
  if math.abs(dx) > 1e-6 then e.facing = dx > 0 and 1 or -1 end
end

-- Puts e where the stroll has it after t seconds: there, a rest, back, a rest. Returns e.step while walking.
local function stroll(e, w, t)
  t = t % (2 * (w.seconds + REST))
  local a, b = w.a, w.b
  if t >= w.seconds + REST then t, a, b = t - w.seconds - REST, w.b, w.a end
  turn(e, b.x - a.x)
  if t >= w.seconds then
    e.x, e.y = b.x, b.y
    return nil
  end
  local k = t / w.seconds
  e.x, e.y = a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k
  e.step.length, e.step.done = w.length, w.length * k
  return e.step
end

-- One of three a visit, starting beside the visitor and walking from there to their own stroll.
local function local_face(self, px, py)
  local free = {}
  for _, id in ipairs(LOCALS) do if not self.taken[id] then free[#free + 1] = id end end
  if #free == 0 then return nil end
  local id = free[math.floor(self.rand() * #free) + 1]
  local plan, first = self.plan, self.strolls[id].a
  local x, y = Floor.nearest(plan, px, py)
  local rx, ry, right = Floor.advance(plan, x, y, 1, 0, START_GAP)
  local lx, ly, left = Floor.advance(plan, x, y, -1, 0, START_GAP)
  local side = 1
  if left > right then rx, ry, side = lx, ly, -1 end
  local route = Floor.path(plan, rx, ry, first.x, first.y)
  if #route == 0 then rx, ry = first.x, first.y end
  local e = face(id, rx, ry, -side)
  e.route, e.leg, e.t = route, 1, 0
  e.from_x, e.from_y, e.gone = rx, ry, 0
  return e
end

local function portal(plan, id)
  for _, p in ipairs(plan.portals) do if p.id == id then return p end end
end

-- The local face's next step: its route, through doorways too, then its stroll by its own clock.
local function wander(plan, e, w, dt)
  local to = e.route[e.leg]
  if not to then
    e.t = e.t + dt
    return stroll(e, w, e.t)
  end
  local dx, dy = to.x - e.from_x, to.y - e.from_y
  local length = math.sqrt(dx * dx + dy * dy)
  e.gone = e.gone + SPEED * dt
  turn(e, dx)
  if e.gone >= length then
    e.x, e.y = to.x, to.y
    if to.portal then
      local at = portal(plan, portal(plan, to.portal).to).arrive
      -- Where the floor or the step runs on this is the same spot on screen (lua/hall_join.lua).
      e.x, e.y, e.facing = at.x, at.y, at.facing or e.facing
    end
    e.from_x, e.from_y = e.x, e.y
    e.leg, e.gone = e.leg + 1, 0
  else
    e.x, e.y = e.from_x + dx * e.gone / length, e.from_y + dy * e.gone / length
  end
  e.step.length, e.step.done = length, math.min(e.gone, length)
  return e.step
end

local function pose(e, walk, now, still) e.sheet, e.cel = Layer.cel(e, walk, now, still, e.scale) end

local function stand(e, plan, px, py, now, still)
  turn(e, -(Level.apart(plan, px, py, e.x, e.y) or 0))
  e.emote = nil
  pose(e, nil, now, still)
end

local function shift_step(self, clock)
  -- Shifts change on whole seconds: reading them is the one thing here that makes tables.
  local second = math.floor(clock / 1000)
  if second == self.second then return end
  self.second = second
  for _, r in ipairs(Schedule.residents_at(clock)) do
    local e = self.people[r.id]
    if e then e.on = r.room == "hall"
    elseif r.room == "hall" and self.strolls[r.id] then
      self.people[r.id] = face(r.id, 0, 0, 1)
      self.people[r.id].on = true
    end
  end
end

-- dt in seconds; now (any steady clock) and clock (the wall's, shared) in ms; px, py the visitor's feet; talk the id
-- being talked to. Returns the faces to draw, the same tables every time: { id, x, y (lua/hall_plan.lua), z, facing,
-- sheet, cel, emote, scale, lift, hide_shadow, counter_top (world y), guide, talks (near enough to talk to) }.
function M:update(dt, now, clock, px, py, talk, still)
  local out, n = self.out, 0
  local seconds = now / 1000
  for _, e in ipairs(self.posts) do
    if not self.taken[e.id] then
      n = n + 1
      out[n] = e
      local waves = e.id ~= talk and Level.within(self.plan, px, py, e.x, e.y, WAVE_NEAR)
      if waves and not e.was_near and seconds >= e.wave_ready then
        e.wave_until, e.wave_ready = seconds + WAVE_SECONDS, seconds + COOLDOWN
      end
      e.was_near = waves
      e.home = e.home or e.facing
      local waving = seconds < e.wave_until
      if e.id == talk or waving then stand(e, self.plan, px, py, now, still)
      else
        e.facing = e.home
        pose(e, nil, now, still)
      end
      e.emote = waving and e.id ~= talk and "👋" or nil
    end
  end
  for _, e in ipairs(self.guides) do
    n = n + 1
    out[n] = e
    stand(e, self.plan, px, py, now, still)
  end

  shift_step(self, clock)
  local most = n + M.MOST
  for _, id in ipairs(SHIFTS) do
    local e = self.people[id]
    if e and not self.taken[id] then
      n = n + 1
      out[n] = e
      if id == talk and e.sheet then stand(e, self.plan, px, py, now, still)
      else
        local walk = nil
        -- One whose shift ends stays where they are.
        if e.on then walk = stroll(e, self.strolls[id], clock / 1000) end
        local close = Level.within(self.plan, px, py, e.x, e.y, WAVE_NEAR)
        if close and not walk and not e.was_near and seconds >= e.wave_ready then
          e.wave_until, e.wave_ready = seconds + WAVE_SECONDS, seconds + COOLDOWN
        end
        e.was_near = close and (e.was_near or not walk)
        if not walk and seconds < e.wave_until then
          stand(e, self.plan, px, py, now, still)
          e.emote = "👋"
        else
          e.emote = not walk and e.on and Cast.JOBS[id].emote or nil
          pose(e, walk, now, still)
        end
      end
    end
  end

  local e = self.guest
  if e and self.taken[e.id] then e = nil end
  if not e then
    e = local_face(self, px, py)
    self.guest = e
  end
  if e and n < most then
    n = n + 1
    out[n] = e
    local close = Level.within(self.plan, px, py, e.x, e.y, GREET_NEAR)
    if close and not e.was_near and e.id ~= talk and seconds >= e.wave_ready then
      e.wave_until, e.wave_ready = seconds + WAVE_SECONDS, seconds + COOLDOWN
    end
    e.was_near = close
    if e.id == talk then stand(e, self.plan, px, py, now, still)
    elseif seconds < e.wave_until then
      stand(e, self.plan, px, py, now, still)
      e.emote = "👋"
    else
      local walk = wander(self.plan, e, self.strolls[e.id], math.min(dt, MAX_DT))
      e.emote = not walk and Cast.JOBS[e.id].emote or nil
      pose(e, walk, now, still)
    end
  end
  for i = #out, n + 1, -1 do out[i] = nil end
  for i, e in ipairs(out) do
    -- Behind the visitor, and each at a depth of their own.
    e.z = (e.behind_desk and Plan.Z.prop or Plan.z()) - BEHIND - 0.001 * i
    e.talks = Level.within(self.plan, px, py, e.x, e.y, M.TALK_NEAR)
  end
  return out
end

return M

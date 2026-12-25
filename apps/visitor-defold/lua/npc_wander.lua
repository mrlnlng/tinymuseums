-- A local wanderer's step-by-step behaviour (apps/web/src/features/npcs/wander.ts): idle, walk to a
-- place of its job's kinds and work there, greet the player, meet another NPC, leave by a door.
-- Ported line for line; nil stands for the TS null. No Defold calls.
local Cast = require "lua.npc_cast"
local M = {}

local has = Cast.has
local DEPTH_SPAN = 2.6
local IDLE_MIN, IDLE_MAX = 3, 8
local WAIT_MIN, WAIT_MAX = 2, 4
local GREET_SECONDS = 2.5
local GREET_RADIUS = 1.2
local GREET_COOLDOWN = 25
local MEET_SECONDS_MIN, MEET_SECONDS_MAX = 6, 8
local MEET_EMOTE_SECONDS = 2
local MEET_COOLDOWN = 30
local WORK_EMOTE_SECONDS = 2.5
local WORK_EXIT_EMOTE_SECONDS = 2
local WORK_EXIT_WINDOW = 2
local WORK_LONG_DWELL = 6
local STROLL_MIN, STROLL_MAX = 1, 2
local NEIGHBOUR_CLEARANCE = 0.6
local PLAYER_CLEARANCE = 0.8
local EDGE_MARGIN = 0.3
local MAX_DT = 0.25

local function between(rand, lo, hi) return lo + (hi - lo) * rand() end
local function clamp(v, lo, hi) return math.min(hi, math.max(lo, v)) end
local function idle_seconds(rand) return between(rand, IDLE_MIN, IDLE_MAX) end
local function face_toward(from, to, fallback)
  if to == from then return fallback end
  return to > from and 1 or -1
end
local function floor_distance(a, b)
  local dx, dd = b.x - a.x, (b.d - a.d) * DEPTH_SPAN
  return math.sqrt(dx * dx + dd * dd)
end
local function route_length(route)
  local length = 0
  for i = 2, #route do length = length + floor_distance(route[i - 1], route[i]) end
  return length
end
local function along(route, length, distance)
  if #route == 0 then return { x = 0, d = 0 } end
  local left = clamp(distance, 0, length)
  for i = 2, #route do
    local a, b = route[i - 1], route[i]
    local gap = floor_distance(a, b)
    if left <= gap or i == #route then
      local t = gap > 1e-9 and left / gap or 1
      return { x = a.x + (b.x - a.x) * t, d = a.d + (b.d - a.d) * t }
    end
    left = left - gap
  end
  return route[#route]
end

-- Where an NPC stands for a place, kept off the floor edges.
function M.stand_x(place, job, info)
  local max_x = (job.staff and info.staffMaxX) or info.maxX
  local lo, hi = info.minX + EDGE_MARGIN, max_x - EDGE_MARGIN
  if lo <= hi then return clamp(place.x + job.stand, lo, hi) end
  -- Room narrower than two margins: stay inside the floor rather than outside it.
  return clamp(place.x + job.stand, info.minX, info.maxX)
end

-- Where a wanderer stands for a place: the job's x offset, at the place's own depth.
function M.stand_spot(place, job, info)
  local wanted = { x = M.stand_x(place, job, info), d = place.d or 0 }
  if not info.ground then return wanted end
  -- A stand offset can reach past a path edge; the route ends on the nearest walkable spot.
  local route = info.ground.route({ x = place.x, d = place.d or 0 }, wanted)
  return route[#route] or wanted
end

local function same_place(a, b) return a == b or (a.kind == b.kind and a.x == b.x and a.name == b.name) end

local function doors_in(info)
  local out = {}
  for _, p in ipairs(info.places) do if p.kind == "door" then out[#out + 1] = p end end
  return out
end

local function blocked_at(x, w, ctx)
  -- shortcut: reserves resting spots only, not paths; upgrade if walkers need right-of-way.
  if ctx.playerX and math.abs(ctx.playerX - x) < PLAYER_CLEARANCE then return true end
  local gap = w.job.gap or NEIGHBOUR_CLEARANCE
  for _, o in ipairs(ctx.others or {}) do
    if o.id ~= w.id then
      if math.abs(o.x - x) < gap then return true end
      if o.stopX and math.abs(o.stopX - x) < gap then return true end
    end
  end
  -- A room can name spots that belong to something else (the personal room's door and broom); only
  -- the owner's staff jobs reserve them, so a visitor's room keeps its old wanderers.
  if w.job.keep_out then
    for _, b in ipairs(ctx.info.keepOut or {}) do
      if math.abs(b.x - x) < b.r then return true end
    end
  end
  return false
end

-- A stretch of floor (info.pass_by) that is walked across but never stood on.
function M.pass_by(info, x)
  local span = info.pass_by
  return span ~= nil and x > span[1] and x < span[2]
end

local function stand_still(w)
  w.targetX, w.targetD = w.x, w.d
  w.walk, w.walkRoute, w.walkTime = nil, {}, 0
end

local function wait(w, ctx)
  w.mode = "idle"
  w.timer = between(ctx.rand, WAIT_MIN, WAIT_MAX)
  stand_still(w)
  w.stopX, w.emote, w.emoteTimer = nil, nil, 0
end

local function stroll_target(w, ctx)
  local max_x = (w.job.staff and ctx.info.staffMaxX) or ctx.info.maxX
  local lo, hi = ctx.info.minX + EDGE_MARGIN, max_x - EDGE_MARGIN
  if lo > hi then return nil end
  local dirs = ctx.rand() < 0.5 and { 1, -1 } or { -1, 1 }
  for _, dir in ipairs(dirs) do
    local x = clamp(w.x + dir * between(ctx.rand, STROLL_MIN, STROLL_MAX), lo, hi)
    -- Against a wall the clamped target can collapse onto the current spot; try the other way.
    if math.abs(x - w.x) >= 0.05 and not blocked_at(x, w, ctx) and not M.pass_by(ctx.info, x) then return { x = x, d = w.d } end
  end
  return nil
end

local function start_walk(w, to, mode, stop, ctx)
  local from = { x = w.x, d = w.d }
  local route = ctx.info.ground and ctx.info.ground.route(from, to) or { from, to }
  w.mode = mode
  w.targetX, w.targetD = to.x, to.d
  w.stop, w.stopX = stop, to.x
  w.walk = { from = from, to = to, length = route_length(route), done = 0 }
  w.walkRoute, w.walkTime = route, 0
  w.facing = face_toward(w.x, to.x, w.facing)
  w.emote, w.emoteTimer = nil, 0
end

local function begin_work(w, stop, ctx)
  local timer = between(ctx.rand, w.job.dwell[1], w.job.dwell[2])
  local at = M.stand_spot(stop, w.job, ctx.info)
  w.mode, w.stop, w.stopX = "work", stop, at.x
  w.x, w.d = at.x, at.d
  stand_still(w)
  w.timer, w.dwellSeconds, w.workExitEmote = timer, timer, false
  w.resumeMode, w.resumeWork = nil, nil
  w.emote, w.emoteTimer = w.job.emote, WORK_EMOTE_SECONDS
end

local function matching_places(w, ctx)
  local out = {}
  for _, p in ipairs(ctx.info.places) do if has(w.job.visits, p.kind) then out[#out + 1] = p end end
  return out
end

local function choose_stop(w, ctx)
  local matching = matching_places(w, ctx)
  if #matching == 0 then return nil end
  local sorted = Cast.sorted_by_x(matching)
  local free = {}
  for _, p in ipairs(sorted) do
    local x = M.stand_x(p, w.job, ctx.info)
    if not blocked_at(x, w, ctx) then free[#free + 1] = p end
  end
  if #free == 0 then return nil end

  if w.job.order == "errand" then
    local choices = free
    if w.stop then
      local different = {}
      for _, p in ipairs(free) do if not same_place(p, w.stop) then different[#different + 1] = p end end
      if #different > 0 then choices = different
      elseif w.job.stroll then return nil end -- staff move on rather than work one spot forever
    end
    return choices[math.min(#choices - 1, math.floor(ctx.rand() * #choices)) + 1]
  end

  local current = nil
  if w.stop then for _, p in ipairs(sorted) do if same_place(p, w.stop) then current = p; break end end end
  if not current then
    if w.tourDir == 1 then
      for _, p in ipairs(free) do if p.x >= w.x then return p end end
      return free[#free]
    end
    for i = #free, 1, -1 do if free[i].x <= w.x then return free[i] end end
    return free[1]
  end

  local function next_after()
    for _, p in ipairs(free) do if p.x > current.x then return p end end
  end
  local function previous_before()
    for i = #free, 1, -1 do if free[i].x < current.x then return free[i] end end
  end
  if w.tourDir == 1 then
    local n = next_after()
    if n then return n end
    w.tourDir = -1
    local p = previous_before()
    if p then return p end
  else
    local p = previous_before()
    if p then return p end
    w.tourDir = 1
    local n = next_after()
    if n then return n end
  end
  -- Only this place is free: keep working it instead of waiting forever.
  for _, p in ipairs(free) do if same_place(p, current) then return p end end
  return nil
end

local function start_leave(w, ctx)
  local doors = doors_in(ctx.info)
  if #doors == 0 then return end
  local door = doors[math.min(#doors - 1, math.floor(ctx.rand() * #doors)) + 1]
  start_walk(w, { x = door.x, d = 0 }, "leave", nil, ctx)
end

local function begin_next(w, ctx)
  w.emote, w.emoteTimer = nil, 0
  stand_still(w)

  if #matching_places(w, ctx) == 0 then
    -- This is not one of its rooms: head out, or stroll if it has no door.
    w.stop, w.stopX = nil, nil
    if not ctx.stay and #doors_in(ctx.info) > 0 then return start_leave(w, ctx) end
    local stroll = stroll_target(w, ctx)
    if stroll then start_walk(w, stroll, "walk", nil, ctx) else wait(w, ctx) end
    return
  end

  -- Staff sometimes choose open floor instead of a seat/desk/board, then idle there before moving on.
  if w.job.stroll and ctx.rand() < w.job.stroll then
    local stroll = stroll_target(w, ctx)
    if stroll then
      w.stop, w.stopX = nil, nil
      return start_walk(w, stroll, "walk", nil, ctx)
    end
  end

  local nxt = choose_stop(w, ctx)
  -- Every place of its kinds is taken or too close to the player. A staff face takes an open-floor
  -- stroll instead of idling forever behind its neighbours; a resident still waits a moment.
  if not nxt then
    local stroll = w.job.stroll and stroll_target(w, ctx)
    if stroll then
      w.stop, w.stopX = nil, nil
      return start_walk(w, stroll, "walk", nil, ctx)
    end
    return wait(w, ctx)
  end

  if not ctx.stay and #doors_in(ctx.info) > 0 and ctx.rand() < w.job.roam then
    w.stop, w.stopX = nil, nil
    return start_leave(w, ctx)
  end

  local target = M.stand_spot(nxt, w.job, ctx.info)
  if math.abs(w.x - target.x) < 1e-9 and math.abs(w.d - target.d) < 1e-9 then return begin_work(w, nxt, ctx) end
  start_walk(w, target, "walk", nxt, ctx)
end

local function resume(w, ctx)
  local mode, work = w.resumeMode or "idle", w.resumeWork
  w.resumeMode, w.resumeWork = nil, nil
  w.emote, w.emoteTimer = nil, 0
  if mode == "work" and w.stop then
    w.mode, w.timer = "work", work or 0
    return stand_still(w)
  end
  if mode == "walk" then
    local target = { x = w.targetX, d = w.targetD }
    if w.stop and math.abs(target.x - w.x) < 1e-9 and math.abs(target.d - w.d) < 1e-9 then
      begin_work(w, w.stop, ctx)
    else
      start_walk(w, target, "walk", w.stop, ctx)
    end
    return
  end
  w.mode, w.timer = "idle", idle_seconds(ctx.rand)
  stand_still(w)
end

local function resume_mode_of(w)
  return w.mode == "work" and "work" or w.mode == "walk" and "walk" or "idle"
end

local function start_greet(w, player_x)
  w.resumeMode = resume_mode_of(w)
  w.resumeWork = w.mode == "work" and w.timer or nil
  w.mode, w.timer = "greet", GREET_SECONDS
  w.walk, w.walkRoute, w.walkTime = nil, {}, 0
  w.facing = face_toward(w.x, player_x, w.facing)
  w.emote, w.emoteTimer, w.greetCooldown = "👋", GREET_SECONDS, GREET_COOLDOWN
end

function M.create(id, x, rand, job)
  return {
    id = id, x = x, d = 0, facing = 1, mode = "idle", targetX = x, targetD = 0, timer = idle_seconds(rand),
    emote = nil, emoteTimer = 0, partner = nil, greetCooldown = 0, meetCooldown = 0, job = job, walkTime = 0,
    stop = nil, tourDir = 1, resumeWork = nil, resumeMode = nil, walk = nil, walkRoute = {}, stopX = nil,
    playerNear = false, dwellSeconds = 0, workExitEmote = false, meetEmoteIn = -1,
  }
end

function M.wants_to_meet(w)
  return (w.mode == "idle" or w.mode == "walk") and w.meetCooldown <= 0
end

function M.start_meeting(a, b, rand)
  local seconds = between(rand, MEET_SECONDS_MIN, MEET_SECONDS_MAX)
  for _, w in ipairs({ a, b }) do
    w.resumeMode = resume_mode_of(w)
    w.resumeWork = w.mode == "work" and w.timer or nil
    w.mode, w.timer = "meet", seconds
    w.walk, w.walkTime = nil, 0
    w.emote, w.emoteTimer, w.meetEmoteIn = nil, 0, -1
  end
  a.partner, b.partner = b.id, a.id
  a.facing, b.facing = face_toward(a.x, b.x, 1), face_toward(b.x, a.x, -1)
  -- a speaks first, then step starts b's emote after its stored delay.
  a.emote, a.emoteTimer = a.job.meet, MEET_EMOTE_SECONDS
  b.meetEmoteIn = MEET_EMOTE_SECONDS
end

-- ctx = { info, playerX (or nil), others = { { id, x, canMeet, stopX } }, speed, rand, stay }
function M.step(w, dt, ctx)
  -- A backgrounded tab can deliver one huge frame; take it as one capped slice.
  local step = clamp(dt, 0, MAX_DT)
  if step == 0 then return end
  w.greetCooldown = math.max(0, w.greetCooldown - step)
  w.meetCooldown = math.max(0, w.meetCooldown - step)
  if w.emoteTimer > 0 then
    w.emoteTimer = math.max(0, w.emoteTimer - step)
    if w.emoteTimer == 0 then w.emote = nil end
  end
  if w.mode == "gone" then return end

  local near = ctx.playerX ~= nil and math.abs(ctx.playerX - w.x) <= GREET_RADIUS
  local entered = near and not w.playerNear
  w.playerNear = near
  if entered and w.greetCooldown <= 0 and (w.mode == "idle" or w.mode == "walk" or w.mode == "work") then
    return start_greet(w, ctx.playerX)
  end

  if w.mode == "greet" then
    w.timer = w.timer - step
    if w.timer <= 0 then resume(w, ctx) end
    return
  end

  if w.mode == "meet" then
    if w.meetEmoteIn > 0 then
      w.meetEmoteIn = math.max(0, w.meetEmoteIn - step)
      if w.meetEmoteIn == 0 then
        w.emote, w.emoteTimer, w.meetEmoteIn = w.job.meet, MEET_EMOTE_SECONDS, -1
      end
    end
    w.timer = w.timer - step
    if w.timer <= 0 then
      w.partner, w.meetCooldown, w.meetEmoteIn = nil, MEET_COOLDOWN, -1
      w.emote, w.emoteTimer = nil, 0
      resume(w, ctx)
    end
    return
  end

  if w.mode == "work" then
    w.timer = w.timer - step
    if w.timer <= 0 then return begin_next(w, ctx) end
    if not w.workExitEmote and w.dwellSeconds >= WORK_LONG_DWELL and w.timer <= WORK_EXIT_WINDOW then
      w.workExitEmote = true
      w.emote, w.emoteTimer = w.job.emote, WORK_EXIT_EMOTE_SECONDS
    end
    return
  end

  if w.mode == "idle" then
    w.timer = w.timer - step
    if w.timer <= 0 then begin_next(w, ctx) end
    return
  end

  if w.mode == "walk" or w.mode == "leave" then
    w.walkTime = w.walkTime + step
    local walk = w.walk
    if not walk then
      w.mode, w.timer = "idle", idle_seconds(ctx.rand)
      return
    end
    local travel = math.max(0, ctx.speed) * step
    if walk.length - walk.done <= travel then
      -- Land exactly on the target: no snapping to a walk loop, no stopping short.
      walk.done = walk.length
      w.x, w.d = walk.to.x, walk.to.d
      stand_still(w)
      if w.mode == "leave" then
        w.mode, w.stop, w.stopX, w.emote, w.emoteTimer = "gone", nil, nil, nil, 0
      elseif w.stop then
        begin_work(w, w.stop, ctx)
      else
        w.mode, w.timer, w.stopX = "idle", idle_seconds(ctx.rand), nil
      end
      return
    end
    walk.done = walk.done + travel
    local before = w.x
    local at = along(w.walkRoute, walk.length, walk.done)
    w.x, w.d = at.x, at.d
    -- Mostly-depth moves keep the facing they had.
    if math.abs(w.x - before) > 1e-9 then w.facing = w.x > before and 1 or -1 end
  end
end

return M

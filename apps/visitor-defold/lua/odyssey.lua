-- The Odyssey Dash's rules (odyssey_scene/HANDOFF.md sections 6-9, GAME_CONCEPT.md): the phases, the
-- countdown, life rings, the three lanes, the spawner, collisions, slowdowns and the score. Every
-- number comes from lua/odyssey_data.lua (the artist's game_config.json); the few the hand-off leaves to
-- "about" are named below. No Defold calls, no clock: tick(dt) is the only way time passes, and a
-- test can hand it a random function.
--
-- Positions are the sea scene's design px (4804x2023). An object's x is its left edge in the world;
-- the boat's group origin sits at world x = distance, drawn at boat.screen_x, so an object is drawn at
-- boat.screen_x + (x - distance).
--
-- Choices where the hand-off disagrees with itself or says nothing (see also the PR description):
--   * A big obstacle costs one life ring (HANDOFF/config), not the whole game (scene.json's older note).
--   * A hit starts the blink and the run goes on from the same spot; there is no separate LIFE_LOST
--     phase, the "life_lost" event is the soft bonk.
--   * "Try again!" starts a fresh run at once (HANDOFF allows HOME or PLAYING), after a short get-ready
--     pause in which the clock does not run.
--   * The finish line is a marker at course.length_px; the run ends when the boat's origin reaches it.
local Data = require "lua.odyssey_data"

local M = {}

local floor, min, max = math.floor, math.min, math.max

-- The intro after START SAILING is "about 2-3 s" (HANDOFF section 6): these split it into its steps.
M.INTRO = { hop = 0.7, slide = 1.0, rise = 1.0 }
M.INTRO.total = M.INTRO.hop + M.INTRO.slide + M.INTRO.rise
M.GET_READY_S = 0.8        -- the pause before a retried run
M.SPAWN_MARGIN = 600       -- design px past the right edge where things appear
M.WIND = { w = 1400, h = 420 } -- placeholder gust, lane wide
M.BIG_SCALE_FALLBACK = 0.45

local G = {}
G.__index = G

local function clamp(v, lo, hi) return max(lo, min(hi, v)) end

-- Where the boat's group origin and the hull sit, from the artist's layout.
local function geometry(data)
  local cfg = data.config
  local hull = data.layers.boat_hull
  local lanes = cfg.lanes.list
  local center = hull.y + hull.h / 2
  local ys = {}
  for i, lane in ipairs(lanes) do ys[i] = center + lane.boat_dy end
  return { hull_w = hull.w, lane_y = ys }
end

local function obstacle_size(data, kind)
  local hz = data.config.hazards[kind]
  local art = kind == "minor_obstacle" and data.layers.island_small_far or data.layers.island_large_flower
  local s = hz.suggested_scale or M.BIG_SCALE_FALLBACK
  return art.w * s, art.h * s
end

-- opts: data (default lua.odyssey_data), random(n) -> 1..n (default math.random), view_w (design px
-- visible to the right of the boat's left edge; the GUI sets it from the window's shape).
function M.new(opts)
  opts = opts or {}
  local data = opts.data or Data
  local g = setmetatable({}, G)
  g.data, g.cfg = data, data.config
  g.rand = opts.random or math.random
  g.view_w = opts.view_w or data.config.canvas.width
  g.geo = geometry(data)
  g.best = opts.best or 0
  g:reset()
  g.phase = "home"
  return g
end

function G:reset()
  local cfg = self.cfg
  self.phase = "playing"
  self.time_left = cfg.timer.start_seconds
  self.rings = cfg.lives.start_life_rings
  self.stars = 0
  self.streak, self.streak_t = 0, 0      -- stars in a row (a hit or a gap longer than STREAK_WINDOW ends it)
  self.distance = 0
  self.lane = cfg.lanes.start_lane       -- 0-based lane the boat is in (or leaving)
  self.lane_to = self.lane
  self.lane_t = 1                        -- 0..1 through a lane change
  self.queued = nil
  self.slow = nil                        -- { mult, left }
  self.invincible = 0
  self.objects, self.next_id = {}, 1
  self.timers = { star = 0, minor_obstacle = 0, big_obstacle = 0, wind = 0 }
  self.grace = 0
  self.intro_t = 0
  self.score = nil
  self.result = nil
end

---------------------------------------------------------------- lanes and the boat

function G:lane_count() return #self.cfg.lanes.list end

-- Swipe up goes to the back lane (index 0, farther away), down to the front (index 2).
function G:lane_change(dir)
  if self.phase ~= "playing" or self.grace > 0 then return false end
  if self.lane_t < 1 then self.queued = dir; return false end
  local to = clamp(self.lane_to + (dir < 0 and -1 or 1), 0, self:lane_count() - 1)
  if to == self.lane_to then return false end
  self.lane, self.lane_to, self.lane_t = self.lane_to, to, 0
  return true
end

local function ease(t) return t * t * (3 - 2 * t) end

-- The boat's offset (design px, down is positive) and scale between the lanes it is changing between.
function G:boat_pose()
  local list = self.cfg.lanes.list
  local a, b = list[self.lane + 1], list[self.lane_to + 1]
  local k = ease(self.lane_t)
  return a.boat_dy + (b.boat_dy - a.boat_dy) * k, a.boat_scale + (b.boat_scale - a.boat_scale) * k
end

-- The lane whose wave rows the boat is drawn between: it changes at the middle of the tween (HANDOFF 5).
function G:draw_lane()
  return self.lane_t >= 0.5 and self.lane_to or self.lane
end

function G:lane_y(lane) return self.geo.lane_y[lane + 1] end

---------------------------------------------------------------- the clock, rings and slowdowns

local function apply_slow(self, mult, seconds)
  if self.slow and self.slow.left > 0 then
    self.slow.mult = min(self.slow.mult, mult) -- the stronger one; never stacked
    self.slow.left = max(self.slow.left, seconds)
  else
    self.slow = { mult = mult, left = seconds }
  end
end

function G:speed()
  local base = self.cfg.boat.base_speed_px_per_s
  return base * ((self.slow and self.slow.left > 0) and self.slow.mult or 1)
end

local function lose_ring(self, reason, events)
  self.streak = 0
  self.rings = self.rings - 1
  if self.rings <= 0 then
    self.rings = 0
    self.phase = "game_over"
    self.result = { stars = self.stars, reason = reason }
    events[#events + 1] = { kind = "game_over", reason = reason }
    return
  end
  self.invincible = self.cfg.lives.invincible_seconds_after_hit
  events[#events + 1] = { kind = "life_lost", reason = reason }
  if reason == "time" then
    self.time_left = self.cfg.timer.reset_seconds_after_time_up
    events[#events + 1] = { kind = "time_up" }
  end
end

---------------------------------------------------------------- objects

local function add(self, kind, lane, x, extra)
  local o = { id = self.next_id, kind = kind, lane = lane, x = x }
  self.next_id = self.next_id + 1
  if kind == "star" then
    local s = self.data.stars[self.rand(#self.data.stars)]
    o.variant, o.w, o.h = s.id, s.w, s.h
  elseif kind == "wind" then
    o.w, o.h = M.WIND.w, M.WIND.h
  else
    o.w, o.h = obstacle_size(self.data, kind)
  end
  for k, v in pairs(extra or {}) do o[k] = v end
  self.objects[#self.objects + 1] = o
  return o
end

local function is_obstacle(o) return o.kind == "minor_obstacle" or o.kind == "big_obstacle" end

-- The lanes an obstacle near x already blocks (within the hand-off's minimum gap).
local function blocked_lanes(self, x, w)
  local gap = self.cfg.spawning.min_gap_between_obstacles_px
  local blocked = {}
  for _, o in ipairs(self.objects) do
    if is_obstacle(o) and x < o.x + o.w + gap and o.x < x + w + gap then blocked[o.lane] = true end
  end
  return blocked
end

-- A lane an obstacle of this width can take at x without closing the last open lane or crowding its own.
local function free_lane_for_obstacle(self, x, w)
  local n = self:lane_count()
  local blocked = blocked_lanes(self, x, w)
  local count = 0
  for l = 0, n - 1 do if blocked[l] then count = count + 1 end end
  if count >= n - 1 then return nil end -- the new one would close the last open lane
  local open = {}
  for l = 0, n - 1 do if not blocked[l] then open[#open + 1] = l end end
  return open[self.rand(#open)]
end

local function spawn(self, kind, x)
  local cfg = self.cfg
  local lane = self.rand(self:lane_count()) - 1
  if kind == "star" then
    -- A star never sits on an obstacle's patch of the lane.
    local w = self.data.stars[1].w
    for _ = 1, self:lane_count() do
      local clash = false
      for _, o in ipairs(self.objects) do
        if o.lane == lane and is_obstacle(o) and x < o.x + o.w + 150 and o.x < x + w + 150 then clash = true; break end
      end
      if not clash then return add(self, "star", lane, x) end
      lane = (lane + 1) % self:lane_count()
    end
    return nil
  elseif kind == "wind" then
    return add(self, "wind", lane, x)
  end
  local ow = select(1, obstacle_size(self.data, kind))
  local l = free_lane_for_obstacle(self, x, ow)
  if not l then return nil end
  -- cfg.spawning.always_leave_one_lane_free is what free_lane_for_obstacle enforces.
  -- An obstacle takes the patch of lane over any star already waiting there.
  local keep = {}
  for _, o in ipairs(self.objects) do
    if not (o.kind == "star" and o.lane == l and o.x < x + ow + 150 and x < o.x + o.w + 150) then keep[#keep + 1] = o end
  end
  self.objects = keep
  return add(self, kind, l, x)
end

local INTERVAL = { star = "star_every_s", minor_obstacle = "minor_obstacle_every_s", big_obstacle = "big_obstacle_every_s", wind = "wind_every_s" }
local ORDER = { "star", "minor_obstacle", "big_obstacle", "wind" }

local function update_spawner(self, dt, at_x)
  for _, kind in ipairs(ORDER) do
    local every = self.cfg.spawning[INTERVAL[kind]]
    self.timers[kind] = self.timers[kind] + dt
    if self.timers[kind] >= every then
      -- A spawn that finds no room (the lanes are crowded) is tried again a moment later.
      if spawn(self, kind, at_x) then self.timers[kind] = self.timers[kind] - every
      else self.timers[kind] = every - 0.25 end
    end
  end
end

-- Fill the first screenful as if the run had been going on, so the sea is not empty for five seconds.
local function preroll(self)
  local base = self.cfg.boat.base_speed_px_per_s
  local ahead = self.view_w + M.SPAWN_MARGIN
  local seconds = ahead / base
  local step = 0.1
  local t = 0
  while t < seconds do
    t = t + step
    update_spawner(self, step, self.distance + ahead - (seconds - t) * base)
  end
  for _, kind in ipairs(ORDER) do self.timers[kind] = 0 end
end

---------------------------------------------------------------- phases

-- HOME -> INTRO (the START SAILING tap).
function G:start()
  if self.phase ~= "home" then return end
  self:reset()
  self.phase = "intro"
end

-- Where each step of the intro is, 0..1 (the GUI plays the hop, the slide and the rising waves).
function G:intro_progress()
  local I, t = M.INTRO, self.intro_t
  return {
    hop = clamp(t / I.hop, 0, 1),
    slide = clamp((t - I.hop) / I.slide, 0, 1),
    rise = clamp((t - I.hop - I.slide) / I.rise, 0, 1),
  }
end

function G:skip_intro()
  if self.phase == "intro" then self.intro_t = M.INTRO.total end
end

local function begin_run(self, grace)
  local best = self.best
  self:reset()
  self.best = best
  self.grace = grace or 0
  preroll(self)
end

-- Game over's "Try again!".
function G:retry()
  if self.phase ~= "game_over" then return end
  begin_run(self, M.GET_READY_S)
end

-- The finish card's way back to the beach.
function G:home()
  if self.phase ~= "finish" and self.phase ~= "game_over" then return end
  local best = self.best
  self:reset()
  self.best, self.phase = best, "home"
end

local function finish(self, events)
  local stars = self.stars
  local pts = self.cfg.score
  local bonus = floor(self.time_left) * pts.points_per_second_left
  self.phase = "finish"
  self.score = { stars = stars, star_points = stars * pts.points_per_star, seconds_left = floor(self.time_left), time_bonus = bonus,
    total = stars * pts.points_per_star + bonus }
  if self.score.total > self.best then self.best, self.score.best = self.score.total, true end
  events[#events + 1] = { kind = "finish", score = self.score }
end

-- The lap of the course left, 0..1 (the GUI's progress mark).
function G:progress() return clamp(self.distance / self.cfg.course.length_px, 0, 1) end
function G:finish_x() return self.cfg.course.length_px end

---------------------------------------------------------------- the frame

local function collide(self, events)
  local hull_w = self.geo.hull_w
  local shrink = self.cfg.boat.hitbox_shrink
  local lane = self:draw_lane()
  local keep, hit_wind = {}, false
  for _, o in ipairs(self.objects) do
    local gone = false
    if o.lane == lane then
      local centre = (o.x - self.distance) + o.w / 2
      if math.abs(hull_w / 2 - centre) < shrink * (hull_w + o.w) / 2 then
        if o.kind == "star" then
          self.stars, gone = self.stars + 1, true
          self.streak, self.streak_t = (self.streak_t > 0 and self.streak or 0) + 1, M.STREAK_WINDOW
          events[#events + 1] = { kind = "star", id = o.id, lane = o.lane, streak = self.streak }
        elseif o.kind == "minor_obstacle" then
          local hz = self.cfg.hazards.minor_obstacle
          apply_slow(self, hz.speed_multiplier, hz.duration_s)
          gone, self.streak = true, 0
          events[#events + 1] = { kind = "bump", id = o.id, lane = o.lane }
        elseif o.kind == "big_obstacle" then
          gone, self.streak = true, 0
          if self.invincible <= 0 then
            events[#events + 1] = { kind = "bonk", id = o.id, lane = o.lane }
            lose_ring(self, "hit", events)
          end
        elseif o.kind == "wind" then
          hit_wind = true
        end
      end
    end
    if not gone then keep[#keep + 1] = o end
    if self.phase == "game_over" then break end
  end
  if self.phase ~= "game_over" then self.objects = keep end
  if hit_wind then
    local hz = self.cfg.hazards.wind
    apply_slow(self, hz.speed_multiplier, hz.duration_s)
    self.in_wind = true
  else
    self.in_wind = false
  end
end

M.STREAK_WINDOW = 2.5 -- seconds a star keeps the streak alive for the next one

-- One frame of play. Returns the events of this step:
-- star (with its streak count), bump, bonk, life_lost, time_up, game_over, finish, go (the run starts after the intro).
function G:tick(dt)
  local events = {}
  if self.phase == "intro" then
    self.intro_t = self.intro_t + dt
    if self.intro_t >= M.INTRO.total then
      begin_run(self, 0)
      events[#events + 1] = { kind = "go" }
    end
    return events
  end
  if self.phase ~= "playing" then return events end
  if self.grace > 0 then self.grace = max(0, self.grace - dt); return events end

  self.time_left = self.time_left - dt
  if self.time_left <= 0 and self.cfg.timer.on_time_up ~= "none" then
    self.time_left = 0
    lose_ring(self, "time", events)
    if self.phase ~= "playing" then return events end
  end

  if self.slow then
    self.slow.left = self.slow.left - dt
    if self.slow.left <= 0 then self.slow = nil end
  end
  if self.invincible > 0 then self.invincible = max(0, self.invincible - dt) end
  if self.streak_t > 0 then self.streak_t = max(0, self.streak_t - dt) end

  if self.lane_t < 1 then
    self.lane_t = min(1, self.lane_t + dt / self.cfg.boat.lane_switch_seconds)
    if self.lane_t >= 1 then
      self.lane = self.lane_to
      if self.queued then local q = self.queued; self.queued = nil; self:lane_change(q) end
    end
  end

  self.distance = self.distance + self:speed() * dt
  update_spawner(self, dt, self.distance + self.view_w + M.SPAWN_MARGIN)
  collide(self, events)
  if self.phase ~= "playing" then return events end

  -- Things the boat has left far behind.
  local keep = {}
  for _, o in ipairs(self.objects) do
    if o.x + o.w > self.distance - 600 then keep[#keep + 1] = o end
  end
  self.objects = keep

  if self.distance >= self.cfg.course.length_px then finish(self, events) end
  return events
end

-- The blink while invincible (config blink_hz): true on the frames the boat is drawn.
function G:blink_visible()
  if self.invincible <= 0 then return true end
  return floor(self.invincible * self.cfg.lives.blink_hz * 2) % 2 == 0
end

-- "M:SS" for the timer pill.
function M.clock(seconds)
  seconds = max(0, floor(seconds + 0.999))
  return ("%d:%02d"):format(floor(seconds / 60), seconds % 60)
end

return M

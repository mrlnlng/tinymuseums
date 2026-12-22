-- The Odyssey Dash's rules (odyssey_scene/HANDOFF.md sections 6-9, GAME_CONCEPT.md): the phases, life rings,
-- the three lanes, the spawner, collisions, slowdowns and the score. The run is endless: the clock counts up,
-- the boat speeds up and the obstacles thicken as it goes, everything collected scores points (times a multiplier that grows the longer
-- the boat stays afloat), obstacles cost points, and when the last ring is gone the points become stamps.
-- The artist's numbers are lua/odyssey_data.lua (game_config.json); the endless run's own numbers are
-- lua/odyssey_tuning.lua; the few the hand-off leaves to "about" are named below. No Defold calls, no clock:
-- tick(dt) is the only way time passes, and a test can hand it a random function.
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
--   * The run has no finish line and no countdown (the owner's call, Dec 12): config.timer and course are not
--     used. It ends only when the last ring is lost.
--   * Pause (Dec 12) stops the clock, the spawner and the sea; resuming gives the get-ready pause again so the
--     boat is never hit the instant play goes on.
--   * Small wins inside a run (Dec 12): a close call (dodging an obstacle at the last moment) and a chain of
--     pickups without a hit each score a bonus, and the run says when a new stamp or a new best is reached.
local Data = require "lua.odyssey_data"
local Tuning = require "lua.odyssey_tuning"

local M = {}

local floor, min, max = math.floor, math.min, math.max

-- The intro after START SAILING is "about 2-3 s" (HANDOFF section 6): these split it into its steps.
M.INTRO = { hop = 0.7, slide = 1.0, rise = 1.0 }
M.INTRO.total = M.INTRO.hop + M.INTRO.slide + M.INTRO.rise
M.GET_READY_S = 0.8        -- the pause before a retried run
M.START_CLEAR_S = 2        -- seconds of sailing before the first obstacle of a run can be reached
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

-- The pickup kinds by id, and their total weight.
local function loot_table(tuning)
  local by, total = {}, 0
  for _, l in ipairs(tuning.loot) do by[l.id] = l; total = total + l.weight end
  return by, total
end

local function obstacle_size(data, kind)
  local hz = data.config.hazards[kind]
  local art = kind == "minor_obstacle" and data.layers.island_small_far or data.layers.island_large_flower
  local s = hz.suggested_scale or M.BIG_SCALE_FALLBACK
  return art.w * s, art.h * s
end

-- opts: data (default lua.odyssey_data), tuning (default lua.odyssey_tuning), random(n) -> 1..n (default
-- math.random), view_w (design px visible to the right of the boat's left edge; the GUI sets it from the
-- window's shape), best (the best run's points so far).
function M.new(opts)
  opts = opts or {}
  local data = opts.data or Data
  local g = setmetatable({}, G)
  g.data, g.cfg = data, data.config
  g.tuning = opts.tuning or Tuning
  g.loot_by, g.loot_weight = loot_table(g.tuning)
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
  self.elapsed = 0                       -- seconds afloat this run
  self.rings = cfg.lives.start_life_rings
  self.points = 0
  self.caught = {}                       -- loot id -> how many
  self.hits = 0                          -- obstacles run into
  self.distance = 0
  self.lane = cfg.lanes.start_lane       -- 0-based lane the boat is in (or leaving)
  self.lane_to = self.lane
  self.lane_t = 1                        -- 0..1 through a lane change
  self.queued = nil
  self.slow = nil                        -- { mult, left }
  self.invincible = 0
  -- Ids keep counting across runs: the GUI keeps an object's nodes by id, so a new run must not reuse the
  -- ids of the last run's objects that are still drawn.
  self.objects, self.next_id = {}, self.next_id or 1
  self.timers = { loot = 0, minor_obstacle = 0, big_obstacle = 0, wind = 0 }
  self.grace = 0
  self.intro_t = 0
  self.result = nil
  self.paused = false
  self.chain = 0                         -- pickups in a row since the last hit
  self.stamp_peak = 0                    -- the most stamps the points have been worth this run
  self.passed_best = false               -- the "New best!" moment has been told this run
end

---------------------------------------------------------------- lanes and the boat

function G:lane_count() return #self.cfg.lanes.list end

-- Swipe up goes to the back lane (index 0, farther away), down to the front (index 2). One asked for in the
-- get-ready pause or mid-tween is kept and played as soon as the boat can move.
function G:lane_change(dir)
  if self.phase ~= "playing" or self.paused then return false end
  if self.grace > 0 or self.lane_t < 1 then self.queued = dir; return false end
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

-- A step that grows every `every_s` of the run, from 1 up to `max` (the speed-ups and the multiplier).
local function stepped(rule, elapsed)
  return min(rule.max, 1 + rule.step * floor(elapsed / rule.every_s))
end

-- How many times the artist's base speed the boat sails at now (before a slowdown).
function G:speed_level() return stepped(self.tuning.speed, self.elapsed) end

-- How many times as often as at the start obstacles appear now.
function G:obstacle_level() return stepped(self.tuning.obstacles, self.elapsed) end

-- The clear water kept between obstacles in design px. It widens with the boat's speed so there is always
-- `min_gap_s` to change lanes in: a run gets harder, never impossible.
function G:obstacle_gap()
  local cruise = self.cfg.boat.base_speed_px_per_s * self:speed_level()
  return max(self.cfg.spawning.min_gap_between_obstacles_px, cruise * self.tuning.obstacles.min_gap_s)
end

-- What a pickup's points are multiplied by now.
function G:multiplier() return stepped(self.tuning.multiplier, self.elapsed) end

-- The run's points as stamps: no upper bound (the owner's call, Dec 22).
function M.stamps_for(points, tuning)
  local st = (tuning or Tuning).stamps
  return floor(max(0, points) / st.points_per_stamp)
end

-- How far the points are toward the next stamp, for the HUD's meter and the game-over card:
-- { stamps, frac (0..1 into the next one), to_next (points still needed) }.
function M.next_stamp(points, tuning)
  local st = (tuning or Tuning).stamps
  local p = max(0, floor(points))
  local stamps = M.stamps_for(p, tuning)
  local into = p - stamps * st.points_per_stamp
  return { stamps = stamps, frac = into / st.points_per_stamp, to_next = st.points_per_stamp - into }
end

local function lose_points(self, n)
  local before = self.points
  self.points = max(0, self.points - n)
  return before - self.points
end

local function apply_slow(self, mult, seconds)
  if self.slow and self.slow.left > 0 then
    self.slow.mult = min(self.slow.mult, mult) -- the stronger one; never stacked
    self.slow.left = max(self.slow.left, seconds)
  else
    self.slow = { mult = mult, left = seconds }
  end
end

function G:speed()
  local base = self.cfg.boat.base_speed_px_per_s * self:speed_level()
  return base * ((self.slow and self.slow.left > 0) and self.slow.mult or 1)
end

-- The last ring ends the run: the points become stamps and the best is kept.
local function game_over(self, reason, events)
  self.phase = "game_over"
  local r = { points = self.points, seconds = floor(self.elapsed), stamps = M.stamps_for(self.points, self.tuning),
    caught = self.caught, hits = self.hits, reason = reason }
  if self.points > self.best then self.best, r.best = self.points, true end
  self.result = r
  events[#events + 1] = { kind = "game_over", reason = reason, result = r }
end

local function lose_ring(self, reason, events)
  self.rings = self.rings - 1
  if self.rings <= 0 then
    self.rings = 0
    game_over(self, reason, events)
    return
  end
  self.invincible = self.cfg.lives.invincible_seconds_after_hit
  events[#events + 1] = { kind = "life_lost", reason = reason }
end

---------------------------------------------------------------- objects

-- A pickup's kind, by weight.
local function pick_loot(self)
  local r = self.rand(self.loot_weight)
  for _, l in ipairs(self.tuning.loot) do
    if r <= l.weight then return l end
    r = r - l.weight
  end
  return self.tuning.loot[1]
end

local function add(self, kind, lane, x, extra)
  local o = { id = self.next_id, kind = kind, lane = lane, x = x }
  self.next_id = self.next_id + 1
  if kind == "loot" then
    local l = extra and extra.loot and self.loot_by[extra.loot] or pick_loot(self)
    o.loot, o.points = l.id, l.points
    if l.art then
      o.variant, o.w, o.h = l.art, l.w, l.h
    else
      local s = self.data.stars[self.rand(#self.data.stars)]
      o.variant, o.w, o.h = s.id, s.w, s.h
    end
  elseif kind == "wind" then
    o.w, o.h = M.WIND.w, M.WIND.h
  else
    o.w, o.h = obstacle_size(self.data, kind)
  end
  for k, v in pairs(extra or {}) do if k ~= "loot" then o[k] = v end end
  self.objects[#self.objects + 1] = o
  return o
end

local function is_obstacle(o) return o.kind == "minor_obstacle" or o.kind == "big_obstacle" end

-- The lanes an obstacle near x already blocks (within the run's gap, G:obstacle_gap).
local function blocked_lanes(self, x, w)
  local gap = self:obstacle_gap()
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
  local lane = self.rand(self:lane_count()) - 1
  if kind == "loot" then
    -- A pickup never sits on an obstacle's patch of the lane.
    local l = pick_loot(self)
    local w = l.w or self.data.stars[1].w
    for _ = 1, self:lane_count() do
      local clash = false
      for _, o in ipairs(self.objects) do
        if o.lane == lane and is_obstacle(o) and x < o.x + o.w + 150 and o.x < x + w + 150 then clash = true; break end
      end
      if not clash then return add(self, "loot", lane, x, { loot = l.id }) end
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
  -- An obstacle takes the patch of lane over any pickup already waiting there.
  local keep = {}
  for _, o in ipairs(self.objects) do
    if not (o.kind == "loot" and o.lane == l and o.x < x + ow + 150 and x < o.x + o.w + 150) then keep[#keep + 1] = o end
  end
  self.objects = keep
  return add(self, kind, l, x)
end

-- The artist's star timer now spawns every kind of pickup.
local INTERVAL = { loot = "star_every_s", minor_obstacle = "minor_obstacle_every_s", big_obstacle = "big_obstacle_every_s", wind = "wind_every_s" }
local ORDER = { "loot", "minor_obstacle", "big_obstacle", "wind" }

local HARDER = { minor_obstacle = true, big_obstacle = true } -- the kinds that come more often as the run goes on

local function update_spawner(self, dt, at_x)
  local level = self:obstacle_level()
  for _, kind in ipairs(ORDER) do
    local every = self.cfg.spawning[INTERVAL[kind]] / (HARDER[kind] and level or 1)
    self.timers[kind] = self.timers[kind] + dt
    if self.timers[kind] >= every then
      -- A spawn that finds no room (the lanes are crowded) is tried again a moment later.
      if spawn(self, kind, at_x) then self.timers[kind] = self.timers[kind] - every
      else self.timers[kind] = every - 0.25 end
    end
  end
end

-- Fill the first screenful as if the run had been going on, so the sea is not empty for five seconds. The
-- stretch the boat sails in its first M.START_CLEAR_S keeps only pickups, so no rock is in the way the moment
-- the run starts.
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
  local clear_to = self.distance + self.geo.hull_w + M.START_CLEAR_S * base
  local keep = {}
  for _, o in ipairs(self.objects) do
    if not (is_obstacle(o) and o.x < clear_to) then keep[#keep + 1] = o end
  end
  self.objects = keep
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

-- Leaving mid-run (the close button, Back): the run ends where it is and its points still become stamps, so a
-- slip of the finger never throws a good run away. Returns the result, or nil when no run was going.
function G:end_run()
  if self.phase ~= "playing" then return nil end
  local events = {}
  game_over(self, "left", events)
  return self.result
end

-- The game-over card's way back to the beach.
function G:home()
  if self.phase ~= "game_over" then return end
  local best = self.best
  self:reset()
  self.best, self.phase = best, "home"
end

-- The pause button: the clock, the spawner and the sea stop. Returns true when the run is now paused.
function G:pause()
  if self.phase ~= "playing" or self.paused then return false end
  self.paused = true
  return true
end

-- "Keep sailing": play goes on after the get-ready pause; a steer pressed while paused is not kept.
function G:resume()
  if not self.paused then return false end
  self.paused, self.queued = false, nil
  self.grace = max(self.grace, M.GET_READY_S)
  return true
end

---------------------------------------------------------------- the frame

-- The boat has just left `from` (its draw lane changed): an obstacle in that lane that would have hit within
-- the close-call window is a close call, scored once.
local function close_calls(self, from, events)
  local rule = self.tuning.close_call
  if not rule then return end
  local hull_w, shrink, speed = self.geo.hull_w, self.cfg.boat.hitbox_shrink, self:speed()
  for _, o in ipairs(self.objects) do
    if o.lane == from and is_obstacle(o) and not o.dodged then
      local offset = (o.x - self.distance) + o.w / 2 - hull_w / 2
      local reach = shrink * (hull_w + o.w) / 2
      if offset >= reach and speed > 0 and (offset - reach) / speed <= rule.window_s then
        o.dodged = true
        local got = floor((rule.points[o.kind] or 0) * self:multiplier() + 0.5)
        self.points = self.points + got
        events[#events + 1] = { kind = "close_call", id = o.id, lane = from, obstacle = o.kind, points = got }
      end
    end
  end
end

-- After the points change: a stamp more than the run has been worth so far, and passing the best run.
local function milestones(self, events)
  local n = M.stamps_for(self.points, self.tuning)
  if n > self.stamp_peak then
    self.stamp_peak = n
    events[#events + 1] = { kind = "stamp", stamps = n }
  end
  if not self.passed_best and self.best > 0 and self.points > self.best then
    self.passed_best = true
    events[#events + 1] = { kind = "best", points = self.points }
  end
end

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
        if o.kind == "loot" then
          local got = floor(o.points * self:multiplier() + 0.5)
          self.points, gone = self.points + got, true
          self.caught[o.loot] = (self.caught[o.loot] or 0) + 1
          events[#events + 1] = { kind = "loot", id = o.id, lane = o.lane, loot = o.loot, points = got }
          self.chain = self.chain + 1
          events[#events].chain = self.chain -- the coin sound climbs with it (main/odyssey/odyssey.gui_script)
          local ch = self.tuning.chain
          if ch and self.chain % ch.every == 0 then
            local bonus = floor(min(ch.max_points, ch.points_per * self.chain / ch.every) * self:multiplier() + 0.5)
            self.points = self.points + bonus
            events[#events + 1] = { kind = "chain", count = self.chain, lane = o.lane, points = bonus }
          end
        elseif o.kind == "minor_obstacle" then
          local hz = self.cfg.hazards.minor_obstacle
          apply_slow(self, hz.speed_multiplier, hz.duration_s)
          gone = true
          self.hits = self.hits + 1
          self.chain = 0
          local lost = lose_points(self, self.tuning.penalty.minor_obstacle)
          events[#events + 1] = { kind = "bump", id = o.id, lane = o.lane, points = -lost }
        elseif o.kind == "big_obstacle" then
          gone = true
          if self.invincible <= 0 then
            self.hits = self.hits + 1
            self.chain = 0
            -- The crash that takes the last ring ends the run: it costs that ring, not the run's points too.
            local lost = self.rings > 1 and lose_points(self, self.tuning.penalty.big_obstacle) or 0
            events[#events + 1] = { kind = "bonk", id = o.id, lane = o.lane, points = -lost }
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

-- One frame of play. Returns the events of this step:
-- loot, bump, bonk, life_lost, game_over, faster (a speed-up), multiplier, go (the run starts after the intro),
-- close_call, chain (a bonus for pickups in a row), stamp (the points are worth a stamp more than before),
-- best (the points have just passed the best run).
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
  if self.phase ~= "playing" or self.paused then return events end
  if self.grace > 0 then
    self.grace = max(0, self.grace - dt)
    if self.grace == 0 and self.queued then local q = self.queued; self.queued = nil; self:lane_change(q) end
    return events
  end

  local level, mult = self:speed_level(), self:multiplier()
  self.elapsed = self.elapsed + dt
  if self:speed_level() > level then events[#events + 1] = { kind = "faster", level = self:speed_level() } end
  if self:multiplier() > mult then events[#events + 1] = { kind = "multiplier", multiplier = self:multiplier() } end

  if self.slow then
    self.slow.left = self.slow.left - dt
    if self.slow.left <= 0 then self.slow = nil end
  end
  if self.invincible > 0 then self.invincible = max(0, self.invincible - dt) end

  if self.lane_t < 1 then
    local drawn = self:draw_lane()
    self.lane_t = min(1, self.lane_t + dt / self.cfg.boat.lane_switch_seconds)
    if self:draw_lane() ~= drawn then close_calls(self, drawn, events) end
    if self.lane_t >= 1 then
      self.lane = self.lane_to
      if self.queued then local q = self.queued; self.queued = nil; self:lane_change(q) end
    end
  end

  self.distance = self.distance + self:speed() * dt
  update_spawner(self, dt, self.distance + self.view_w + M.SPAWN_MARGIN)
  collide(self, events)
  if self.phase ~= "playing" then return events end
  milestones(self, events)

  -- Things the boat has left far behind.
  local keep = {}
  for _, o in ipairs(self.objects) do
    if o.x + o.w > self.distance - 600 then keep[#keep + 1] = o end
  end
  self.objects = keep
  return events
end

-- The blink while invincible (config blink_hz): true on the frames the boat is drawn.
function G:blink_visible()
  if self.invincible <= 0 then return true end
  return floor(self.invincible * self.cfg.lives.blink_hz * 2) % 2 == 0
end

-- "M:SS" for the timer pill: the whole seconds afloat (it counts up).
function M.clock(seconds)
  seconds = max(0, floor(seconds))
  return ("%d:%02d"):format(floor(seconds / 60), seconds % 60)
end

return M

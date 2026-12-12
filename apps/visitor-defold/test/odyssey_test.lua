local O = require "lua.odyssey"
local Data = require "lua.odyssey_data"

local function seeded(seed)
  local s = seed
  return function(n) s = (s * 1103515245 + 12345) % 2147483648; return 1 + math.floor(s / 2147483648 * n) end
end

local function new(seed) return O.new({ random = seeded(seed or 1) }) end

-- Start a run and play the intro out.
local function running(seed)
  local g = new(seed)
  g:start()
  eq(g.phase, "intro")
  g:tick(O.INTRO.total + 0.01)
  eq(g.phase, "playing")
  return g
end

local function has(events, kind)
  for _, e in ipairs(events) do if e.kind == kind then return e end end
end

-- Clear the sea so a test can place exactly the objects it needs.
local function clear(g)
  g.objects = {}
  g.timers = { star = -1e9, minor_obstacle = -1e9, big_obstacle = -1e9, wind = -1e9 }
end

test("odyssey: the config is the artist's numbers", function()
  local c = Data.config
  eq(c.lives.start_life_rings, 3); eq(c.timer.start_seconds, 60); eq(c.boat.base_speed_px_per_s, 900)
  eq(#c.lanes.list, 3); eq(Data.layers.boat_hull.w, 1141)
end)

test("odyssey: START SAILING plays the intro, then the run begins with the clock and 3 rings", function()
  local g = new()
  eq(g.phase, "home")
  g:tick(1); eq(g.phase, "home")                       -- nothing moves on the beach
  g:start()
  local p = g:intro_progress(); eq(p.hop, 0); eq(p.rise, 0)
  g:tick(O.INTRO.hop); near(g:intro_progress().hop, 1, 1e-9); eq(g:intro_progress().slide, 0)
  local go
  for _ = 1, 40 do
    local e = g:tick(0.1)
    go = has(e, "go")
    if go then break end
  end
  ok(go, "go event")
  eq(g.phase, "playing"); eq(g.rings, 3); eq(g.time_left, 60); eq(g.stars, 0)
  ok(#g.objects > 0, "the first screenful is not empty")
end)

test("odyssey: the intro can be skipped", function()
  local g = new(); g:start(); g:skip_intro()
  ok(has(g:tick(0.01), "go")); eq(g.phase, "playing")
end)

test("odyssey: the countdown runs and a slowdown does not pause it", function()
  local g = running(); clear(g)
  g:tick(1); near(g.time_left, 59, 1e-9)
  g.slow = { mult = 0.4, left = 5 }
  g:tick(1); near(g.time_left, 58, 1e-9)
  near(g.distance, 900 + 900 * 0.4, 1e-6)
end)

test("odyssey: time up costs a ring and resets the clock; the last ring ends the run", function()
  local g = running(); clear(g)
  g.time_left = 0.05
  local e = g:tick(0.1)
  ok(has(e, "time_up")); ok(has(e, "life_lost")); eq(g.rings, 2); eq(g.time_left, 30); eq(g.phase, "playing")
  g.rings, g.time_left = 1, 0.05
  e = g:tick(0.1)
  ok(has(e, "game_over")); eq(g.phase, "game_over"); eq(g.rings, 0)
end)

test("odyssey: lanes: up goes back, down goes front, both stop at the ends", function()
  local g = running(); clear(g)
  eq(g.lane_to, 1)
  ok(g:lane_change(-1)); eq(g.lane_to, 0)
  g:tick(0.3); eq(g.lane, 0); eq(g:draw_lane(), 0)
  ok(not g:lane_change(-1), "already in the back lane"); eq(g.lane_to, 0)
  ok(g:lane_change(1)); g:tick(0.3); ok(g:lane_change(1)); g:tick(0.3)
  eq(g.lane, 2); ok(not g:lane_change(1))
end)

test("odyssey: the boat's pose tweens and the draw layer switches at the midpoint", function()
  local g = running(); clear(g)
  local dy0, s0 = g:boat_pose(); eq(dy0, 0); eq(s0, 1)
  g:lane_change(1)
  eq(g:draw_lane(), 1)
  g:tick(Data.config.boat.lane_switch_seconds * 0.6)
  eq(g:draw_lane(), 2)
  g:tick(1)
  local dy, s = g:boat_pose(); eq(dy, 200); near(s, 1.1, 1e-9)
end)

test("odyssey: a lane change asked for mid-tween is kept and played after it", function()
  local g = running(); clear(g)
  g:lane_change(-1); g:tick(0.05); g:lane_change(1)
  g:tick(0.5)
  eq(g.lane_to, 1)
end)

local function at_boat(g, o) o.x = g.distance + (g.geo.hull_w - o.w) / 2 end

test("odyssey: a star in the boat's lane is caught, one in another lane is not", function()
  local g = running(); clear(g)
  local star = { id = 900, kind = "star", lane = 1, w = 300, h = 200 }
  local other = { id = 901, kind = "star", lane = 0, w = 300, h = 200 }
  at_boat(g, star); at_boat(g, other)
  g.objects = { star, other }
  local e = g:tick(0.01)
  ok(has(e, "star")); eq(g.stars, 1); eq(#g.objects, 1); eq(g.objects[1].id, 901)
end)

test("odyssey: stars in a row build a streak that a hit or a long gap ends", function()
  local g = running(); clear(g)
  local function catch(id)
    local star = { id = id, kind = "star", lane = 1, w = 300, h = 200 }
    at_boat(g, star); g.objects = { star }
    for _, e in ipairs(g:tick(0.01)) do if e.kind == "star" then return e.streak end end
  end
  eq(catch(900), 1); eq(catch(901), 2); eq(catch(902), 3); eq(catch(903), 4)
  local rock = { id = 904, kind = "minor_obstacle", lane = 1, w = 267, h = 205 }
  at_boat(g, rock); g.objects = { rock }
  g:tick(0.01)
  eq(catch(905), 1)
  g.objects = {}
  for _ = 1, 30 do g:tick(0.1) end
  g.objects = {}
  eq(catch(906), 1)
end)

test("odyssey: a minor obstacle slows the boat (stronger slowdown wins, no stacking) and costs no ring", function()
  local g = running(); clear(g)
  local rock = { id = 900, kind = "minor_obstacle", lane = 1, w = 267, h = 205 }
  at_boat(g, rock); g.objects = { rock }
  ok(has(g:tick(0.01), "bump"))
  eq(g.rings, 3); near(g:speed(), 900 * 0.4, 1e-9)
  g.slow = { mult = 0.4, left = 0.2 }
  local gust = { id = 901, kind = "wind", lane = 1, w = 1400, h = 400 }
  at_boat(g, gust); g.objects = { gust }
  g:tick(0.01)
  near(g.slow.mult, 0.4, 1e-9, "wind (0.5) does not weaken the rock's 0.4")
  ok(g.slow.left >= 1.5 - 0.02, "but lasts as long as the longer one")
end)

test("odyssey: a big obstacle costs a ring, then the boat blinks and cannot be hit", function()
  local g = running(); clear(g)
  local big = { id = 900, kind = "big_obstacle", lane = 1, w = 588, h = 603 }
  at_boat(g, big); g.objects = { big }
  local e = g:tick(0.01)
  ok(has(e, "bonk")); ok(has(e, "life_lost")); eq(g.rings, 2); eq(g.phase, "playing")
  near(g.invincible, 1.5 - 0.0, 1e-6)
  local second = { id = 901, kind = "big_obstacle", lane = 1, w = 588, h = 603 }
  at_boat(g, second); g.objects = { second }
  g:tick(0.01)
  eq(g.rings, 2, "invincible")
  ok(not has(g:tick(0.01), "bonk"))
  g:tick(2); eq(g.invincible, 0)
  local seen = {}
  g.invincible = 1
  for i = 1, 20 do g.invincible = 1 - i * 0.02; seen[g:blink_visible()] = true end
  ok(seen[true] and seen[false], "blinks")
end)

test("odyssey: three big hits end the run, friendly: no sinking, a retry starts a fresh run", function()
  local g = running()
  for _ = 1, 3 do
    clear(g); g.invincible = 0
    local big = { id = 1, kind = "big_obstacle", lane = g:draw_lane(), w = 588, h = 603 }
    at_boat(g, big); g.objects = { big }
    g:tick(0.01)
  end
  eq(g.phase, "game_over"); eq(g.rings, 0)
  g:retry()
  eq(g.phase, "playing"); eq(g.rings, 3); eq(g.time_left, 60); eq(g.stars, 0)
  local d = g.distance
  g:tick(0.4); eq(g.distance, d, "the get-ready pause: nothing moves")
  g:tick(0.5); g:tick(0.1); ok(g.distance > d)
end)

test("odyssey: the finish line: score is stars and the seconds left, faster is higher", function()
  local function run(time_left)
    local g = running(); clear(g)
    g.stars, g.time_left = 7, time_left
    g.distance = g.cfg.course.length_px - 1
    local e = g:tick(0.01)
    local f = has(e, "finish"); ok(f, "finish")
    eq(g.phase, "finish")
    return g.score
  end
  local fast, slow = run(30.5), run(10.5)
  eq(fast.star_points, 70); eq(fast.seconds_left, 30); eq(fast.time_bonus, 150); eq(fast.total, 220)
  ok(fast.total > slow.total)
  local g = running(); clear(g); g.distance = g.cfg.course.length_px; g:tick(0.01)
  g:home(); eq(g.phase, "home")
  ok(g.best > 0, "best kept across runs")
end)

test("odyssey: the spawner never blocks all three lanes and keeps obstacles apart", function()
  for seed = 1, 25 do
    local g = O.new({ random = seeded(seed), view_w = 3000 })
    g:start(); g:skip_intro(); g:tick(0.01)
    for _ = 1, 4000 do
      g:tick(1 / 30)
      if g.phase ~= "playing" then break end
      local gap = g.cfg.spawning.min_gap_between_obstacles_px
      local obs = {}
      for _, o in ipairs(g.objects) do
        if o.kind == "minor_obstacle" or o.kind == "big_obstacle" then obs[#obs + 1] = o end
      end
      for i = 1, #obs do
        local lanes = { [obs[i].lane] = true }
        for j = 1, #obs do
          if i ~= j and obs[i].x < obs[j].x + obs[j].w and obs[j].x < obs[i].x + obs[i].w then lanes[obs[j].lane] = true end
          if i ~= j and obs[i].lane == obs[j].lane then
            local apart = math.max(obs[j].x - (obs[i].x + obs[i].w), obs[i].x - (obs[j].x + obs[j].w))
            ok(apart >= gap - 1, "obstacles closer than the minimum gap (seed " .. seed .. ")")
          end
        end
        local n = 0; for _ in pairs(lanes) do n = n + 1 end
        ok(n < 3, "all lanes blocked at one x (seed " .. seed .. ")")
      end
      -- keep the run alive so the whole course is covered
      g.rings, g.time_left = 3, math.max(g.time_left, 10)
    end
  end
end)

test("odyssey: stars are never placed on an obstacle", function()
  for seed = 1, 10 do
    local g = O.new({ random = seeded(seed) })
    g:start(); g:skip_intro(); g:tick(0.01)
    for _ = 1, 1500 do
      g:tick(1 / 30)
      g.rings, g.time_left = 3, 30
      for _, s in ipairs(g.objects) do
        if s.kind == "star" then
          for _, o in ipairs(g.objects) do
            if (o.kind == "minor_obstacle" or o.kind == "big_obstacle") and o.lane == s.lane then
              ok(s.x + s.w <= o.x or o.x + o.w <= s.x, "star on an obstacle")
            end
          end
        end
      end
    end
  end
end)

test("odyssey: the timer's text", function()
  eq(O.clock(42), "0:42"); eq(O.clock(60), "1:00"); eq(O.clock(0.2), "0:01"); eq(O.clock(-3), "0:00")
end)

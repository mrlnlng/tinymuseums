local O = require "lua.odyssey"
local Data = require "lua.odyssey_data"
local Tuning = require "lua.odyssey_tuning"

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
  g.timers = { loot = -1e9, minor_obstacle = -1e9, big_obstacle = -1e9, wind = -1e9 }
end

test("odyssey: the config is the artist's numbers", function()
  local c = Data.config
  eq(c.lives.start_life_rings, 3); eq(c.boat.base_speed_px_per_s, 900)
  eq(#c.lanes.list, 3); eq(Data.layers.boat_hull.w, 1141)
end)

test("odyssey: START SAILING plays the intro, then the run begins with the clock at 0 and 3 rings", function()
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
  eq(g.phase, "playing"); eq(g.rings, 3); eq(g.elapsed, 0); eq(g.points, 0)
  ok(#g.objects > 0, "the first screenful is not empty")
end)

test("odyssey: the intro can be skipped", function()
  local g = new(); g:start(); g:skip_intro()
  ok(has(g:tick(0.01), "go")); eq(g.phase, "playing")
end)

test("odyssey: the clock counts up, a slowdown does not pause it, and time alone never ends the run", function()
  local g = running(); clear(g)
  g:tick(1); near(g.elapsed, 1, 1e-9)
  g.slow = { mult = 0.4, left = 5 }
  g:tick(1); near(g.elapsed, 2, 1e-9)
  near(g.distance, 900 + 900 * 0.4, 1e-6)
  for _ = 1, 600 do clear(g); g:tick(1) end
  eq(g.phase, "playing"); eq(g.rings, 3); near(g.elapsed, 602, 1e-6)
end)

test("odyssey: obstacles come more often the longer the run lasts, and always leave time to dodge", function()
  local R = Tuning.obstacles
  local function count(elapsed)
    local g, n = running(), 0
    clear(g)
    g.timers = { loot = 0, minor_obstacle = 0, big_obstacle = 0, wind = 0 }
    local first = g.next_id
    for _ = 1, 600 do
      g.elapsed = elapsed; g.rings, g.invincible = 3, 1
      g:tick(0.05)
      for _, o in ipairs(g.objects) do
        if o.id >= first then
          first = o.id + 1
          if o.kind == "minor_obstacle" or o.kind == "big_obstacle" then n = n + 1 end
        end
      end
    end
    return n
  end
  local start, two, five = count(0), count(120), count(300)
  ok(two > start * 1.3, ("two minutes in: %d against %d"):format(two, start))
  ok(five > two * 1.1, ("five minutes in: %d against %d"):format(five, two))
  local g = running()
  g.elapsed = 0; eq(g:obstacle_level(), 1); eq(g:obstacle_gap(), 900)
  g.elapsed = 1e5; eq(g:obstacle_level(), R.max)
  near(g:obstacle_gap() / g:speed(), R.min_gap_s, 1e-9)
  ok(R.min_gap_s > 2 * g.cfg.boat.lane_switch_seconds, "time to cross two lanes")
end)

test("odyssey: the boat speeds up every interval, up to the cap", function()
  local T = Tuning.speed
  local g = running(); clear(g)
  eq(g:speed_level(), 1); near(g:speed(), 900, 1e-9)
  g.elapsed = T.every_s - 0.01
  local e = g:tick(0.02)
  ok(has(e, "faster")); near(g:speed_level(), 1 + T.step, 1e-9); near(g:speed(), 900 * (1 + T.step), 1e-6)
  g.elapsed = 10000; eq(g:speed_level(), T.max)
  g.slow = { mult = 0.5, left = 1 }
  near(g:speed(), 900 * T.max * 0.5, 1e-6, "a slowdown still slows the faster boat")
end)

test("odyssey: the multiplier grows the longer the boat stays afloat, up to the cap", function()
  local M = Tuning.multiplier
  local g = running(); clear(g)
  eq(g:multiplier(), 1)
  g.elapsed = M.every_s; near(g:multiplier(), 1 + M.step, 1e-9)
  g.elapsed = M.every_s * 3 + 1; near(g:multiplier(), 1 + 3 * M.step, 1e-9)
  g.elapsed = 1e6; eq(g:multiplier(), M.max)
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

test("odyssey: a pickup in the boat's lane is caught, one in another lane is not", function()
  local g = running(); clear(g)
  local star = { id = 900, kind = "loot", loot = "star", points = 10, lane = 1, w = 300, h = 200 }
  local other = { id = 901, kind = "loot", loot = "star", points = 10, lane = 0, w = 300, h = 200 }
  at_boat(g, star); at_boat(g, other)
  g.objects = { star, other }
  local e = g:tick(0.01)
  local got = has(e, "loot")
  ok(got); eq(got.points, 10); eq(g.points, 10); eq(g.caught.star, 1); eq(#g.objects, 1); eq(g.objects[1].id, 901)
end)

test("odyssey: loot is worth its points times the multiplier; bigger loot is worth more", function()
  local g = running(); clear(g)
  g.elapsed = Tuning.multiplier.every_s * 2 -- x1.5
  local chest = { id = 900, kind = "loot", loot = "chest", points = 150, lane = 1, w = 430, h = 350 }
  at_boat(g, chest); g.objects = { chest }
  local got = has(g:tick(0.01), "loot")
  eq(got.points, math.floor(150 * g:multiplier() + 0.5)); eq(g.points, got.points)
  local last = 0
  for _, l in ipairs(Tuning.loot) do
    ok(l.points >= last, l.id .. " is at least as valuable as the one before"); last = l.points
    if l.art then ok(l.w and l.h, l.id .. " has a size") end
  end
end)

test("odyssey: every kind of loot turns up, the common ones most", function()
  local g = O.new({ random = seeded(7) })
  g:start(); g:skip_intro(); g:tick(0.01)
  local seen = {}
  for _ = 1, 6000 do
    clear(g); g.timers.loot = 1e9
    g:tick(1 / 30)
    for _, o in ipairs(g.objects) do if o.kind == "loot" then seen[o.loot] = (seen[o.loot] or 0) + 1 end end
  end
  for _, l in ipairs(Tuning.loot) do ok((seen[l.id] or 0) > 0, l.id .. " spawned") end
  ok(seen.star > seen.bottle + seen.lure and seen.bottle + seen.lure > seen.chest, "weights")
end)

test("odyssey: the new finds keep the original point tiers and odds", function()
  local weights = {}
  for _, l in ipairs(Tuning.loot) do weights[l.points] = (weights[l.points] or 0) + l.weight end
  eq(weights[10], 62); eq(weights[20], 20); eq(weights[40], 10); eq(weights[75], 6); eq(weights[150], 2)
end)

test("odyssey: hitting an obstacle costs points, never below zero", function()
  local P = Tuning.penalty
  local g = running(); clear(g)
  g.points = 200
  local rock = { id = 900, kind = "minor_obstacle", lane = 1, w = 267, h = 205 }
  at_boat(g, rock); g.objects = { rock }
  local bump = has(g:tick(0.01), "bump")
  eq(bump.points, -P.minor_obstacle); eq(g.points, 200 - P.minor_obstacle); eq(g.hits, 1)
  local big = { id = 901, kind = "big_obstacle", lane = 1, w = 588, h = 603 }
  at_boat(g, big); g.objects = { big }
  local bonk = has(g:tick(0.01), "bonk")
  eq(bonk.points, -P.big_obstacle); eq(g.points, 200 - P.minor_obstacle - P.big_obstacle)
  g.points, g.invincible = 10, 0
  local big2 = { id = 902, kind = "big_obstacle", lane = 1, w = 588, h = 603 }
  at_boat(g, big2); g.objects = { big2 }
  eq(has(g:tick(0.01), "bonk").points, -10); eq(g.points, 0)
end)

test("odyssey: game over turns the points into stamps", function()
  local S = Tuning.stamps
  eq(O.stamps_for(0), 0); eq(O.stamps_for(S.points_per_stamp - 1), 0); eq(O.stamps_for(S.points_per_stamp), 1)
  eq(O.stamps_for(S.points_per_stamp * 5 + 7), 5); eq(O.stamps_for(S.points_per_stamp * 5000), 5000); eq(O.stamps_for(-5), 0)
  local g = running(); clear(g)
  g.points, g.elapsed, g.rings, g.invincible = S.points_per_stamp * 4 + 30, 95.6, 1, 0
  local big = { id = 900, kind = "big_obstacle", lane = 1, w = 588, h = 603 }
  at_boat(g, big); g.objects = { big }
  local events = g:tick(0.01)
  local over = has(events, "game_over")
  ok(over); eq(g.phase, "game_over")
  eq(has(events, "bonk").points, 0, "the crash that ends the run costs the ring, not the points")
  local r = g.result
  eq(r.points, S.points_per_stamp * 4 + 30); eq(r.stamps, O.stamps_for(r.points)); eq(r.seconds, 95)
  ok(r.best, "a first run is the best"); eq(g.best, r.points); eq(over.result, r)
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
  eq(g.phase, "playing"); eq(g.rings, 3); eq(g.elapsed, 0); eq(g.points, 0); eq(g.hits, 0)
  local d = g.distance
  g:tick(0.4); eq(g.distance, d, "the get-ready pause: nothing moves")
  g:tick(0.5); g:tick(0.1); ok(g.distance > d)
end)

test("odyssey: there is no finish line; the best run's points are kept across runs and only beaten by more", function()
  local g = running(); clear(g)
  g.distance = (g.cfg.course.length_px or 48000) * 3
  g:tick(0.01); eq(g.phase, "playing")
  local function lose(points)
    g.points, g.rings, g.invincible = points, 1, 0
    local big = { id = 900, kind = "big_obstacle", lane = g:draw_lane(), w = 588, h = 603 }
    at_boat(g, big); g.objects = { big }
    g:tick(0.01)
    eq(g.phase, "game_over")
    return g.result
  end
  local first = lose(600)
  ok(first.best); eq(g.best, 600)
  g:retry(); g:tick(1); clear(g)
  local second = lose(400)
  ok(not second.best); eq(g.best, 600)
  g:home(); eq(g.phase, "home"); eq(g.best, 600)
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
      -- keep the run alive
      g.rings = 3
    end
  end
end)

test("odyssey: pickups are never placed on an obstacle", function()
  for seed = 1, 10 do
    local g = O.new({ random = seeded(seed) })
    g:start(); g:skip_intro(); g:tick(0.01)
    for _ = 1, 1500 do
      g:tick(1 / 30)
      g.rings = 3
      for _, s in ipairs(g.objects) do
        if s.kind == "loot" then
          for _, o in ipairs(g.objects) do
            if (o.kind == "minor_obstacle" or o.kind == "big_obstacle") and o.lane == s.lane then
              ok(s.x + s.w <= o.x or o.x + o.w <= s.x, "pickup on an obstacle")
            end
          end
        end
      end
    end
  end
end)

test("odyssey: the timer's text", function()
  eq(O.clock(42), "0:42"); eq(O.clock(60), "1:00"); eq(O.clock(0.2), "0:00"); eq(O.clock(59.9), "0:59")
  eq(O.clock(-3), "0:00"); eq(O.clock(605), "10:05")
end)

-- Play-test fixes (Dec 12).

test("odyssey: a new run never reuses the last run's object ids (the GUI keeps nodes by id)", function()
  local g = running(3)
  local seen = {}
  for _, o in ipairs(g.objects) do seen[o.id] = true end
  g.phase = "game_over"; g.result = { points = 0 }
  g:retry()
  ok(#g.objects > 0, "the retried run has a sea")
  for _, o in ipairs(g.objects) do ok(not seen[o.id], "id " .. o.id .. " reused") end
end)

test("odyssey: the first stretch of a run has no obstacle, only pickups", function()
  for seed = 1, 25 do
    local g = running(seed)
    local clear_to = g.distance + g.geo.hull_w + O.START_CLEAR_S * g.cfg.boat.base_speed_px_per_s
    for _, o in ipairs(g.objects) do
      if o.kind == "minor_obstacle" or o.kind == "big_obstacle" then
        ok(o.x >= clear_to, ("seed %d: %s at %.0f, before %.0f"):format(seed, o.kind, o.x, clear_to))
      end
    end
  end
end)

test("odyssey: a lane change asked for in the get-ready pause is played when the pause ends", function()
  local g = running()
  g.phase = "game_over"; g.result = { points = 0 }
  g:retry()
  ok(g.grace > 0)
  eq(g:lane_change(-1), false, "the boat waits")
  eq(g.lane_to, 1)
  g:tick(O.GET_READY_S + 0.01)
  eq(g.lane_to, 0, "then goes up a lane")
end)

test("odyssey: leaving mid-run ends the run and still pays its stamps", function()
  local g = running(); clear(g)
  g.points = 1250
  local r = g:end_run()
  eq(g.phase, "game_over"); eq(r.points, 1250); eq(r.stamps, O.stamps_for(1250)); eq(r.reason, "left")
  ok(r.best); eq(g.best, 1250)
  eq(g:end_run(), nil, "only once")
  local h = new(); eq(h:end_run(), nil, "not from the beach")
end)

---------------------------------------------------------------- Dec 12: stamps, pause, small wins

-- Steps the clock with the spawner held off, so a test sees only the objects it placed.
local function step(g, dt)
  g.timers = { loot = -1e9, minor_obstacle = -1e9, big_obstacle = -1e9, wind = -1e9 }
  return g:tick(dt)
end

test("odyssey: a stamp is 150 points, with no most for a run", function()
  eq(Tuning.stamps.points_per_stamp, 150)
  eq(O.stamps_for(149), 0); eq(O.stamps_for(150), 1); eq(O.stamps_for(800), 5); eq(O.stamps_for(3000), 20); eq(O.stamps_for(9000), 60); eq(O.stamps_for(45000), 300)
end)

test("odyssey: the next-stamp meter says how far the points are, however many are earned", function()
  local per = Tuning.stamps.points_per_stamp
  local n = O.next_stamp(0); eq(n.stamps, 0); near(n.frac, 0, 1e-9); eq(n.to_next, per)
  n = O.next_stamp(per * 2 + per / 2); eq(n.stamps, 2); near(n.frac, 0.5, 1e-9); eq(n.to_next, per / 2)
  n = O.next_stamp(-40); eq(n.stamps, 0); eq(n.to_next, per)
  n = O.next_stamp(per * 400 + 30); eq(n.stamps, 400); eq(n.to_next, per - 30)
end)

test("odyssey: pause stops the clock, the sea and steering; resume gives the get-ready pause", function()
  local g = running(); clear(g)
  step(g, 1)
  local t, d = g.elapsed, g.distance
  ok(g:pause()); ok(g.paused); eq(g:pause(), false, "once")
  eq(#step(g, 5), 0); eq(g.elapsed, t); eq(g.distance, d)
  eq(g:lane_change(-1), false, "no steering while paused"); eq(g.queued, nil)
  ok(g:resume()); eq(g.paused, false); ok(g.grace >= O.GET_READY_S); eq(g:resume(), false)
  step(g, O.GET_READY_S + 0.01)
  step(g, 0.5); ok(g.elapsed > t, "the clock runs again")
end)

test("odyssey: pause is only for a run, and leaving while paused still pays", function()
  local h = new(); eq(h:pause(), false, "not on the beach")
  local g = running(); clear(g)
  g.points = 340
  ok(g:pause())
  local r = g:end_run()
  eq(r.points, 340); eq(r.stamps, O.stamps_for(340)); ok(r.stamps > 0); eq(g.phase, "game_over")
  eq(g:pause(), false, "not on the card")
  g:retry(); eq(g.paused, false, "a new run is not paused")
end)

test("odyssey: dodging an obstacle at the last moment is a close call and pays a bonus", function()
  local g = running(); clear(g)
  local hull = g.geo.hull_w
  local reach = g.cfg.boat.hitbox_shrink * (hull + 588) / 2
  -- A big rock in the boat's lane that would hit in 0.3 s at the boat's speed.
  local rock = { id = 950, kind = "big_obstacle", lane = 1, w = 588, h = 603 }
  rock.x = g.distance + hull / 2 + reach + g:speed() * 0.3 - 588 / 2
  g.objects = { rock }
  ok(g:lane_change(-1))
  local events = {}
  for _ = 1, 20 do for _, e in ipairs(step(g, 0.02)) do events[#events + 1] = e end end
  local cc = has(events, "close_call")
  ok(cc, "a close call"); eq(cc.obstacle, "big_obstacle"); eq(cc.points, Tuning.close_call.points.big_obstacle)
  eq(has(events, "bonk"), nil, "and no hit"); eq(g.points, cc.points); eq(g.rings, 3)
  ok(rock.dodged, "marked, so the same rock never pays twice")
end)

test("odyssey: a lane change long before the rock is not a close call", function()
  local g = running(); clear(g)
  local hull = g.geo.hull_w
  local reach = g.cfg.boat.hitbox_shrink * (hull + 588) / 2
  g.objects = { { id = 951, kind = "big_obstacle", lane = 1, w = 588, h = 603, x = g.distance + hull / 2 + reach + g:speed() * 2 } }
  ok(g:lane_change(1))
  local events = {}
  for _ = 1, 20 do for _, e in ipairs(step(g, 0.02)) do events[#events + 1] = e end end
  eq(has(events, "close_call"), nil)
end)

test("odyssey: each pickup event carries its place in the chain (the coin sound climbs with it)", function()
  local g = running(); clear(g)
  local function grab()
    local o = { id = g.next_id, kind = "loot", loot = "star", points = 10, lane = g:draw_lane(), w = 200, h = 200, variant = "star_01" }
    g.next_id = g.next_id + 1
    at_boat(g, o); g.objects = { o }
    return has(step(g, 0.001), "loot")
  end
  eq(grab().chain, 1); eq(grab().chain, 2); eq(grab().chain, 3); eq(grab().chain, 4)
  local rock = { id = 970, kind = "minor_obstacle", lane = g:draw_lane(), w = 267, h = 205 }
  at_boat(g, rock); g.objects = { rock }
  step(g, 0.001)
  eq(grab().chain, 1)
end)

test("odyssey: every fifth pickup in a row pays a growing chain bonus, and a hit breaks the chain", function()
  local g = running(); clear(g)
  local C = Tuning.chain
  local function grab()
    local o = { id = g.next_id, kind = "loot", loot = "star", points = 10, lane = g:draw_lane(), w = 200, h = 200, variant = "star_01" }
    g.next_id = g.next_id + 1
    at_boat(g, o); g.objects = { o }
    return step(g, 0.001)
  end
  for i = 1, C.every - 1 do eq(has(grab(), "chain"), nil, "not yet " .. i) end
  local ch = has(grab(), "chain")
  ok(ch); eq(ch.count, C.every); eq(ch.points, C.points_per)
  for _ = 1, C.every - 1 do grab() end
  eq(has(grab(), "chain").points, C.points_per * 2, "the second link pays more")
  local rock = { id = 960, kind = "minor_obstacle", lane = g:draw_lane(), w = 267, h = 205 }
  at_boat(g, rock); g.objects = { rock }
  step(g, 0.001); eq(g.chain, 0)
end)

test("odyssey: the chain bonus stops growing at its cap", function()
  local g = running(); clear(g)
  g.chain = Tuning.chain.every * 40 - 1
  local o = { id = 970, kind = "loot", loot = "star", points = 10, lane = g:draw_lane(), w = 200, h = 200, variant = "star_01" }
  at_boat(g, o); g.objects = { o }
  eq(has(step(g, 0.001), "chain").points, Tuning.chain.max_points)
end)

test("odyssey: the run says when its points are worth a new stamp, and when they pass the best run", function()
  local g = running(); clear(g)
  local per = Tuning.stamps.points_per_stamp
  g.best = per + 50
  local function grab(points)
    local o = { id = g.next_id, kind = "loot", loot = "chest", points = points, lane = g:draw_lane(), w = 200, h = 200, variant = "x" }
    g.next_id = g.next_id + 1
    at_boat(g, o); g.objects = { o }
    return step(g, 0.001)
  end
  eq(has(grab(per - 10), "stamp"), nil)
  local st = has(grab(20), "stamp"); ok(st); eq(st.stamps, 1)
  eq(has(grab(5), "stamp"), nil, "only when a new one is reached")
  ok(has(grab(40), "best"), "past the best")
  eq(has(grab(40), "best"), nil, "told once a run")
  g.points = per - 20 -- a hit can take the points down; the next stamp is told only past the run's peak
  eq(has(grab(5), "stamp"), nil)
end)

-- Ports pondgame/lib/machine.test.ts against lua/pondgame.lua (the same mulberry32 rolls, via LuaJIT's bit).
local G = require "lua.pondgame"
local bit = require "bit"

local function imul(a, b)
  local ah, al = bit.rshift(a, 16), bit.band(a, 0xffff)
  local bh, bl = bit.rshift(b, 16), bit.band(b, 0xffff)
  return bit.tobit(al * bl + bit.lshift(bit.tobit(ah * bl + al * bh), 16))
end
local function u32(x) return x % 4294967296 end

local function seeded(seed)
  local state = seed
  return function()
    state = u32(state + 0x6d2b79f5)
    local t = bit.tobit(state)
    t = imul(bit.bxor(t, bit.rshift(t, 15)), bit.bor(t, 1))
    t = bit.bxor(t, bit.tobit(t + imul(bit.bxor(t, bit.rshift(t, 7)), bit.bor(t, 61))))
    return u32(bit.bxor(t, bit.rshift(t, 14))) / 4294967296
  end
end

local function play_reel(fight, o)
  o = o or {}
  local random = seeded(o.seed or 7)
  local easy = o.easy or false
  local reel = G.new_reel(fight, o.treasure, true, random)
  local seconds, dt, limit = 0, 1 / 60, o.seconds or 30
  while not reel.outcome and seconds < limit do
    local high = reel.run_active and 0.58 or G.safe_band(easy).high - 0.03
    reel = G.step_reel(reel, reel.tension < high, easy, dt, random)
    seconds = seconds + dt
  end
  return reel, seconds
end

local function cast(arm, roll)
  return G.arm(G.release_cast(G.start_charge(G.new())), arm, function() return roll end)
end

test("pondgame: the charge meter sweeps 0 -> 1 -> 0 on a 1.4s period", function()
  near(G.charge_power(0), 0); near(G.charge_power(0.7), 1); near(G.charge_power(1.4), 0); near(G.charge_power(1.75), 0.5)
  local s = G.tick_charge(G.start_charge(G.new("shrimp")), 0.6)
  ok(s.power > 0.8 and s.power < 0.9)
  local c = G.release_cast(s)
  eq(c.phase, "flying"); eq(c.perfect_cast, true)
end)

test("pondgame: a release outside the sweet zone is not perfect and lands nearer", function()
  local short = G.release_cast(G.tick_charge(G.start_charge(G.new()), 0.2))
  eq(short.perfect_cast, false)
  ok(short.landing.x < G.landing_for_power(0.85).x)
  local full = G.release_cast(G.tick_charge(G.start_charge(G.new()), 0.68))
  eq(full.perfect_cast, false)
  ok(full.power > G.SWEET_HIGH)
  ok(full.landing.x < G.landing_for_power(G.SWEET_HIGH).x)
end)

test("pondgame: nibbles come 0.5-1.1s apart and a tap during one spooks the fish", function()
  for _, roll in ipairs({ 0, 0.5, 0.999 }) do
    local s = cast({ shadow = "small", nibbles = 2, fight = 1, treasure = false }, roll)
    local gap = s.nibble_in
    ok(gap >= 0.5 and gap <= 1.1)
    s = G.tick(s, G.FLIGHT_SECONDS + 0.01)
    eq(s.phase, "waiting")
    s = G.tick(s, gap)
    eq(s.nibble_active, true)
    local t = G.tap(s)
    eq(t.phase, "lost"); eq(t.lost_reason, "spooked")
  end
  local s = cast({ shadow = "big", nibbles = 1, fight = 2, treasure = false }, 0)
  s = G.tick(G.tick(s, G.FLIGHT_SECONDS + 0.01), 0.6)
  eq(s.nibble_active, true)
  s = G.tick(s, G.NIBBLE_SECONDS + 0.01)
  eq(s.nibble_active, false); eq(s.nibbles_left, 0); ok(s.bite_in > 0)
end)

test("pondgame: perfect hook inside 250ms, a late hook, and a missed bite", function()
  local s = G.tick(G.tick(cast({ shadow = "huge", nibbles = 0, fight = 3, treasure = true }, 0), G.FLIGHT_SECONDS + 0.01), 0.9)
  eq(s.phase, "bite")
  local h = G.tap(s)
  eq(h.phase, "reeling"); eq(h.perfect_hook, true); eq(h.reel.progress, 0.2)
  local l = G.tick(G.tick(G.tick(cast({ shadow = "small", nibbles = 0, fight = 0 }, 0), G.FLIGHT_SECONDS + 0.01), 0.9), 0.3)
  local late = G.tap(l)
  eq(late.perfect_hook, false); eq(late.reel.progress, 0.12)
  local m = G.tick(G.tick(G.tick(cast({ shadow = "small", nibbles = 0, fight = 0 }, 0), G.FLIGHT_SECONDS + 0.01), 0.9), G.BITE_WINDOW + 0.01)
  eq(m.phase, "lost"); eq(m.lost_reason, "missed")
end)

test("pondgame: fight 0 lands in about 2-3 seconds", function()
  local reel, seconds = play_reel(0, { seed = 11 })
  eq(reel.outcome, "landed")
  ok(seconds >= 1.8 and seconds <= 3.4, seconds)
end)

test("pondgame: holding forever snaps, slack after the grace escapes", function()
  local r = seeded(5)
  local reel = G.new_reel(0, false, false, r)
  for _ = 1, 300 do if reel.outcome then break end reel = G.step_reel(reel, true, false, 1 / 60, r) end
  eq(reel.outcome, "snapped"); eq(reel.tension, 1)
  local slack = G.new_reel(0, false, false, r)
  for _ = 1, 300 do if slack.outcome then break end slack = G.step_reel(slack, false, false, 1 / 60, r) end
  eq(slack.outcome, "escaped"); ok(slack.elapsed > G.REEL_GRACE_SECONDS); eq(slack.progress, 0)
end)

test("pondgame: fight 3 makes 4-6 runs, takes longer, and can be landed", function()
  local _, common = play_reel(0, { seed = 4 })
  local reel, seconds = play_reel(3, { seed = 4, seconds = 40 })
  eq(reel.outcome, "landed")
  ok(reel.run_count >= 4 and reel.run_count <= 6)
  ok(seconds > common)
  eq(reel.late_tell, "gold")
end)

test("pondgame: the easy reel widens the band and tames runs", function()
  local _, eager = play_reel(3, { seed = 9, seconds = 40 })
  local reel, easy = play_reel(3, { seed = 9, seconds = 40, easy = true })
  eq(reel.outcome, "landed")
  ok(easy <= eager, easy .. " vs " .. eager)
end)

test("pondgame: treasure needs 1.5s inside the gold band", function()
  local r = seeded(13)
  local reel = G.new_reel(0, true, true, r)
  reel.progress, reel.treasure_revealed = 0.1, true
  local seconds = 0
  while not reel.treasure_grabbed and seconds < 2 do
    reel = G.step_reel(reel, reel.tension < 0.53, false, 1 / 60, r)
    seconds = seconds + 1 / 60
  end
  eq(reel.treasure_grabbed, true)
  ok(seconds >= 1.5 and seconds < 1.7, seconds)
  eq(reel.treasure_held, 1.5)
end)

test("pondgame: late tells only in the last 20%, scaled with the fight", function()
  local r = seeded(17)
  for _, fight in ipairs({ 0, 1, 2, 3 }) do
    local reel = G.new_reel(fight, false, true, r)
    reel.progress, reel.tension = 0.79, 0.5
    reel = G.step_reel(reel, false, false, 0.001, r)
    eq(reel.late_tell, "none")
    reel.progress, reel.tension = 0.81, 0.5
    reel = G.step_reel(reel, false, false, 0.001, r)
    eq(reel.late_tell, fight >= 3 and "gold" or (fight == 2 and "blue" or "none"))
  end
end)


test("pondgame: a release throws at once and the reply arms the waiting line", function()
  local s = G.release_cast(G.start_charge(G.new()))
  eq(s.phase, "flying") -- the web applies releaseCast before awaiting /api/pond/cast
  s = G.tick(s, G.FLIGHT_SECONDS + 0.01)
  eq(s.phase, "waiting"); eq(s.armed, false)
  -- A second tap while the reply is pending must not reset or cancel the cast.
  eq(G.tap(s), s)
  s = G.arm(s, { shadow = "big", nibbles = 1, fight = 1, treasure = false }, function() return 0 end)
  eq(s.armed, true); ok(s.nibble_in > 0)
end)

test("pondgame: a player can follow the release cue with a 300ms reaction time", function()
  local P = require "lua.pondthumb"
  for _, easy in ipairs({ false, true }) do
    for fight = 0, 3 do
      for seed = 1, 12 do
        local random = seeded(seed)
        local reel = G.new_reel(fight, true, false, random)
        local s = { phase = "reeling", reel = reel }
        local hold, delay, dt = false, 0.3, 1 / 60
        for _ = 1, 1500 do
          local cue = P.balance(s, easy, hold)
          if cue.warning == hold then
            delay = delay - dt
            if delay <= 0 then hold, delay = not hold, 0.3 end
          else
            delay = 0.3
          end
          reel = G.step_reel(reel, hold, easy, dt, random)
          s.reel = reel
          if reel.outcome then break end
        end
        eq(reel.outcome, "landed", ("fight %d seed %d easy %s"):format(fight, seed, tostring(easy)))
      end
    end
  end
end)

test("pondgame: easing a tight line keeps progress, slack loses it", function()
  local reel = G.new_reel(1, false, false, seeded(11))
  reel.progress, reel.tension, reel.run_active, reel.run_remaining = 0.5, 0.8, true, 1
  local eased = G.step_reel(reel, false, false, 0.3, seeded(11))
  ok(eased.tension < reel.tension)
  eq(eased.progress, reel.progress)
  local slack = G.step_reel(eased, false, false, 0.35, seeded(11))
  ok(slack.progress < eased.progress)
end)

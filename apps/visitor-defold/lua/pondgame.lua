-- Ports apps/web/src/features/pondgame/lib/machine.ts: the fishing view's pure state machines (charge,
-- cast, nibbles and bite, the reel). Each step returns a new state table and leaves the old one alone,
-- as the TS does, so a caller can compare before and after. random() is math.random unless given.
local M = {}

M.CHARGE_PERIOD = 1.4
M.SWEET_LOW, M.SWEET_HIGH = 0.78, 0.92
M.FLIGHT_SECONDS = 0.45
M.NIBBLE_SECONDS = 0.26
M.BITE_WINDOW = 1.25
M.REEL_GRACE_SECONDS = 2.5
M.PERFECT_HOOK_WINDOW = 0.25
M.TREASURE_HOLD_SECONDS = 1.5
M.TAP_CAST_SECONDS = 0.2
M.DANGER_TENSION = 0.85
M.GOLD_BAND = { low = 0.46, high = 0.59 }

local function with(t, changes)
  local out = {}
  for k, v in pairs(t) do out[k] = v end
  for k, v in pairs(changes or {}) do out[k] = v end
  return out
end
local function clamp(v, lo, hi) return math.max(lo, math.min(hi, v)) end
local function round(v) return math.floor(v + 0.5) end

function M.safe_band(easy)
  if easy then return { low = 0.24, high = 0.84 } end
  return { low = 0.32, high = 0.72 }
end

function M.new(bait)
  return { phase = "idle", bait = bait or "worm", elapsed = 0, charge_time = 0, power = 0, perfect_cast = false,
    landing = { x = 0.5, y = 0.81 }, shadow = nil, armed = false, wait_elapsed = 0, nibbles_left = 0, nibble_in = 0,
    nibble_active = false, nibble_elapsed = 0, bite_in = 0, bite_elapsed = 0, perfect_hook = false, fight = 0,
    treasure = false, reel = nil, lost_reason = nil }
end

function M.start_charge(s)
  if s.phase ~= "idle" then return s end
  return with(M.new(s.bait), { phase = "charging" })
end

-- The meter sweeps 0 -> 1 -> 0 once every CHARGE_PERIOD seconds.
function M.charge_power(t)
  local p = M.CHARGE_PERIOD
  local cycle = ((t % p) + p) % p
  local half = p / 2
  return cycle <= half and cycle / half or (p - cycle) / half
end

function M.tick_charge(s, dt)
  if s.phase ~= "charging" or not (dt > 0) then return s end
  local t = s.charge_time + dt
  return with(s, { charge_time = t, power = M.charge_power(t) })
end

function M.is_perfect_power(p) return p >= M.SWEET_LOW and p <= M.SWEET_HIGH end

-- Overcharging plops the bobber short again; the deepest cast stops short of the lily pad.
function M.landing_for_power(power)
  local c = clamp(power, 0, 1)
  local reach = c <= M.SWEET_HIGH and c or M.SWEET_HIGH - (c - M.SWEET_HIGH) * 1.4
  return { x = 0.34 + reach * 0.25, y = 0.835 - reach * 0.055 }
end

function M.release_cast(s)
  if s.phase ~= "charging" then return s end
  return with(s, { phase = "flying", elapsed = 0, perfect_cast = M.is_perfect_power(s.power), landing = M.landing_for_power(s.power) })
end

local function wait_gap(r) return 0.5 + clamp(r(), 0, 1) * 0.6 end
local function bite_gap(r) return 0.8 + clamp(r(), 0, 1) * 0.9 end

local function schedule(s, r)
  if s.nibbles_left > 0 then return with(s, { nibble_in = wait_gap(r), bite_in = 0 }) end
  return with(s, { nibble_in = 0, bite_in = bite_gap(r) })
end

-- arm: the cast reply's { shadow, nibbles, fight, treasure }.
function M.arm(s, arm, random)
  local armed = with(s, { armed = true, shadow = arm.shadow, nibbles_left = clamp(round(arm.nibbles), 0, 3),
    fight = clamp(round(arm.fight), 0, 3), treasure = arm.treasure and true or false, nibble_active = false, nibble_elapsed = 0 })
  return schedule(armed, random or math.random)
end

local function lost(s, reason) return with(s, { phase = "lost", lost_reason = reason, reel = false }) end

function M.new_reel(fight, treasure, perfect_hook, random)
  local r = random or math.random
  local f = clamp(round(fight), 0, 3)
  local runs = 0
  if f == 1 then runs = r() < 0.5 and 2 or 1 end
  if f == 2 then runs = r() < 0.5 and 3 or 2 end
  if f == 3 then runs = 4 + math.floor(clamp(r(), 0, 0.999999) * 3) end
  local run_in = math.huge
  if runs > 0 then run_in = f == 3 and 0.7 + r() * 0.8 or 1.1 + r() * 1.1 end
  return { progress = perfect_hook and 0.2 or 0.12, tension = perfect_hook and 0.5 or 0.44, elapsed = 0, holding = false,
    fight = f, run_active = false, run_remaining = 0, run_in = run_in, run_direction = r() < 0.5 and -1 or 1,
    run_count = runs, runs_left = runs, puff_in = 0.3 + r() * 0.5, treasure = treasure and true or false,
    treasure_revealed = false, treasure_held = 0, treasure_grabbed = false, late_tell = "none", outcome = nil }
end

function M.tap(s, random)
  if s.phase == "waiting" and s.armed and s.nibble_active then return lost(s, "spooked") end
  if s.phase == "bite" then
    local perfect = s.bite_elapsed <= M.PERFECT_HOOK_WINDOW
    return with(s, { phase = "reeling", perfect_hook = perfect, reel = M.new_reel(s.fight, s.treasure, perfect, random) })
  end
  return s
end

function M.tick(s, dt, random)
  local r = random or math.random
  if not (dt > 0) then return s end
  if s.phase == "bite" then
    local e = s.bite_elapsed + dt
    if e >= M.BITE_WINDOW then return lost(s, "missed") end
    return with(s, { bite_elapsed = e })
  end
  if s.phase == "flying" then
    local e = s.elapsed + dt
    if e < M.FLIGHT_SECONDS then return with(s, { elapsed = e }) end
    return with(s, { phase = "waiting", elapsed = 0, wait_elapsed = 0 })
  end
  if s.phase ~= "waiting" or not s.armed then return s end
  local n = with(s, { wait_elapsed = s.wait_elapsed + dt })
  if n.nibble_active then
    local e = n.nibble_elapsed + dt
    if e < M.NIBBLE_SECONDS then return with(n, { nibble_elapsed = e }) end
    return schedule(with(n, { nibble_active = false, nibble_elapsed = 0 }), r)
  end
  if n.nibbles_left > 0 then
    local nin = n.nibble_in - dt
    if nin > 0 then return with(n, { nibble_in = nin }) end
    return with(n, { nibble_active = true, nibble_elapsed = 0, nibbles_left = n.nibbles_left - 1, nibble_in = 0 })
  end
  local bin = n.bite_in - dt
  if bin > 0 then return with(n, { bite_in = bin }) end
  return with(n, { phase = "bite", bite_in = 0, bite_elapsed = 0 })
end

local PROGRESS_RATE = { [0] = 0.45, 0.36, 0.32, 0.3 }

function M.step_reel(reel, holding, easy, dt, random)
  local r = random or math.random
  if reel.outcome or not (dt > 0) then return reel end
  local band = M.safe_band(easy)
  local run_scale = easy and 0.65 or 1
  local n = with(reel, { elapsed = reel.elapsed + dt, holding = holding })

  if n.run_active then
    local rem = n.run_remaining - dt
    if rem <= 0 then
      n.run_active, n.run_remaining = false, 0
      if n.runs_left > 0 then n.run_in = n.fight == 3 and 0.55 + r() * 0.8 or 0.9 + r() * 0.9 end
    else
      n.run_remaining = rem
    end
  elseif n.runs_left > 0 and n.progress > 0.08 and n.progress < 0.92 then
    local rin = n.run_in - dt
    if rin <= 0 then
      local duration = n.fight == 3 and 0.55 + r() * 0.75 or 0.75 + r() * 0.75
      n.run_active, n.run_remaining, n.run_in, n.runs_left = true, duration, 0, n.runs_left - 1
      n.run_direction = r() < 0.5 and -1 or 1
      n.puff_in = 0.25 + r() * 0.4
    else
      n.run_in = rin
    end
  end

  local tension = n.tension
  if holding then
    local rate = 0.4
    if n.run_active then rate = (1.15 + n.fight * 0.1) * run_scale end
    tension = tension + rate * dt
  else
    tension = tension - (n.run_active and 0.9 or 0.62) * dt
  end
  if n.run_active and n.fight >= 2 then
    local pin = n.puff_in - dt
    if pin <= 0 then
      tension = tension + (0.12 + n.fight * 0.03) * run_scale
      n.puff_in = 0.4 + r() * 0.5
    else
      n.puff_in = pin
    end
  end
  tension = clamp(tension, 0, 1.2)

  local progress = n.progress
  if holding then
    local rate = PROGRESS_RATE[n.fight]
    if n.run_active then rate = rate * 0.35 end
    if tension > band.high then rate = rate * 0.45 elseif tension < band.low then rate = rate * 0.5 end
    progress = progress + rate * dt
  else
    progress = progress - (n.run_active and 0.15 or 0.05) * dt
  end
  progress = clamp(progress, 0, 1)

  if n.treasure and not n.treasure_grabbed then
    if not n.treasure_revealed and progress >= 0.45 then n.treasure_revealed = true end
    if n.treasure_revealed and tension >= M.GOLD_BAND.low and tension <= M.GOLD_BAND.high then
      n.treasure_held = n.treasure_held + dt
      if n.treasure_held >= M.TREASURE_HOLD_SECONDS then
        n.treasure_held, n.treasure_grabbed = M.TREASURE_HOLD_SECONDS, true
      end
    end
  end

  n.late_tell = progress >= 0.8 and (n.fight >= 3 and "gold" or (n.fight == 2 and "blue" or "none")) or "none"
  local outcome = nil
  if tension >= 1 then outcome = "snapped"
  elseif progress >= 1 then outcome = "landed"
  elseif n.elapsed > M.REEL_GRACE_SECONDS and progress <= 0 then outcome = "escaped" end
  n.tension, n.progress, n.outcome = tension, progress, outcome
  if outcome == "snapped" then n.tension = 1 end
  if outcome == "landed" then n.progress = 1 end
  return n
end

-- Runs the reel one frame and advances the phase when it ends.
function M.step_reeling(s, holding, easy, dt, random)
  if s.phase ~= "reeling" or not s.reel then return s end
  local reel = M.step_reel(s.reel, holding, easy, dt, random)
  if reel.outcome == "landed" then return with(s, { phase = "landing", reel = reel }) end
  if reel.outcome == "snapped" then return lost(with(s, { reel = reel }), "snap") end
  if reel.outcome == "escaped" then return lost(with(s, { reel = reel }), "escaped") end
  return with(s, { reel = reel })
end

return M

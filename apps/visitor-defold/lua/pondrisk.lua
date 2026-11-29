-- The pond's risk layer and the net (pondgame/lib/risk.ts, net.ts): wager limits and copy, the hot-streak
-- and chain chips, the live-bait offer, and the net's drifting shadows with their scoop hit test. Pure.
local T = require "lua.pondtables"
local M = {}

M.WAGER_MIN, M.WAGER_MAX, M.WAGER_STEP, M.WAGER_DAILY_CAP = 5, 100, 5, 200
M.WAGER_TIERS = { "common", "uncommon", "rare", "legendary" }

local function whole(v) return type(v) == "number" and v == v and v ~= math.huge and v ~= -math.huge and math.max(0, math.floor(v)) or 0 end
local function round(x) return math.floor(x + 0.5) end

function M.wager_limits(pearls, wagered_today)
  local left = math.max(0, M.WAGER_DAILY_CAP - whole(wagered_today))
  local affordable = math.min(whole(pearls), M.WAGER_MAX, left)
  local max_stake = affordable < M.WAGER_MIN and 0 or math.floor(affordable / M.WAGER_STEP) * M.WAGER_STEP
  return { left_today = left, max_stake = max_stake }
end

function M.clamp_stake(stake, pearls, wagered_today)
  local max_stake = M.wager_limits(pearls, wagered_today).max_stake
  if max_stake < M.WAGER_MIN then return 0 end
  local stepped = round((type(stake) == "number" and stake or M.WAGER_MIN) / M.WAGER_STEP) * M.WAGER_STEP
  return math.max(M.WAGER_MIN, math.min(max_stake, stepped))
end

function M.step_stake(stake, direction, pearls, wagered_today)
  local max_stake = M.wager_limits(pearls, wagered_today).max_stake
  if max_stake < M.WAGER_MIN then return 0 end
  local nxt = M.clamp_stake(stake, pearls, wagered_today) + (direction < 0 and -M.WAGER_STEP or M.WAGER_STEP)
  return math.max(M.WAGER_MIN, math.min(max_stake, nxt))
end

function M.format_payout(multiplier)
  if type(multiplier) ~= "number" or multiplier <= 0 then return "—" end
  return ("×%.1f"):format(multiplier)
end

function M.format_percent(p)
  if type(p) ~= "number" or p <= 0 then return "—" end
  local percent = p * 100
  return (percent >= 0.1 and "%.1f%%" or "%.2f%%"):format(percent)
end

-- The server's odds (state.odds) as the picker's rows, in tier order.
function M.wager_rows(odds)
  if type(odds) ~= "table" then return {} end
  local rows = {}
  for i, tier in ipairs(M.WAGER_TIERS) do
    rows[i] = { tier = tier, label = T.TIER_LABEL[tier], probability = type(odds.tiers) == "table" and odds.tiers[tier] or 0,
      payout = type(odds.payouts) == "table" and odds.payouts[tier] or 0 }
  end
  return rows
end

function M.format_multiplier(m)
  if m == math.floor(m) then return tostring(m) end
  return tostring(round(m * 100) / 100)
end

-- The hot-streak chip: nil below a streak of 2.
function M.streak_chip(streak)
  if type(streak) ~= "number" or streak < 2 then return nil end
  local multiplier = T.streak_multiplier(math.floor(streak))
  if streak >= 5 then return { tier = 4, multiplier = multiplier, hint = "Max streak" } end
  local nxt = T.streak_multiplier(math.floor(streak) + 1)
  return { tier = math.max(1, math.min(3, math.floor(streak) - 1)), multiplier = multiplier, next = nxt,
    hint = "1 more → ×" .. M.format_multiplier(nxt) }
end

-- The honest line under "Use as live bait".
function M.chain_offer(level, pot, catch_pearls)
  local next_level = math.min(2, math.max(1, level + 1))
  local rare, payout = next_level >= 2 and "×3" or "×2", next_level >= 2 and "×2" or "×1.5"
  local total = math.max(0, pot) + math.max(0, catch_pearls)
  local pearls = total == 1 and "1 pearl" or (total .. " pearls")
  return { next_level = next_level, rare_odds = rare, payout = payout, pot = total,
    line = ("Live bait gives rare odds %s on your next cast. Your %s ride along: land it for %s, lose it and they swim off."):format(rare, pearls, payout) }
end

function M.miss_label(stake) return ("Missed the call (−%d)"):format(stake) end

-- The net (net.ts): world fractions; times in seconds.
M.SCOOP_SPOT = { x = 0.302, y = 0.802 }
M.SCOOP_REACH = { x = 0.04, y = 0.022 }
M.NET_COOLDOWN = 2.5
M.NET_DIP = 0.26
M.NET_SHADOWS = {
  { id = 0, span = 0.085, period = 15, phase = 0.2, y_offset = -0.006, size = "small" },
  { id = 1, span = 0.105, period = 18, phase = 2.1, y_offset = 0.006, size = "tiny" },
  { id = 2, span = 0.07, period = 21, phase = 4.4, y_offset = 0.001, size = "small" },
}

function M.net_shadow_point(spec, seconds)
  local sway = math.sin(seconds / spec.period * math.pi * 2 + spec.phase)
  local bob = math.sin(seconds / (spec.period * 0.6) * math.pi * 2 + spec.phase * 1.7)
  return { x = M.SCOOP_SPOT.x + sway * spec.span, y = M.SCOOP_SPOT.y + spec.y_offset + bob * 0.0025 }
end

function M.net_shadow_hits(p)
  return math.abs(p.x - M.SCOOP_SPOT.x) <= M.SCOOP_REACH.x and math.abs(p.y - M.SCOOP_SPOT.y) <= M.SCOOP_REACH.y
end

-- Which shadow is under the net (the nearest when two overlap), or nil.
function M.scoop_hit(seconds)
  local best, best_d
  for _, spec in ipairs(M.NET_SHADOWS) do
    local p = M.net_shadow_point(spec, seconds)
    if M.net_shadow_hits(p) then
      local d = ((p.x - M.SCOOP_SPOT.x) / M.SCOOP_REACH.x) ^ 2 + ((p.y - M.SCOOP_SPOT.y) / M.SCOOP_REACH.y) ^ 2
      if not best_d or d < best_d then best, best_d = spec.id, d end
    end
  end
  return best
end

return M

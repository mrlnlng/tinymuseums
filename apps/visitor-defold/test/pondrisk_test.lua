-- lua/pondrisk.lua against pondgame/lib/risk.test.ts and net.test.ts.
local R = require "lua.pondrisk"

test("pondrisk: wager limits respect purse, max stake and the daily cap", function()
  local function lim(p, w) local l = R.wager_limits(p, w) return l.left_today .. "/" .. l.max_stake end
  eq(lim(155, 45), "155/100"); eq(lim(12, 0), "200/10"); eq(lim(500, 198), "2/0"); eq(lim(500, 195), "5/5"); eq(lim(3, 0), "200/0")
end)

test("pondrisk: wager stakes snap to 5 and stay within the limits", function()
  eq(R.clamp_stake(37, 100, 0), 35); eq(R.clamp_stake(120, 100, 0), 100); eq(R.clamp_stake(3, 100, 0), 5)
  eq(R.clamp_stake(50, 8, 0), 5); eq(R.clamp_stake(50, 4, 0), 0)
  eq(R.step_stake(100, 1, 100, 0), 100); eq(R.step_stake(5, -1, 100, 0), 5)
  eq(R.step_stake(20, 1, 22, 0), 20); eq(R.step_stake(20, 1, 25, 0), 25)
end)

test("pondrisk: payout and probability formatting", function()
  eq(R.format_payout(30), "×30.0"); eq(R.format_payout(3.6), "×3.6"); eq(R.format_payout(0), "—")
  eq(R.format_percent(0.03), "3.0%"); eq(R.format_percent(0.135), "13.5%"); eq(R.format_percent(0.0004), "0.04%")
  eq(R.format_percent(0), "—")
end)

test("pondrisk: wager rows keep the tier order and the server's odds", function()
  local rows = R.wager_rows({ tiers = { common = 0.55, uncommon = 0.28, rare = 0.14, legendary = 0.03 },
    payouts = { common = 1.6, uncommon = 3.2, rare = 6.4, legendary = 30 } })
  eq(rows[1].label .. rows[2].label .. rows[3].label .. rows[4].label, "CommonUncommonRareLegendary")
  eq(rows[4].probability, 0.03); eq(rows[4].payout, 30); eq(#R.wager_rows(nil), 0)
end)

test("pondrisk: the streak chip grows by tier and hints at the next multiplier", function()
  eq(R.streak_chip(1), nil)
  local c = R.streak_chip(2); eq(c.tier, 1); eq(c.multiplier, 1.25); eq(c.hint, "1 more → ×1.5")
  c = R.streak_chip(3); eq(c.tier, 2); eq(c.hint, "1 more → ×2")
  c = R.streak_chip(4); eq(c.tier, 3); eq(c.multiplier, 2); eq(c.hint, "1 more → ×3")
  c = R.streak_chip(9); eq(c.tier, 4); eq(c.multiplier, 3); eq(c.hint, "Max streak")
end)

test("pondrisk: the chain offer and the missed call", function()
  local first = R.chain_offer(0, 0, 12)
  eq(first.next_level, 1); eq(first.rare_odds, "×2"); eq(first.payout, "×1.5"); eq(first.pot, 12)
  ok(first.line:find("rare odds ×2", 1, true) and first.line:find("12 pearls", 1, true), first.line)
  local second = R.chain_offer(1, 24, 8)
  eq(second.next_level, 2); eq(second.rare_odds, "×3"); eq(second.payout, "×2"); eq(second.pot, 32)
  ok(R.chain_offer(0, 0, 1).line:find("1 pearl ride along", 1, true))
  eq(R.miss_label(20), "Missed the call (−20)")
end)

test("pondrisk: a shadow over the scoop spot is a hit and one outside it is not", function()
  local s, r = R.SCOOP_SPOT, R.SCOOP_REACH
  ok(R.net_shadow_hits(s)); ok(R.net_shadow_hits({ x = s.x + r.x - 0.001, y = s.y }))
  ok(not R.net_shadow_hits({ x = s.x + r.x + 0.001, y = s.y })); ok(not R.net_shadow_hits({ x = s.x, y = s.y + r.y + 0.001 }))
end)

test("pondrisk: the net shadows drift across the spot; the first is catchable at once", function()
  for _, spec in ipairs(R.NET_SHADOWS) do
    local hit = false
    for step = 0, 1000 do
      if math.abs(R.net_shadow_point(spec, step / 1000 * spec.period).x - R.SCOOP_SPOT.x) <= 0.002 then hit = true end
    end
    ok(hit, "shadow " .. spec.id .. " passes the spot")
  end
  eq(R.scoop_hit(0), 0); eq(R.NET_COOLDOWN, 2.5)
end)

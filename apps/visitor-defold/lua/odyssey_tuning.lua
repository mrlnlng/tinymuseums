-- The Odyssey Dash's endless-run numbers, in one place. The artist's game_config.json (lua/odyssey_data.lua)
-- still sets the boat, the lanes, the hazards' slowdowns and how often things spawn; this file holds what the
-- endless run added on top of it. Change a number here and every rule, the HUD and the cards follow.
--
-- Times are seconds of the run (the get-ready pause and the intro do not count). Sizes are design px of the
-- 4804x2023 sea scene, like everything in lua/odyssey_data.lua.
return {
  -- The boat speeds up by `step` of the artist's base speed every `every_s`, up to `max` times it.
  speed = { every_s = 20, step = 0.1, max = 2 },

  -- The score multiplier for what is collected: +`step` every `every_s` the boat stays afloat, up to `max`.
  -- Hits never lower it; it only comes from staying alive.
  multiplier = { every_s = 30, step = 0.25, max = 3 },

  -- What a pickup spawn (config.spawning.star_every_s) puts on the water, picked by weight. `points` is before
  -- the multiplier. The star uses the artist's five star drawings; the rest are placeholders until art comes
  -- (tools/odyssey-placeholders.py draws them).
  loot = {
    { id = "star", points = 10, weight = 62 },
    { id = "shell", art = "loot_shell", points = 20, weight = 20, w = 230, h = 196 },
    { id = "pearl", art = "loot_pearl", points = 40, weight = 10, w = 250, h = 250 },
    { id = "gem", art = "loot_gem", points = 75, weight = 6, w = 300, h = 300 },
    { id = "chest", art = "loot_chest", points = 150, weight = 2, w = 430, h = 350 },
  },

  -- Points lost for running into an obstacle (never below zero). The big one also costs a life ring; during the
  -- blink after a ring is lost the boat cannot be hit, so it loses nothing then.
  penalty = { minor_obstacle = 25, big_obstacle = 100 },

  -- A dodge at the last moment: changing out of a lane less than `window_s` before its obstacle would have hit
  -- scores `points` (before the multiplier). It rewards steering well, not luck.
  close_call = { window_s = 0.5, points = { minor_obstacle = 15, big_obstacle = 30 } },

  -- Pickups in a row without running into anything: every `every` of them in a row scores `points_per` times
  -- the chain's length / `every` (25, 50, 75, ...), up to `max_points`, before the multiplier. Missing a pickup
  -- does not break the chain; only a hit does.
  chain = { every = 5, points_per = 25, max_points = 100 },

  -- At game over the run's points become stamps: one per `points_per_stamp`, at most `max_per_run`. They are
  -- claimed like the other computer games' stars ("game" in core economy/rules.ts), which caps all games
  -- together at 25 stamps a day. Dec 12: was 400 and 15, which paid one or two stamps for a typical run of under
  -- a minute (the owner found it too low). With 150, and the close-call and chain bonuses above, the same run
  -- pays about five (a simulated player: 2 to 8 for the middle half of runs, against 0 to 2 before), so the
  -- daily cap is reached after about five runs rather than in one long one.
  stamps = { points_per_stamp = 150, max_per_run = 20 },
}

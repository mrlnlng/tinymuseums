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

  -- At game over the run's points become stamps: one per `points_per_stamp`, at most `max_per_run`. They are
  -- claimed like the other computer games' stars ("game" in core economy/rules.ts), which caps all games
  -- together at 25 stamps a day.
  stamps = { points_per_stamp = 400, max_per_run = 15 },
}

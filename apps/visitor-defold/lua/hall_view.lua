-- What main/hall.script shares with the hall's other scripts each frame (main/hall_fx.script):
-- camera = { x, y, w, h } in world units; items = the lobby and what stands near the camera (a new table
-- whenever it changes); still = reduced motion.
return { camera = nil, items = nil, still = false }

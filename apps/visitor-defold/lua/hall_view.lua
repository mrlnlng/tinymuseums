-- What main/hall.script shares with the hall's other scripts each frame (main/hall_fx.script):
-- camera = { x, y, w, h } in world units; items = the lobby and what stands near the camera (a new table
-- whenever it changes); still = reduced motion; props, in_booth = what the visitor wears in the booth and whether they
-- are in it (lua/booth.lua); photo = the booth's picture being taken (main/gui/museum_camera.gui_script).
return { camera = nil, items = nil, still = false }

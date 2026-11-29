-- What a room tells presence about its own visitor and camera, written once a frame by the room's script
-- after it has moved them ([script] shared_state = 1 shares this table with main/presence/). A room joins
-- by adding /main/presence/presence.go to its collection, posting it "join" { room = <base> } and keeping
-- these current:
--   self   = { x, vx, facing (1 or -1), look = { kind, costume, bow }, top, sit, helm, cup }
--   camera = { x, y, height (the visible world's height) }
--   figure = { height, centerY, z } -- a character's size and footing in this room
-- presence.script adds visitors = { { pid, label, x, head (world y over their head), said, said_at } }
-- for the interface (presence.gui_script), and say(text) for its chat box.
return { self = nil, camera = nil, figure = nil, visitors = {} }

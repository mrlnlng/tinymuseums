-- What a room tells presence about its own visitor and camera, written once a frame by the room's script
-- after it has moved them ([script] shared_state = 1 shares this table with main/presence/). A room joins
-- by adding /main/presence/presence.go to its collection, posting it "join" { room = <base> } and keeping
-- these current:
--   self   = { x, vx, y, vy (floor units, only where the floor has two directions), facing (1 or -1), look = { kind, costume, bow }, top, sit, helm, cup,
--              jump (jumps so far), flip (the latest was the somersault, where the room draws it),
--              d (depth, 0..1, in a room or stretch that has it), props (worn in the hall's booth, lua/booth.lua) }
--   camera = { x, y, height (the visible world's height) }
--   figure = { height, centerY, z } -- standing geometry used to scale peers
--   avatar = { x, height, centerY, hidden } -- the local avatar's displayed pose for its label
--   covered = true while a full-screen close-up hides the room (optional)
-- presence.script adds visitors = { { pid, label, x, head (world y over their head), said, said_at } }
-- and the local visitor's own_name (and own_verified, the owner's badge) from their ticket for presence.gui_script, plus say(text) for chat.
-- A full-screen close-up disables the presence GUI, so its last strip frame would stay on the page;
-- publish the cover flag directly for the page's strip (html5 only, one call per change).
local data = { self = nil, camera = nil, figure = nil, visitors = {} }
return setmetatable({}, {
  __index = data,
  __newindex = function(_, k, v)
    data[k] = v
    if k == "covered" and html5 and html5.run then
      pcall(html5.run, ("window.__tmChatStripCovered=%s;''"):format(v == true and "true" or "false"))
    end
  end,
})

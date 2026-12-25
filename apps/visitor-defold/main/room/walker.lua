-- The visitor's rig in a room other than the hall, for a room script's `self` with a "bunny" game object, its
-- "#doll" collection factory and self.rig = Rig.state(...). main/doll.lua does the work.
local Rig = require "lua.rig"
local Doll = require "main.doll"
local M = {}

-- look: { kind, costume, bow, top, shoes }
function M.wear(self, look)
  self.doll = self.doll or Doll.new(msg.url("#doll"), { parent = msg.url("bunny") })
  Doll.wear(self.doll, look)
end

function M.pose(self, dt, t, b)
  local r, d = self.rig, self.doll
  Doll.update(d)
  if not (d.stand or d.next) then return end
  local w = Rig.walk_weight(r)
  if w > 0 then Doll.play(d, dt, "walk", r.phase > 0.5 and 1 - (1 - r.phase) * w or r.phase * w) else Doll.play(d, dt, "idle", nil, 0.1) end
  Doll.pose(d, dt, r, { x = t.x, y = go.get_position("bunny").y, height = b.height, z = b.z, floor = b.centerY - b.height / 2,
    shade = self.dimmed }) -- setOpacity fades the floor shadow too
end

-- The room's own light on the character, or clear while it is hidden.
function M.tint(self, tint) if self.doll then Doll.set_tint(self.doll, tint) end end

return M

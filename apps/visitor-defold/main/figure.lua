-- A dressed character in a room that is not the hall, as an object, so a room can stand more than one (the
-- atelier's visitor and its closet's figure, the pond's visitor and Marlow). main/doll.lua does the work.
-- The calling script's game object needs the collection factory "#doll", and calls every method from its own callbacks.
local Rig = require "lua.rig"
local Doll = require "main.doll"

local M = {}
M.__index = M
local OVAL = vmath.vector4(1, 0, 0, 0) -- clip_oval: the window's ellipse

-- look: { kind, costume, bow, top, shoes }; ready(figure) each time a body has come to stand.
function M.new(look, ready)
  local f = setmetatable({ rig = Rig.state("right") }, M)
  f.doll = Doll.new(msg.url("#doll"), { ready = function(d)
    f.kind = d.stand.kind
    if ready then ready(f) end
  end })
  f:wear(look)
  return f
end

-- The one standing stays as it is until the new look is all here.
function M:wear(look)
  self.look = look
  if look then Doll.wear(self.doll, look) end -- nil: nobody yet
end

-- For a figure that is not being posed (out of sight): its clothes keep up all the same.
function M:update() Doll.update(self.doll) end
function M:show(on) Doll.show(self.doll, on) end
function M:delete() Doll.delete(self.doll) end

-- o: { x, base (the foot line: hall centerY - height / 2), height, z, dt, moving, facing ("left"|"right"),
-- speed (0..1), jump (traversal jump_pose), rise, shadow = false for none }. clip: a window in framebuffer px
-- { x0, y0, x1, y1 } (a mirror's glass); oval: only the ellipse inside it (the atelier's oval glass); alpha: opacity.
function M:pose(o)
  local r, d = self.rig, self.doll
  Rig.step(r, o.dt, o.moving, o.facing, o.speed or 0, 1, o.jump)
  Doll.update(d)
  if not (d.stand or d.next) then return end
  Doll.play(d, o.dt, Rig.clip(r, o.dt, Doll.RIGS.bunny.clips)) -- every body's clips are laid out alike
  local a = o.alpha or 1
  Doll.set_tint(d, vmath.vector4(a, a, a, a), vmath.vector4(1, 1, 1, a))
  Doll.pose(d, o.dt, r, { x = o.x, y = o.base + (o.rise or 0) + o.height / 2, height = o.height, z = o.z, floor = o.base, feet = true,
    shade = o.shadow == false and 0 or a,
    over = 0.0001, -- a hair above a model mesh of the same order: the web paints attachments after the body
    glass = true, clip = o.clip and vmath.vector4(o.clip[1], o.clip[2], o.clip[3], o.clip[4]), oval = o.clip and o.oval and OVAL })
end

return M

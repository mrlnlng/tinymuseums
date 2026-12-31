-- Where each drawn NPC stands on the screen this frame, in CSS pixels from the canvas's top-left
-- (lua/screen.lua): main/npcs/npcs.script writes it while it draws, and the room's press handler reads
-- it before its own tap targets, so a tap on a face talks to them even over a door or a painting.
-- The hall gives its camera and world units, as that camera sees them (lua/hall_join.lua), instead, so nothing asks the page for its size every frame.
-- No Defold calls.
local M = {}

-- The current frame's faces: { id, x, y, w, h } with x/y the middle of the clickable body. A guide
-- drawn as a door's button is not listed: its own guide card already answers a tap.
M.faces = {}

local pool = {} -- the same tables every frame

-- cam: { x, y, w, h }, the view this frame draws, when the boxes are in its world units.
function M.begin(cam)
  M.cam = cam
  for i = #M.faces, 1, -1 do M.faces[i] = nil end
end

-- The body box, from the sprite's world centre and size: a little narrower than the cel, so the empty
-- margin around a standing figure does not take a tap meant for the door behind it. z: its draw order, in a
-- room where faces stand nearer and further.
function M.add(id, cx, cy, w, h, guide, z)
  if guide then return end
  local n = #M.faces + 1
  local f = pool[n] or {}
  pool[n], M.faces[n] = f, f
  f.id, f.x, f.y, f.w, f.h, f.z = id, cx, cy, w * 0.62, h * 0.98, z or 0
end

-- The same, from a Defold press's window pixels (screen_x/screen_y, y up) and the live screen.
function M.pick_screen(action, ww, wh, S)
  local x = action.screen_x * S.css_w / ww
  local y = S.css_h - action.screen_y * S.css_h / wh
  local c = M.cam
  if c then return M.pick(c.x + (action.screen_x / ww - 0.5) * c.w, c.y + (action.screen_y / wh - 0.5) * c.h), x, y end
  return M.pick(x, y), x, y
end

-- The topmost face under a point in the boxes' units, or nil. A later draw wins a tie.
function M.pick(x, y)
  local found
  for _, f in ipairs(M.faces) do
    if math.abs(x - f.x) <= f.w / 2 and math.abs(y - f.y) <= f.h / 2 and (not found or f.z >= found.z) then found = f end
  end
  return found and found.id or nil
end

return M

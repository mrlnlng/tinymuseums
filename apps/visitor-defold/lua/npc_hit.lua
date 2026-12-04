-- Where each drawn NPC stands on the screen this frame, in CSS pixels from the canvas's top-left
-- (lua/screen.lua): main/npcs/npcs.script writes it while it draws, and the room's press handler reads
-- it before its own tap targets, so a tap on a face talks to them even over a door or a painting.
-- No Defold calls.
local M = {}

-- The current frame's faces: { id, x, y, w, h } with x/y the middle of the clickable body. A guide
-- drawn as a door's button is not listed: its own guide card already answers a tap.
M.faces = {}

function M.begin() M.faces = {} end

-- The body box, from the sprite's world centre and size: a little narrower than the cel, so the empty
-- margin around a standing figure does not take a tap meant for the door behind it.
function M.add(id, cx, cy, w, h, guide)
  if guide then return end
  M.faces[#M.faces + 1] = { id = id, x = cx, y = cy, w = w * 0.62, h = h * 0.98 }
end

-- The same, from a Defold press's window pixels (screen_x/screen_y, y up) and the live screen.
function M.pick_screen(action, ww, wh, S)
  local x = action.screen_x * S.css_w / ww
  local y = S.css_h - action.screen_y * S.css_h / wh
  return M.pick(x, y), x, y
end

-- The topmost face under a CSS point, or nil. A later draw wins a tie (the nearer NPC is drawn later
-- in the cast order).
function M.pick(x, y)
  local found
  for _, f in ipairs(M.faces) do
    if math.abs(x - f.x) <= f.w / 2 and math.abs(y - f.y) <= f.h / 2 then found = f end
  end
  return found and found.id or nil
end

return M

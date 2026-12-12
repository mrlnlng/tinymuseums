-- Wally's three hidden winter things (docs/storyline/01 Quest Flow.md, letter 3): where they hide in
-- the Permanent Collection and the Costume Gallery, and how a room turns them into screen boxes.
-- Found ones stay found for this visit (the module lives as long as the game session). No Defold calls.
local M = {}

M.LABEL = { wreath = "winter wreath", star = "paper star", tree = "little tree" }

-- The galleries' world points, given the hall's first painting/plinth x. The hall's y values are the
-- wall and the plinth top; the atelier's tree stands on the gallery floor.
function M.hall_items(first_painting, first_plinth)
  return {
    { id = "wreath", x = (first_painting or 2.0) + 0.9, y = 2.35, w = 0.55, h = 0.55 },
    { id = "star", x = first_plinth or ((first_painting or 2.0) + 1.2), y = 0.45, w = 0.42, h = 0.42 },
  }
end
M.ATELIER = { { id = "tree", x = 3.4, y = 0.48, w = 0.58, h = 0.86 } }

-- Found this visit: id -> true. A new game session starts with none.
M.found = {}
function M.reset() M.found = {} end
function M.take(id) if M.found[id] then return false end M.found[id] = true; return true end

-- Screen CSS boxes for the still-hidden things, centred on each world point. S is Screen.live(),
-- cam the camera's world x/y and fh the camera frustum height.
function M.rects(items, S, cam, fh)
  local out = {}
  local ppu = (S.visible_h or S.css_h) / fh
  local W, H = S.visible_w or S.css_w, S.visible_h or S.css_h
  for _, item in ipairs(items or {}) do
    if not M.found[item.id] then
      local w, h = (item.w or 0.5) * ppu, (item.h or 0.5) * ppu
      local x = W / 2 + (item.x - cam.x) * ppu - w / 2
      local y = H / 2 - (item.y - cam.y) * ppu - h / 2
      out[#out + 1] = { id = item.id, x = x, y = y, w = w, h = h, world = item }
    end
  end
  return out
end

-- Whether main/gui/seasonal.gui_script places a frame's boxes: only a frame from the room whose items
-- it holds. A room change clears that room, so a room being left can't put its things back on screen.
function M.frame_counts(items_room, frame_room)
  return items_room ~= nil and frame_room == items_room
end

-- The first still-hidden thing under a CSS point, or nil.
function M.pick(rects, x, y)
  for _, r in ipairs(rects or {}) do
    if x >= r.x and x <= r.x + r.w and y >= r.y and y <= r.y + r.h then return r end
  end
  return nil
end

return M

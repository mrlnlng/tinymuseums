-- The broom's pure half: where a dust spot is drawn, which spots the character's feet sweep, which
-- off-screen arrows point at the nearest dust on each side, and the chip's words. No Defold calls, so
-- test/room_broom_test.lua can hold it to the server's dust model
-- (packages/core/src/rooms/work.ts) and the room's own geometry (lua/room.lua).
local COZY = require "lua.cozy_spec"
local Room = require "lua.room"

local M = {}

M.MAX_SPOTS = 6
-- Half the character's feet, so passing just beside a spot still counts as over it.
M.FEET = 0.08

-- Where the server's spot is drawn: center x, center y, width, height, picture, flip.
-- The server sends floor x and (for wall junk) the bottom edge; the room's own rules pin cobwebs to
-- a corner and sink floor dust, exactly as they do for saved messes.
function M.layout(spot, room_width)
  local spec = COZY.messes[spot.ref]
  local aspect = COZY.aspect[spot.ref]
  if not spec or not aspect then return nil end
  local w = spec.width
  local h = w / aspect
  local x, base, flip = spot.x or room_width / 2, COZY.floorY, spot.flip == true
  if spot.zone == "wall" then
    base = spot.y or (Room.CEILING - h)
    if spot.ref == "cobweb" then
      local left = x < room_width / 2
      x = left and w / 2 or room_width - w / 2
      base = Room.CEILING - h
      if spot.flip == nil then flip = not left end
    end
  elseif spot.ref == "dust" then
    base = COZY.floorY - 0.35 * h
  end
  x = math.max(w / 2, math.min(room_width - w / 2, x))
  return { image = "prop-" .. spot.ref, x = x, y = base + h / 2, w = w, h = h, flip = flip }
end

-- The broom and dustpan lean just inside the door together. The owner's drawing is 507x615; the
-- single brush (`prop-broom`, 286x612) is what the character carries. When the broom is in hand the
-- dustpan keeps the spot as the tap target.
M.STAND = { x = 2.25, h = 1.116, aspect = 507 / 615 }
M.DUSTPAN = { x0 = 252 / 507, x1 = 1, aspect = 255 / 615 }
function M.broom_layout(holding)
  local h = M.STAND.h
  local w = h * M.STAND.aspect
  if holding then
    local left = M.STAND.x - w / 2
    local pw = w * (M.DUSTPAN.x1 - M.DUSTPAN.x0)
    local px = left + w * (M.DUSTPAN.x0 + M.DUSTPAN.x1) / 2
    return { image = "broom-dustpan", x = px, y = COZY.floorY + h / 2 - 0.02, w = pw, h = h }
  end
  return { image = "broom-stand", x = M.STAND.x, y = COZY.floorY + h / 2 - 0.02, w = w, h = h }
end

-- A pointer hit with a generous pad, so a small child's tap reaches a 2–3 cm spot.
function M.hit(box, x, y, pad)
  pad = pad or 0
  return math.abs(x - box.x) <= box.w / 2 + pad and math.abs(y - box.y) <= box.h / 2 + pad
end

-- A round arrow target: its disc in world units.
function M.disc_hit(cx, cy, radius, x, y)
  local dx, dy = x - cx, y - cy
  return dx * dx + dy * dy <= radius * radius
end

-- Does a spot's floor footprint reach the character's feet at `feet_x`? Wall dust is judged by the
-- same x extent, so a cobweb in the corner is swept by walking under it.
function M.underfoot(spot, feet_x, room_width)
  local layout = M.layout(spot, room_width)
  if not layout then return false end
  return math.abs(feet_x - layout.x) <= layout.w / 2 + M.FEET
end

-- The nearest dust wholly off the left and the right of the camera's window. A spot whose center is
-- still visible has no arrow: the player can see it and walk to it.
function M.arrow_targets(spots, cam_x, view_width, room_width)
  local left_edge, right_edge = cam_x - view_width / 2, cam_x + view_width / 2
  local left, right, left_x, right_x
  for _, spot in ipairs(spots or {}) do
    local layout = M.layout(spot, room_width)
    if layout then
      if layout.x < left_edge and (not left or layout.x > left_x) then
        left, left_x = spot, layout.x
      elseif layout.x > right_edge and (not right or layout.x < right_x) then
        right, right_x = spot, layout.x
      end
    end
  end
  return left, right
end

function M.spots_label(left)
  if left <= 0 then return "All clean!" end
  return left == 1 and "1 spot left" or (left .. " spots left")
end

function M.count(spots)
  local n = 0
  for _ in ipairs(spots or {}) do n = n + 1 end
  return n
end

-- What one pointer event does in play mode. `kind` is "press", "drag", "release" or "hold";
-- `holding` is true from the broom tap until it is put back. Returns "toggle" (pick up or put back),
-- "click" (a visitor's tap on the stand), "arrow" (walk to that side's dust) or "pass" (the room
-- keeps the pointer and walks as usual).
function M.pointer(kind, holding, can, on_broom, on_arrow)
  if kind ~= "press" then return "pass" end
  if on_broom then return can and "toggle" or "click" end
  if on_arrow and holding and can then return "arrow" end
  return "pass"
end

-- The broom's glint: a slow gold breath, brighter while it is being carried.
function M.glint(clock, holding, dust)
  if not dust then return 0 end
  local wave = 0.5 - 0.5 * math.cos((clock or 0) / (holding and 0.7 or 1.8) * 2 * math.pi)
  return 0.25 + 0.55 * wave
end

-- The sparkle wave: a ring of stars that spreads out from the last spot and fades.
M.WAVE_SECONDS = 1.4
function M.wave(clock, origin, room_width)
  local t = math.max(0, math.min(1, (clock or 0) / M.WAVE_SECONDS))
  local out = {}
  local radius = 0.3 + t * math.min(4.2, (room_width or 12) * 0.45)
  for i = 1, 14 do
    local angle = (i / 14) * math.pi * 2 + 0.3
    local reach = radius * (0.75 + 0.25 * ((i * 7) % 10) / 10)
    out[i] = {
      x = (origin and origin.x or 0) + math.cos(angle) * reach,
      y = (origin and origin.y or 0) + math.sin(angle) * reach * 0.55 + t * 0.35,
      size = 0.09 + 0.05 * (1 - t),
      alpha = (1 - t) * (0.55 + 0.45 * math.sin(i)),
    }
  end
  return out
end

return M

-- The dust's pure half: where a dust spot is drawn, which off-screen arrows point at the nearest dust on
-- each side, what a tap does (the owner taps a spot to sweep it; there is no broom), and the chip's words. No Defold calls, so
-- test/room_broom_test.lua can hold it to the server's dust model
-- (packages/core/src/rooms/work.ts) and the room's own geometry (lua/room.lua).
local COZY = require "lua.cozy_spec"
local Room = require "lua.room"

local M = {}

M.MAX_SPOTS = 6
-- Where the server's spot is drawn: center x, center y, width, height, picture, flip.
-- Authored wall dust uses its bottom edge. Cobwebs without a height grow in the ceiling corners.
function M.layout(spot, room_width)
  local spec = COZY.messes[spot.ref]
  local aspect = COZY.aspect[spot.ref]
  if not spec or not aspect then return nil end
  local w = spec.width
  local h = w / aspect
  local x, base, flip = spot.x or room_width / 2, COZY.floorY, spot.flip == true
  if spot.zone == "wall" then
    base = math.min(spot.y or Room.CEILING - h, Room.CEILING - h)
    if spot.ref == "cobweb" and spot.y == nil then
      local left = x < room_width / 2
      x = left and w / 2 or room_width - w / 2
      base = Room.CEILING - h
      if spot.flip == nil then flip = not left end
    end
  elseif spot.ref == "dust" then
    base = COZY.floorY - (spot.id and spot.id:match("^dust%-%d+$") and 0.98 or 0.22) * h
  end
  x = math.max(w / 2, math.min(room_width - w / 2, x))
  return { image = "prop-" .. spot.ref, x = x, y = base + h / 2, w = w, h = h, flip = flip }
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

-- What one pointer event does in play mode. `can` is true for the room's owner. Returns "dust" (the owner
-- sweeps the spot under the tap), "arrow" (walk to that side's dust), "repair" (the owner taps wear that
-- needs the repair bench) or "pass" (the room keeps the pointer and walks as usual). A visitor's tap
-- on dust walks the room like any other tap.
function M.pointer(kind, can, on_dust, on_arrow, on_repair)
  if kind ~= "press" or not can then return "pass" end
  if on_dust then return "dust" end
  if on_arrow then return "arrow" end
  if on_repair then return "repair" end
  return "pass"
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

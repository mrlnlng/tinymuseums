-- The broom's pure half: where a dust spot is drawn, how many rubs it takes, the chip's words and
-- the cursor it wears while sweeping. No Defold calls, so test/room_broom_test.lua can hold it to the
-- server's dust model (packages/core/src/rooms/work.ts) and the room's own geometry (lua/room.lua).
local COZY = require "lua.cozy_spec"
local Room = require "lua.room"

local M = {}

M.MAX_SPOTS = 6
M.RUBS = { 2, 3 }

-- A 28 px bristle-head pointer, the owner's own broom: the mock turns the cursor into the broom.
M.CURSOR_IMAGE = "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"

function M.cursor_css()
  return "url(data:image/png;base64," .. M.CURSOR_IMAGE .. ") 4 4, pointer"
end

-- Two or three rubs, alternating so a room of six spots has both.
function M.rubs_for(index)
  return M.RUBS[((index - 1) % #M.RUBS) + 1]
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

-- Where the server's spot is drawn: center x, center y, width, height, picture, flip.
-- The server sends floor x and (for wall junk) the bottom edge; the room's own rules pin cobwebs to
-- a corner and sink floor dust, exactly as they do for saved messes.
function M.layout(spot, room_width)
  local spec = COZY.messes[spot.ref]
  local aspect = spec and COZY.aspect[spot.ref]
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

-- The broom leans just inside the door, clear of the door's own tap target: about 1.12 world units high.
M.BROOM = { x = 2.25, w = 0.92, h = 0.92 * 615 / 507 }
function M.broom_layout()
  local h = M.BROOM.h
  return { x = M.BROOM.x, y = COZY.floorY + h / 2 - 0.02, w = M.BROOM.w, h = h }
end

-- A pointer hit with a generous pad, so a small child's tap reaches a 2–3 cm spot.
function M.hit(box, x, y, pad)
  pad = pad or 0
  return math.abs(x - box.x) <= box.w / 2 + pad and math.abs(y - box.y) <= box.h / 2 + pad
end

-- What one pointer event does in play mode. `kind` is "press", "drag" or "release"; `sweeping` is
-- true from the broom tap until the brush stops. Returns "toggle" (start or stop), "click" (a
-- visitor's tap on the broom), "rub", "eat" (the room must not walk or pan) or "pass".
function M.pointer(kind, sweeping, can, on_broom, on_spot)
  if kind == "press" and on_broom then return can and "toggle" or "click" end
  if not (sweeping and can) then return "pass" end
  if on_spot and kind ~= "release" then return "rub" end
  return "eat"
end

-- The broom's glint: a slow gold breath, brighter while sweeping.
function M.glint(clock, sweeping, dust)
  if not dust then return 0 end
  local wave = 0.5 - 0.5 * math.cos((clock or 0) / (sweeping and 0.7 or 1.8) * 2 * math.pi)
  return 0.25 + 0.55 * wave
end

-- A spot shrinks with each rub; 1 -> 0.72 as it goes.
function M.spot_scale(left, total)
  if not total or total <= 0 then return 1 end
  return 0.72 + 0.28 * math.max(0, math.min(1, left / total))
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

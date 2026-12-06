-- The broom's pure half: where a dust spot is drawn, how many rubs it takes, the chip's words and
-- the cursor it wears while sweeping. No Defold calls, so test/room_broom_test.lua can hold it to the
-- server's dust model (packages/core/src/rooms/work.ts) and the room's own geometry (lua/room.lua).
local COZY = require "lua.cozy_spec"
local Room = require "lua.room"

local M = {}

M.MAX_SPOTS = 6
M.RUBS = { 2, 3 }

-- A 28 px bristle-head pointer, the owner's own broom: the mock turns the cursor into the broom.
M.CURSOR_IMAGE = "iVBORw0KGgoAAAANSUhEUgAAABwAAAAcCAYAAAByDd+UAAAFFUlEQVR42uWWW2xUVRSG/73Pbe7T6XSmF2pbegFKq1RboC2hFzotGBBEHIgRAQNWQOOLiYkvNhBRXkwML4oaLw+G2BJNNMYgIGp8qYEEAYNULJSWll5oZzqXzsw5Zy8fAAOG3pD4oPvx5Oz95f/Xv/ZewH99sVn+SwBYy6LcxQxsoWnwzmO/9pwHwAGImRwizQZWn59vKZvrWi3LvFxizGlV0PdOa8WwFs3gpwYGxP1SyAGI1Q/meZiGNfGkcI2FjbAhmHm2b+DQXRz4R0AOQKxfMic3kWKr+q8LY2Ge6q4utS7KzVAzstPkb2VFjo1Hjb5A26mjRGCMTQ1l08GeWVaY1z2SCigSUzbVu2sWFdse96Zrbs4ZdF1A1w0wk2AojuZHnj9+rL09KG3c2GFOdqg8FSzw8AM553rjdSXZas7GxvQNFQucFSnOITksgjGQTZHjstV52SGJ8v6r45UAjvl8Q1O6Jk8Gq1/oy6KkWPPSuozHyoptAYdDtaRkSVjdLubInMNJEAnTsFvSvHOdKpgyel4GgIZpaiTfxWKxvqbQf/XaxOoX13p21C/1Lo4JDjBO7iwft3qzwWUVADEQGAlhFSbBTJqjAPD9DEJxR8q2t+Smd1+Nt+xcnb6tuiJtccTgptVpIXeWj9kzC8C4BDINkGmCSIDLskjG40hOjPcTgTUM+2mmQLRWVioXLqOuqlhbUlZkqzVVlawOTVLtLqa5vSBh3NzFAc5hJOJIjo9KkZEh6OH4NcZAHbOwlHrESJUiieIn63ybXB4rN1Im2dIssGZkg0sqCAQyDYAAJkmIDfURh8kJasxZUoLBS2uy/AV7Bqdqj78UPlWfnRGK6vNrS+1FPo/i1wlk99iY6nCCSwqIBIShI9J/CZH+bkT6LwEkmGES2Z02+9zSws9lI6LcALWxaS2NxOQaMyVslQtsAbfXKmRNJRABXALAwLgEPRqGmUzcqKGRBAkSyVCUhUbCFxVNfl0T3IuZWmoaSGgKUy0y81pUiSs2zVTsHqG50jlAICFgJOJgnEEIgtBN6AldWGTGE5HYGyx370cn2uplAGBsj5hW4Tene48OjSY7znRHXuv+Y/w0JXTJ5fVyLqtGKh4xw71dIhWPEJNkJKIJhAbDEHpKujZmmEc646eI2tXhMv893aVK52fNuxCK1/rzimoKygryIv1XEL0+DMgKoqEoYuEJ0lSOlC7w8Zdj6BvUdx3++feDM3ktbk8pCwaDfOzKiYKSQme5J8v/7pv7z7+wWdO2RwZHAql4rFhR5DRT192KxHk4IvDp14OUmZuH3a+s3feBzyHBmjrkztsVAhgmS+nfFbKt9fnaJz/0JIhaFcbe0wGARoPurPQO46091RVnzkbLmRArRsaSdatWzMtqappvegqX8fBYLDbc2/U+GZFXSx49kGKM0azHAaI23tz8kP3oB00bqHvzOerZ0gKAlWVmNuxYMfdg/1dPhAaObNcvfLHN/O34vk46/bI9GIRENPkrJE9V35tpS62sqDSrq/2dDgeMYBC8sajkl937f+pa2+TPbFiqrTt5tksc+LC9KCnLtT9exNGqKigA9HsaeuoBmU62KrcU3/peCSh7t5SWfff28g1PLy/Y2phjHwvkO42WBa7m+zJt3Q67S+2dVTnuZxuzbaOBfKe5cr5n54wu7yn7585mJgBoawNvbw9KbW2IXUrKh0OkPGfoojc1ofv+lXFzXnZ2RpnPVYT/9foTJ20uCpWrCewAAAAASUVORK5CYII="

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
-- The owner's broom is a single brush (286x612 px), so the box follows that aspect instead of the old
-- broom-and-dustpan drawing's 615:507.
M.BROOM = { x = 2.25, w = 1.116 * 286 / 612, h = 1.116 }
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

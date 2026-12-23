-- Who sails the Odyssey Dash's boat: the visitor's own character, not always the bunny.
--
-- The artist drew one sitting sailor, the bunny (assets/odyssey/07_char_bunny.png). The other characters have
-- no sitting art, so they stand in the boat instead, drawn from the baked standing frames the fishing angler
-- already uses (assets/pond/angler-<kind>.png). Each is sized and placed so its face sits where the bunny's
-- does: the same Greek helmet then fits every head, and the hull in front hides the legs. The numbers were
-- lined up on the artist's layout (design px of the 4804x2023 sea scene, the boat's group origin at
-- config.boat.group_origin), like the other parts' dx/dy in lua/odyssey_data.lua.
--
-- A kind this file does not know (a new character before its art is added here) falls back to the bunny,
-- which is how the game behaved before. No Defold calls.
local Data = require "lua.odyssey_data"

local M = {}

local BUNNY
for _, part in ipairs(Data.config.boat.parts) do if part.name == "character" then BUNNY = part end end
local SIT = Data.layers.char_bunny

-- art: the flipbook; dx, dy: the part's top-left from the boat's group origin; w, h: its size. stand: on the
-- beach the figure is drawn k times the landing mock's player box tall, its feet (that fraction of the
-- frame down; the frames carry a soft shadow below them) on the box's bottom.
M.CREW = {
  bunny = { art = "07_char_bunny", texture = "spr", dx = BUNNY.dx, dy = BUNNY.dy, w = SIT.w, h = SIT.h, sitting = true },
  cat = { art = "angler-cat", texture = "crew", dx = 596, dy = 658, w = 552 * 487 / 600, h = 552, stand = { k = 1.12, feet = 0.965 } },
  otter = { art = "angler-otter", texture = "crew", dx = 610, dy = 662, w = 552 * 451 / 600, h = 552, stand = { k = 1.12, feet = 0.965 } },
  cheese = { art = "angler-cheese", texture = "crew", dx = 556, dy = 645, w = 552 * 479 / 600, h = 552, stand = { k = 1.12, feet = 0.965 } },
  bruce = { art = "angler-bruce", texture = "crew", dx = 550, dy = 639, w = 552 * 483 / 600, h = 552, stand = { k = 1.12, feet = 0.965 } },
}

-- The character to draw for a look ({ kind = ... } or nil): its own when this file has art for it, else the bunny.
function M.kind_of(look)
  local kind = type(look) == "table" and look.kind or nil
  return M.CREW[kind] and kind or "bunny"
end

function M.of(look) return M.CREW[M.kind_of(look)] end

-- The figure on the beach for the landing mock's player box (x, y, w, h in any unit): x, y, w, h. The bunny
-- keeps the box's height and its art's shape, as before; a standing figure stands on the box's bottom.
function M.stand_rect(crew, x, y, w, h)
  local aspect = crew.w / crew.h
  if not crew.stand then
    local fw = h * aspect
    return x + (w - fw) / 2, y, fw, h
  end
  local fh = h * crew.stand.k
  local fw = fh * aspect
  return x + (w - fw) / 2, y + h - fh * crew.stand.feet, fw, fh
end

return M

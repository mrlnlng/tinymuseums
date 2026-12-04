-- The NPC faces the talk boxes draw, baked into main/npcs/faces.atlas by tools/export-npcs.mjs so a
-- conversation opens with no pieces/npc-*.png fetch, PNG decode or Lua pixel loop (Line C).
-- The crop rules are the ones main/gui/npctalk.gui_script used to run at runtime: a 176 px visitor
-- circle centred on the painted first cel, a 144x120 staff crop from y = 4, and the guide card's whole
-- first cel (256x224). The bake then scales each face to the size its card draws it. No Defold calls, so
-- the tests and the bake tool can reason about the same numbers.
local Cast = require "lua.npc_cast"
local Faces = require "lua.npc_portraits"

local M = {}

M.FACE = 176
M.STAFF = { width = 144, height = 120, y = 4 }
M.GUIDE = { width = Cast.FRAME.width, height = Cast.FRAME.height }
M.ATLAS = "faces" -- the texture name both .gui files give main/npcs/faces.atlas

-- The atlas image for one card: "staff" for the museum's three staff, "visitor" for a pass. Only the
-- kind each face was baked for exists; a mismatch returns nil and the card keeps its placeholder.
function M.talk_image(npc, kind)
  local e = Faces[npc]
  if not e or e.kind ~= kind then return nil end
  return e.talk
end

-- The atlas image for a door guide's speech card (the whole first cel, not a head crop). Only the ids
-- that actually appear as door guides are baked; any other guide keeps the placeholder.
function M.guide_image(npc)
  local e = Faces[npc]
  return e and e.guide or nil
end

-- The runtime crop box: sheet width/height, the painted bounds of the first cel, and the card kind.
-- Returns x0, y0, width, height. Callers pass minx = 40, maxx = 216 when nothing was painted.
function M.crop(width, height, minx, maxx, kind)
  local tw, th, y0
  if kind == "staff" then
    tw, th, y0 = M.STAFF.width, M.STAFF.height, M.STAFF.y
  elseif kind == "guide" then
    tw, th, y0 = M.GUIDE.width, M.GUIDE.height, 0
  else
    tw, th, y0 = M.FACE, M.FACE, 0
  end
  tw = math.min(tw, width)
  th = math.min(th, math.max(0, height - y0))
  -- The guide card took the whole first cel from x = 0; only the talk cards centre their crop.
  local x0 = 0
  if kind ~= "guide" then x0 = math.max(0, math.min(width - tw, math.floor((minx + maxx) / 2 - tw / 2))) end
  return x0, y0, tw, th
end

-- The visitor card's circular mask: 1 inside, falling to 0 over the last 1.6 px of the radius.
function M.cover(xx, yy, tw)
  local c = (tw - 1) / 2
  local d = math.sqrt((xx - c) ^ 2 + (yy - c) ^ 2)
  return math.max(0, math.min(1, (c - d) / 1.6))
end

return M

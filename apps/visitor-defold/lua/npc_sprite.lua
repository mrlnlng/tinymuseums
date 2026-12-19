-- Which image an NPC's body plays this frame (main/npcs/npcs.script). A downloaded NPC's full walk and
-- idle sheets stream in at runtime; until its walk sheet arrives a walking NPC plays the small bundled
-- walk cels (tools/export-npc-walklo.mjs, "<id>-walklo-<n>" in npcs.atlas) instead of gliding on one
-- still cel. Those cels are a box of the full cel centred on its centre, so the sprite keeps the full
-- cel's centre (feet, anchor, mirror axis) and only its size is a fraction of the full cel's.
local Cast = require "lua.npc_cast"

local M = {}

-- tools/export-npc-walklo.mjs BOX and FRAMES: the box in full-cel px and how many walk cels it keeps.
M.BOX = { x0 = 38, y0 = 14, x1 = 218, y1 = 210 }
M.FRAMES = 4
M.BUNDLED = "button" -- Juno: both sheets are in npcs.atlas at full size

local LO_W = (M.BOX.x1 - M.BOX.x0) / Cast.FRAME.width
local LO_H = (M.BOX.y1 - M.BOX.y0) / Cast.FRAME.height

-- The low cel standing in for full walk cel `cel` (0..Cast.FRAME.count-1).
function M.lo_cel(cel)
  return math.floor(cel * M.FRAMES / Cast.FRAME.count)
end

-- id, sheet ("walk"/"idle"), cel: what the layer wants; have: { walk = bool, idle = bool }, the
-- downloaded sheets. Returns nil (draw nothing) or { src, anim, w, h }: src is "bundle" (npcs.atlas),
-- "walk" or "idle" (the downloaded sheet); w, h the sprite's size as a fraction of the full cel.
function M.pick(id, sheet, cel, have)
  if id == M.BUNDLED then return { src = "bundle", anim = "juno-" .. sheet .. "-" .. cel, w = 1, h = 1 } end
  if have[sheet] then return { src = sheet, anim = "c" .. cel, w = 1, h = 1 } end
  -- Walking without its walk sheet: the small walk cycle.
  if sheet == "walk" then return { src = "bundle", anim = id .. "-walklo-" .. M.lo_cel(cel), w = LO_W, h = LO_H } end
  -- Standing without its idle sheet: the walk's first cel, where a stride plants both feet, full size
  -- if the walk sheet is here, else small, rather than nothing.
  if have.walk then return { src = "walk", anim = "c0", w = 1, h = 1 } end
  return { src = "bundle", anim = id .. "-walklo-0", w = LO_W, h = LO_H }
end

return M

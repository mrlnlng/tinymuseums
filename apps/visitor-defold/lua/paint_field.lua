-- The mixing table's chip field. Across: how much of paint B against paint A (COLS steps, 0 = all A, COLS-1 = all B).
-- Up: lighter (white), down: darker (black). Every cell is a plain recipe the server already accepts (see lua/paint_pots.lua).
local Pots = require "lua.paint_pots"
local Mix = require "lua.paint_mix"

local M = {}
M.COLS = 9          -- columns: B share is (col - 1) / (COLS - 1)
M.WHITE, M.BLACK = 3, 4   -- pigment ids of Titanium White and Lamp Black
-- Rows top to bottom: { pigment id, extra parts } or false for the plain blend. A + B always add up to 8 parts, so white
-- 10 is a pale tint, white 4 a soft one, black 1 already shades.
M.ROWS = { { M.WHITE, 10 }, { M.WHITE, 4 }, { M.WHITE, 1 }, false, { M.BLACK, 1 }, { M.BLACK, 2 }, { M.BLACK, 4 } }
M.PLAIN_ROW = 4

-- Recipe (reduced, sorted by pigment id) for the cell, or nil when it can't be made (a pigment would exceed the parts cap).
function M.recipe(a, b, col, row)
  local parts, order = {}, {}
  local function add(id, n)
    if n <= 0 then return end
    if not parts[id] then parts[id] = 0; order[#order + 1] = id end
    parts[id] = parts[id] + n
  end
  local steps = M.COLS - 1
  add(a, steps - (col - 1))
  add(b, col - 1)
  local extra = M.ROWS[row]
  if extra then add(extra[1], extra[2]) end
  local recipe = {}
  for _, id in ipairs(order) do recipe[#recipe + 1] = { id, parts[id] } end
  if #recipe == 0 then return nil end
  local reduced = Pots.reduce_recipe(recipe)
  if not Pots.valid_recipe(reduced) then return nil end
  return reduced
end

-- Colour (0xRRGGBB) of the cell, or nil.
function M.color(a, b, col, row)
  local recipe = M.recipe(a, b, col, row)
  if not recipe then return nil end
  local c = Mix.mix_color(recipe)
  return c[1] * 65536 + c[2] * 256 + c[3]
end

-- Does the player have what the cell needs? tubes[id] = paintings left (see Pots.missing).
function M.makeable(a, b, col, row, tubes)
  local recipe = M.recipe(a, b, col, row)
  return recipe ~= nil and #Pots.missing(recipe, tubes) == 0
end

return M

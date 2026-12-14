-- Choosing paints A and B for the mixing table's chip field (pure logic; the drawing is in main/paint/palette.gui_script).
local M = {}

-- ids: pigment ids the player has, ascending; tubes[id] (or tubes[tostring(id)]) = paintings left.
local function left(tubes, id) return tubes[id] or tubes[tostring(id)] or 0 end

-- The first two paints with paintings left (one paint: A = B). a = nil when there are none.
function M.default_pair(ids, tubes)
  local have = {}
  for _, id in ipairs(ids) do if left(tubes, id) > 0 then have[#have + 1] = id end end
  return { a = have[1], b = have[2] or have[1], older = "a" }
end

-- A tap on a tube: first fills A, second B, later ones replace whichever was set longer ago. Empty tubes do nothing.
function M.pick(pair, id, tubes)
  if left(tubes, id) <= 0 then return false end
  if not pair.a then pair.a = id; pair.older = "a"
  elseif not pair.b then pair.b = id; pair.older = "a"
  else
    pair[pair.older] = id
    pair.older = pair.older == "a" and "b" or "a"
  end
  return true
end

return M

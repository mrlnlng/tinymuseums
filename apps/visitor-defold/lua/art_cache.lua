-- The encoded picture each wall piece is drawing, kept so the viewer can show that same picture the moment
-- the piece is tapped instead of opening on an empty frame while it downloads it again (the web gets this
-- from the browser's image cache). The hall puts what it has just uploaded; the viewer takes it on open.
-- Bounded: a handful of 640 px framed PNGs or 320 px artwork JPEGs, oldest dropped first. Engine modules
-- are shared by every script, so the hall script and the viewer's GUI script see one table. No Defold calls.
local M = {}

M.MAX_BYTES = 4 * 1024 * 1024

local entries, order, total = {}, {}, 0

local function drop(key)
  local e = entries[key]
  if not e then return end
  entries[key] = nil
  total = total - #e.body
  for i, k in ipairs(order) do
    if k == key then table.remove(order, i) break end
  end
end

-- key: the piece id (or the slot's name for scenery art). entry: { body = encoded bytes, kind = "framed"
-- (the framed PNG, frame included) | "art" (the raw artwork, drawn in the bundled frame), width, height,
-- tier = long edge or 0 for the artwork preview }. A smaller picture never replaces a larger one.
function M.put(key, entry)
  if type(key) ~= "string" or type(entry) ~= "table" or type(entry.body) ~= "string" then return false end
  if #entry.body > M.MAX_BYTES then return false end
  local old = entries[key]
  if old and (old.width or 0) * (old.height or 0) > (entry.width or 0) * (entry.height or 0) then return false end
  drop(key)
  entries[key] = entry
  order[#order + 1] = key
  total = total + #entry.body
  while total > M.MAX_BYTES and #order > 1 do drop(order[1]) end
  return true
end

function M.get(key)
  return key and entries[key] or nil
end

function M.bytes() return total end

function M.clear()
  entries, order, total = {}, {}, 0
end

return M

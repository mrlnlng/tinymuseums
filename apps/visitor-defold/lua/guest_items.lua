-- What a guest has worn on this device, kept as a plain list of item ids ("costume:tutu", "bow:kiki") next to
-- the worn look, so taking something off or trying the next thing on does not drop it from the guest backpack.
-- Display only: a member's purchases come from the server's wallet (lua/owned.lua), never from this list, and
-- signing in clears it (main/outfit_store.lua claim).
local M = {}

local MAX = 200

-- Stored form: ids joined by commas. Anything that is not slot:ref in [a-z0-9-] is ignored, repeats collapse,
-- order of first sight is kept.
function M.parse(raw)
  local out, seen = {}, {}
  if type(raw) ~= "string" then return out end
  for id in raw:gmatch("[^,]+") do
    id = id:gsub("^%s+", ""):gsub("%s+$", "")
    if id:match("^[a-z0-9-]+:[a-z0-9-]+$") and not seen[id] and #out < MAX then
      seen[id] = true
      out[#out + 1] = id
    end
  end
  return out
end

function M.encode(list) return table.concat(list, ",") end

-- The ids a worn look (Wardrobe.look_of) puts in the backpack; the top layer and shoes are costume ids.
function M.worn_ids(look)
  local ids = {}
  if type(look) ~= "table" then return ids end
  if look.costume then ids[#ids + 1] = "costume:" .. look.costume end
  if look.top then ids[#ids + 1] = "costume:" .. look.top end
  if look.shoes then ids[#ids + 1] = "costume:" .. look.shoes end
  if look.bow then ids[#ids + 1] = "bow:" .. look.bow end
  return ids
end

-- list plus the ids not yet in it (new list; list untouched).
function M.add(list, ids)
  local out, seen = {}, {}
  for _, id in ipairs(list) do out[#out + 1] = id; seen[id] = true end
  for _, id in ipairs(ids) do
    if not seen[id] and #out < MAX then seen[id] = true; out[#out + 1] = id end
  end
  return out
end

function M.set(list)
  local s = {}
  for _, id in ipairs(list) do s[id] = true end
  return s
end

return M

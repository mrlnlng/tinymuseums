-- Alpha-mask hit testing, ported from apps/web/src/features/hall/scene/hit.ts.
-- Masks are written by tools/export-fixture.mjs: "TMK1", u16le width, u16le height, then the exact
-- and expanded (radius 3) bit planes. Pixel p = y * width + x, y = 0 the top row, bit p % 8 LSB first.
local M = {}

local floor, min, max = math.floor, math.min, math.max

-- Injectable so tests can read files; Defold serves /assets/masks through custom_resources.
M.loader = function(path) return sys.load_resource(path) end

local cache = {}

-- Returns nil when there is no mask, which test() treats as solid (hit.ts: `if (!map) return true`).
function M.load(name)
  local mask = cache[name]
  if mask then return mask end
  local s = M.loader("/assets/masks/" .. name .. ".mask")
  if not s then return nil end
  assert(s:sub(1, 4) == "TMK1", "not a mask: " .. name)
  local w = s:byte(5) + s:byte(6) * 256
  local h = s:byte(7) + s:byte(8) * 256
  local plane = floor((w * h + 7) / 8)
  assert(#s == 8 + plane * 2, "truncated mask: " .. name)
  mask = { w = w, h = h, plane = plane, data = s }
  cache[name] = mask
  return mask
end

-- u, v in texture space: u = 0 left, v = 0 bottom (three.js uv), hence the flip to image rows.
function M.test(mask, u, v, expanded)
  if not mask then return true end
  local w, h = mask.w, mask.h
  local x = min(w - 1, max(0, floor(u * w)))
  local y = min(h - 1, max(0, floor((1 - v) * h)))
  local p = y * w + x
  local byte = mask.data:byte(9 + (expanded and mask.plane or 0) + floor(p / 8))
  return floor(byte / 2 ^ (p % 8)) % 2 == 1
end

-- items: { name, x, y, w, h, z, interactive, blocks?, mask?, mask_name? } in world units, x/y the centre.
-- Like hit.ts pickPainted: of the items under the point, nearest first (higher z; ties keep list
-- order, as three's stable distance sort does), the first whose expanded mask is painted wins.
-- Unpainted (transparent) parts let the point through to what is behind. A painted `blocks` item
-- that is not interactive swallows the tap (lobby.ts hitTestCat: the booth in front of the cat).
-- `mask = false` tests the whole rectangle (lobby.ts hitTestDoor uses no alpha).
function M.pick(items, wx, wy)
  local under = {}
  for i, it in ipairs(items) do
    if it.interactive or it.blocks then
      local u = (wx - (it.x - it.w / 2)) / it.w
      local v = (wy - (it.y - it.h / 2)) / it.h
      if u >= 0 and u <= 1 and v >= 0 and v <= 1 then
        under[#under + 1] = { it = it, i = i, u = u, v = v }
      end
    end
  end
  -- The coin first, whatever is nearer: room.ts tests hitTestCoin before the pedestal it peeks behind.
  table.sort(under, function(a, b)
    if (a.it.coin or false) ~= (b.it.coin or false) then return a.it.coin == true end
    if a.it.z ~= b.it.z then return a.it.z > b.it.z end
    return a.i < b.i
  end)
  for _, hit in ipairs(under) do
    local it = hit.it
    local mask = it.mask ~= false and M.load(it.mask_name or it.name) or nil
    if M.test(mask, hit.u, hit.v, true) then
      if it.interactive then return it end
      return nil
    end
  end
  return nil
end

return M

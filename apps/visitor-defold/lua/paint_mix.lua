-- Painter's-wheel colour mixing, mirror of packages/core/src/paint/mix.ts (the model is described there). Checked
-- byte-for-byte against fixtures/mix-golden.json. Same operations in the same order, summed in pigment id order.
local data = require "lua.paint_pigments"
local designer = require "lua.paint_designer"

local M = {}
local floor, max, min = math.floor, math.max, math.min

local function gcd(a, b)
  while b ~= 0 do a, b = b, a % b end
  return a
end

-- The colour of one paint on its own, from its K and S.
local function masstone(id)
  local p = designer.pigment_of(id)
  local out = {}
  for c = 1, 3 do
    local r = p.K[c] / p.S[c]
    local R = 1 + r - math.sqrt(r * r + 2 * r)
    out[c] = data.LIN2SRGB[min(4095, max(0, floor(R * 4095 + 0.5))) + 1]
  end
  return out
end

-- Corners of the painter's cube, at 1 + red + 2 * yellow + 4 * blue.
local CORNERS = {
  { 1, 1, 1 }, { 1, 0, 0 }, { 1, 1, 0 }, { 1, 0.5, 0 }, { 0, 0.4, 1 }, { 0.5, 0, 0.75 }, { 0, 0.72, 0.22 }, { 0.42, 0.24, 0.1 },
}
-- Hues (in sixths of the wheel) of green, blue and purple above; red is 0, orange 0.5, yellow 1.
local GREEN, BLUE, PURPLE = 2 + 0.22 / 0.72, 3.6, 4 + 0.5 / 0.75

local function from_cube(r, y, b)
  local out = { 0, 0, 0 }
  for i = 0, 7 do
    local w = (i % 2 == 1 and r or 1 - r) * (floor(i / 2) % 2 == 1 and y or 1 - y) * (i >= 4 and b or 1 - b)
    for c = 1, 3 do out[c] = out[c] + w * CORNERS[i + 1][c] end
  end
  return out
end

-- Red, yellow and blue amounts (the larger is 1) of a hue given in sixths of the wheel.
local function to_ryb(h)
  if h < 0.5 then return { 1, h / 0.5, 0 } end
  if h < 1 then return { (1 - h) / 0.5, 1, 0 } end
  if h < GREEN then return { 0, 1, (h - 1) / (GREEN - 1) } end
  if h < BLUE then return { 0, (BLUE - h) / (BLUE - GREEN), 1 } end
  if h < PURPLE then return { (h - BLUE) / (PURPLE - BLUE), 0, 1 } end
  return { 1, 0, (6 - h) / (6 - PURPLE) }
end

-- recipe = { {pigment_id, parts}, ... } -> { r, g, b } bytes. Colour depends on the ratio only (the recipe is reduced
-- by the GCD and sorted by id first); one paint alone is exactly its own colour.
function M.mix_color(recipe)
  local g = 0
  for _, e in ipairs(recipe) do g = gcd(g, e[2]) end
  local reduced, total = {}, 0
  for i, e in ipairs(recipe) do
    reduced[i] = { e[1], e[2] / g }
    total = total + e[2] / g
  end
  if #reduced == 1 then return masstone(reduced[1][1]) end
  table.sort(reduced, function(a, b) return a[1] < b[1] end)

  local white, color = 0, 0
  local ryb, own = { 0, 0, 0 }, { 0, 0, 0 }
  for _, e in ipairs(reduced) do
    local rgb = masstone(e[1])
    for c = 1, 3 do rgb[c] = rgb[c] / 255 end
    local hi, lo = max(rgb[1], rgb[2], rgb[3]), min(rgb[1], rgb[2], rgb[3])
    local d = hi - lo
    local share = e[2] / total
    white = white + share * lo
    if d > 0 then
      local h
      if hi == rgb[1] then h = (rgb[2] - rgb[3]) / d
      elseif hi == rgb[2] then h = (rgb[3] - rgb[1]) / d + 2
      else h = (rgb[1] - rgb[2]) / d + 4 end
      if h < 0 then h = h + 6 end
      local v = to_ryb(h)
      local model = from_cube(v[1], v[2], v[3])
      color = color + share * d
      local pull = (share * d) / (d + 0.25) -- strong paints pull alike, a greyish one hardly at all
      for c = 1, 3 do
        ryb[c] = ryb[c] + pull * v[c]
        own[c] = own[c] + share * share * (rgb[c] - lo - d * model[c])
      end
    end
  end
  local peak = max(ryb[1], ryb[2], ryb[3])
  local base = peak > 0 and from_cube(ryb[1] / peak, ryb[2] / peak, ryb[3] / peak) or { 0, 0, 0 }
  local out = {}
  for c = 1, 3 do
    out[c] = min(255, max(0, floor((white + color * base[c] + own[c]) * 255 + 0.5)))
  end
  return out
end

return M

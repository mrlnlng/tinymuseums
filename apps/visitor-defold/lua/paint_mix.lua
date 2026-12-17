-- Kubelka-Munk-lite colour mixing, mirror of packages/core/src/paint/mix.ts (spec 3.2). Checked byte-for-byte
-- against fixtures/mix-golden.json. Only + - * / sqrt, summed in pigment id order; sRGB via the LUT.
local data = require "lua.paint_pigments"
local designer = require "lua.paint_designer"

local M = {}

local function gcd(a, b)
  while b ~= 0 do a, b = b, a % b end
  return a
end

-- recipe = { {pigment_id, parts}, ... } -> { r, g, b } bytes. Colour depends on the ratio only (recipe is reduced
-- by the GCD and sorted by id first). Every pigment has S > 0 and tint > 0, so r >= 0 and R is in (0, 1].
function M.mix_color(recipe)
  local g = 0
  for _, e in ipairs(recipe) do g = gcd(g, e[2]) end
  local reduced = {}
  for i, e in ipairs(recipe) do reduced[i] = { e[1], e[2] / g } end
  table.sort(reduced, function(a, b) return a[1] < b[1] end)

  local wsum = 0
  local k = { 0, 0, 0 }
  local s = { 0, 0, 0 }
  for _, e in ipairs(reduced) do
    local p = designer.pigment_of(e[1])
    local w = e[2] * p.tint
    wsum = wsum + w
    for c = 1, 3 do
      k[c] = k[c] + w * p.K[c]
      s[c] = s[c] + w * p.S[c]
    end
  end
  local out = {}
  for c = 1, 3 do
    local r = k[c] / wsum / (s[c] / wsum)
    local R = 1 + r - math.sqrt(r * r + 2 * r)
    local i = math.floor(R * 4095 + 0.5)
    if i < 0 then i = 0 elseif i > 4095 then i = 4095 end
    out[c] = data.LIN2SRGB[i + 1]
  end
  return out
end

return M

-- Designer Series and the single pigment lookup, mirror of the designer helpers in packages/core/src/paint/pigments.ts.
-- Integer maths and + - * / only, so TS and Lua give identical numbers (checked by test/paint_designer_test.lua).
-- id = 1000 + (hueStep * 21 + satStep) * 13 + lightStep; hue 0..71 (5 degrees), saturation 0..20 (5%), lightness 0..12 (20 + 5%).
local Data = require "lua.paint_pigments"

local M = {}

M.DESIGNER_BASE = 1000
local DESIGNER_COUNT = 72 * 21 * 13
local PIGMENT_COUNT = #Data.PIGMENTS

local floor = math.floor

-- sRGB byte -> linear index (0..4095): the middle of the run of LIN2SRGB indices that map to the byte.
local SRGB2LIN = {}
do
  local first, last = {}, {}
  for i = 0, #Data.LIN2SRGB - 1 do
    local v = Data.LIN2SRGB[i + 1]
    if first[v] == nil then first[v] = i end
    last[v] = i
  end
  for v = 0, 255 do SRGB2LIN[v] = floor((first[v] + last[v]) / 2) end
end

local function k_of (idx)
  local R = idx / 4095
  return floor((1000 * ((1 - R) * (1 - R))) / (2 * R) + 0.5)
end

local function flat_ks (rgb)
  local K = {}
  for c = 1, 3 do K[c] = k_of(math.max(1, SRGB2LIN[rgb[c]])) end
  return K, { 1000, 1000, 1000 }
end

function M.is_designer_id (v)
  return type(v) == 'number' and v == floor(v) and v >= M.DESIGNER_BASE and v < M.DESIGNER_BASE + DESIGNER_COUNT
end

-- Snaps h (degrees, wraps), s (0..100), l (20..80) to the grid and returns the designer pigment id.
function M.designer_id (h, s, l)
  local hi = ((floor(h / 5 + 0.5) % 72) + 72) % 72
  local si = math.min(20, math.max(0, floor(s / 5 + 0.5)))
  local li = math.min(12, math.max(0, floor((l - 20) / 5 + 0.5)))
  return M.DESIGNER_BASE + (hi * 21 + si) * 13 + li
end

-- h degrees, s percent, l percent of a designer id.
function M.designer_hsl (id)
  local p = id - M.DESIGNER_BASE
  local li = p % 13
  local q = (p - li) / 13
  local si = q % 21
  return ((q - si) / 21) * 5, si * 5, 20 + li * 5
end

-- HSL (h 0..359, s and l percent) -> { r, g, b } bytes, integer maths only.
function M.hsl_to_rgb8 (h, s, l)
  local C = (100 - math.abs(2 * l - 100)) * s * 2
  local m = l * 200 - C / 2
  local hm = h % 120
  local X = floor((C * (60 - math.abs(hm - 60)) + 30) / 60)
  local sector = floor(h / 60)
  local r, g, b
  if sector == 0 then r, g, b = C, X, 0
  elseif sector == 1 then r, g, b = X, C, 0
  elseif sector == 2 then r, g, b = 0, C, X
  elseif sector == 3 then r, g, b = 0, X, C
  elseif sector == 4 then r, g, b = X, 0, C
  else r, g, b = C, 0, X end
  local function byte (v) return floor(((v + m) * 510 + 20000) / 40000) end
  return { byte(r), byte(g), byte(b) }
end

-- The static row for ids 0..22 (from paint_pigments), the derived row for a designer id, else nil.
function M.pigment_of (id)
  if type(id) ~= 'number' then return nil end
  if id == floor(id) and id >= 0 and id < PIGMENT_COUNT then return Data.PIGMENTS[id + 1] end
  if not M.is_designer_id(id) then return nil end
  local h, s, l = M.designer_hsl(id)
  local K, S = flat_ks(M.hsl_to_rgb8(h, s, l))
  return { id = id, name = "Designer paint", tier = "designer", price = 40, tube_units = 100, K = K, S = S, tint = 100 }
end

function M.is_pigment_id (v)
  return type(v) == 'number' and ((v == floor(v) and v >= 0 and v < PIGMENT_COUNT) or M.is_designer_id(v))
end

return M

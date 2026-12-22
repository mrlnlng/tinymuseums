-- Kid-friendly words for the "Mix a color" dish: a paint's short name, a mix's name and its recipe line.
local Pigments = require "lua.paint_pigments"

local M = {}

local SHORT = {
  [0] = "Yellow", "Red", "Blue", "White", "Black", [7] = "Ultramarine", [12] = "Violet", [13] = "Lapis",
  [17] = "Gold", [18] = "Electric Blue", [19] = "Ruby", [20] = "Jade", [21] = "Arctic Fire", [22] = "Lilac",
}

-- The short name of a paint from Ochre's shelves; nil for a Designer paint (its name comes from its colour).
function M.short(id)
  local row = Pigments.PIGMENTS[id + 1]
  return row and (SHORT[id] or row.name) or nil
end

-- { r, g, b } bytes -> "Orange", "Light blue", "Dark green"... (thresholds from the painting handoff's nameOf).
function M.name(rgb)
  local r, g, b = rgb[1] / 255, rgb[2] / 255, rgb[3] / 255
  local hi, lo = math.max(r, g, b), math.min(r, g, b)
  local l, d = (hi + lo) / 2, hi - lo
  local s = d > 0 and d / (1 - math.abs(2 * l - 1)) or 0
  if l > 0.93 then return "White" end
  if l < 0.13 and s < 0.35 then return "Black" end
  if s < 0.16 then return l > 0.72 and "Light grey" or l < 0.3 and "Dark grey" or "Grey" end
  local h
  if hi == r then h = (g - b) / d elseif hi == g then h = (b - r) / d + 2 else h = (r - g) / d + 4 end
  h = (h * 60) % 360
  local n
  if h < 14 or h >= 345 then n = l > 0.72 and "pink" or "red"
  elseif h < 48 then n = l < 0.42 and "brown" or "orange"
  elseif h < 68 then n = l < 0.36 and "olive" or "yellow"
  elseif h < 165 then n = "green"
  elseif h < 195 then n = "teal"
  elseif h < 255 then n = "blue"
  elseif h < 318 then n = "purple"
  else n = "pink" end
  local pre = ""
  if n == "brown" or n == "olive" then pre = l < 0.2 and "dark " or ""
  elseif n == "pink" then pre = l > 0.88 and "light " or l < 0.3 and "dark " or "" -- pink is a light color already
  else pre = l > 0.72 and "light " or l < 0.22 and "dark " or "" end
  local text = pre .. n
  return text:sub(1, 1):upper() .. text:sub(2)
end

-- drops = { { id, count }, ... } in the order shown; short(id) names a paint. "1 red + 2 yellow drops", "3 blue drops".
function M.recipe(drops, short)
  local words = {}
  for i, d in ipairs(drops) do words[i] = d[2] .. " " .. short(d[1]):lower() end
  if #words == 0 then return "Pick two paints to start" end
  local one = #drops == 1 and drops[1][2] == 1
  return table.concat(words, " + ") .. (one and " drop" or " drops")
end

return M

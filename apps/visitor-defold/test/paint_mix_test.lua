-- Byte-for-byte check of lua/paint_mix.lua against packages/core/src/paint/fixtures/mix-golden.json (one case per
-- line: {"recipe":[[id,parts],...],"rgb":[r,g,b]}), plus the pigment export and LUT.
local mix = require "lua.paint_mix"
local data = require "lua.paint_pigments"

local function load_golden()
  local f = assert(io.open("../../packages/core/src/paint/fixtures/mix-golden.json", "r"))
  local cases = {}
  for line in f:lines() do
    local rec, rgb = line:match('"recipe":(.-),"rgb":(.-)}')
    if rec then
      local nums = {}
      for n in rec:gmatch("%d+") do nums[#nums + 1] = tonumber(n) end
      local recipe = {}
      for i = 1, #nums, 2 do recipe[#recipe + 1] = { nums[i], nums[i + 1] } end
      local want = {}
      for n in rgb:gmatch("%d+") do want[#want + 1] = tonumber(n) end
      cases[#cases + 1] = { recipe = recipe, rgb = want, text = line }
    end
  end
  f:close()
  return cases
end

test("pigment export has 23 pigments and a 4096 LUT", function()
  eq(#data.PIGMENTS, 23)
  eq(#data.LIN2SRGB, 4096)
  eq(data.LIN2SRGB[1], 0)
  eq(data.LIN2SRGB[4096], 255)
  eq(data.PIGMENTS[1].name, "Primary Yellow")
  eq(data.PIGMENTS[17].tint, 200)
end)

test("mix_color matches all 200 golden recipes byte for byte", function()
  local cases = load_golden()
  eq(#cases, 200)
  for _, c in ipairs(cases) do
    local got = mix.mix_color(c.recipe)
    eq(#c.rgb, 3, c.text)
    for ch = 1, 3 do eq(got[ch], c.rgb[ch], c.text .. " channel " .. ch) end
  end
end)

test("colour depends on the ratio only", function()
  local a = mix.mix_color({ { 0, 2 }, { 2, 6 } })
  local b = mix.mix_color({ { 2, 3 }, { 0, 1 } })
  for ch = 1, 3 do eq(a[ch], b[ch]) end
end)

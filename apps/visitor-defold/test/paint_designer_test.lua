-- lua/paint_designer.lua against the same fixed cases as packages/core/src/paint/designer.test.ts.
local D = require "lua.paint_designer"
local mix = require "lua.paint_mix"
local pots = require "lua.paint_pots"

test("designer_id snaps to the grid and round-trips through designer_hsl", function()
  eq(D.designer_id(0, 0, 20), 1000)
  eq(D.designer_id(360, 0, 20), 1000)
  eq(D.designer_id(7, 52, 53), D.designer_id(5, 50, 55))
  eq(D.designer_id(200, 200, 90), D.designer_id(200, 100, 80))
  local last = D.designer_id(355, 100, 80)
  eq(last, 1000 + 72 * 21 * 13 - 1)
  for id = 1000, last do
    local h, s, l = D.designer_hsl(id)
    eq(D.designer_id(h, s, l), id, "id " .. id)
  end
  eq(D.is_designer_id(1000) and D.is_designer_id(last), true)
  eq(D.is_designer_id(999) or D.is_designer_id(last + 1) or D.is_designer_id(1000.5), false)
end)

test("is_pigment_id and valid_recipe accept static and designer ids only", function()
  for _, id in ipairs({ 0, 4, 16, 17, 22, 1000, 20655 }) do eq(D.is_pigment_id(id), true, tostring(id)) end
  for _, id in ipairs({ -1, 23, 999, 20656, 1.5 }) do eq(D.is_pigment_id(id), false, tostring(id)) end
  eq(D.pigment_of(23), nil)
  eq(pots.valid_recipe({ { 17, 1 }, { D.designer_id(200, 60, 40), 3 } }), true)
end)

test("designer rows give the same numbers as TypeScript", function()
  local cases = {
    { 200, 60, 40, 12080, { 41, 122, 163 }, { 21761, 1666, 549 }, { 41, 122, 163 } },
    { 35, 80, 65, 3128, { 237, 178, 94 }, { 14, 346, 3526 }, { 237, 178, 94 } },
    { 355, 5, 80, 20408, { 207, 201, 202 }, { 113, 148, 142 }, { 207, 201, 202 } },
    { 0, 100, 50, 1266, { 255, 0, 0 }, { 0, 2046500, 2046500 }, { 255, 1, 1 } },
  }
  for _, c in ipairs(cases) do
    local id = D.designer_id(c[1], c[2], c[3])
    eq(id, c[4])
    local rgb = D.hsl_to_rgb8(c[1], c[2], c[3])
    local p = D.pigment_of(id)
    local mixed = mix.mix_color({ { id, 1 } })
    eq(p.name, "Designer paint"); eq(p.tier, "designer"); eq(p.price, 40); eq(p.tube_units, 100); eq(p.tint, 100)
    for ch = 1, 3 do
      eq(rgb[ch], c[5][ch], "rgb " .. id)
      eq(p.K[ch], c[6][ch], "K " .. id)
      eq(p.S[ch], 1000)
      eq(mixed[ch], c[7][ch], "mixed " .. id)
    end
  end
end)

test("a single designer pigment mixes back to its HSL colour (150 highlight channels are off by up to 3)", function()
  local over = 0
  for id = 1000, 1000 + 72 * 21 * 13 - 1 do
    local h, s, l = D.designer_hsl(id)
    local want = D.hsl_to_rgb8(h, s, l)
    local got = mix.mix_color({ { id, 1 } })
    for c = 1, 3 do
      local d = math.abs(want[c] - got[c])
      if d > 3 then error("id " .. id .. " channel " .. c) end
      if d > 1 then over = over + 1 end
    end
  end
  eq(over, 150)
end)

test("iridescent rows carry a sheen and paint their middle stop", function()
  local gold = D.pigment_of(17)
  eq(gold.name, "Iridescent Gold"); eq(gold.tier, "iridescent"); eq(gold.price, 80)
  eq(gold.sheen[2], "#D9A93A")
  eq(gold.K[1], 68); eq(gold.K[2], 458); eq(gold.K[3], 10856)
  local rgb = mix.mix_color({ { 17, 1 } })
  eq(rgb[1], 217); eq(rgb[2], 169); eq(rgb[3], 58)
  eq(D.pigment_of(22).name, "Interference Lilac")
end)

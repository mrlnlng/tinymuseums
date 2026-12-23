-- Checks the generated character art against the rules tools/export-characters.mjs must keep: every
-- costume part has a draw order, every dress part that a top covers has an under-top copy below the
-- cardigan, pins carry their order, and the exported PNGs are not colour-managed (the web serves raw).
local Rig = require "lua.rig"

local KINDS = { "bunny", "cat", "otter", "bruce", "cheese" }
local DRESS_UNDER_TOP = Rig.DRESS_UNDER_TOP
local LOWEST_TOP = 3.5 -- rig.ts: the cardigan's body is the lowest piece a top draws at

local function png_chunks(path)
  local file = assert(io.open(path, "rb"), "missing " .. path)
  local data = file:read("*a")
  file:close()
  assert(data:sub(1, 8) == "\137PNG\r\n\26\n", path .. " is not a PNG")
  local chunks, at = {}, 9
  while at + 11 <= #data do
    local n = data:byte(at) * 16777216 + data:byte(at + 1) * 65536 + data:byte(at + 2) * 256 + data:byte(at + 3)
    local kind = data:sub(at + 4, at + 7)
    chunks[kind] = (chunks[kind] or 0) + 1
    if kind == "IEND" then break end
    at = at + 12 + n
  end
  return chunks
end

test("rig art: every costume part carries its draw order and under-top copies pair up", function()
  for _, kind in ipairs(KINDS) do
    local rig = require("main.characters." .. kind .. "_rig")
    local by_node, counts = {}, {}
    for _, p in ipairs(rig.parts) do
      ok(type(p.node) == "string" and p.node ~= "", kind .. " part without a node")
      ok(type(p.order) == "number", kind .. " " .. p.node .. " has no draw order")
      ok(p.order <= Rig.MAX_ORDER, kind .. " " .. p.node .. " order " .. p.order .. " is above the deepest part")
      eq(by_node[p.node], nil, kind .. " duplicate part node " .. p.node)
      by_node[p.node] = p
    end
    for _, p in ipairs(rig.parts) do
      if p.under_of then
        local original = by_node[p.under_of]
        ok(original, kind .. " " .. p.node .. " stands in for a missing part")
        eq(original.costume, p.costume)
        eq(original.part, p.part)
        ok(p.order >= DRESS_UNDER_TOP and p.order < LOWEST_TOP, kind .. " " .. p.node .. " order " .. p.order)
        ok(original.order > DRESS_UNDER_TOP, kind .. " " .. p.under_of .. " order " .. original.order)
        counts[original.node] = true
      end
    end
    -- Every dress part above the torso and far arm (and not a bow or a top) is stackable.
    for _, p in ipairs(rig.parts) do
      -- Cheese's outfit is never worn with a top (Outfit.CLASHES_WITH_TOP), so it needs no copy.
      -- A scarf is a neck piece, not a dress: a top goes over it rather than under it.
      if not p.under_of and p.part ~= "bow" and p.part ~= "scarf" and p.costume ~= "cheese-outfit" and not p.costume:match("^cardigan%-") and not p.costume:match("^shirt%-") and not p.costume:match("^sweater%-") and p.order > DRESS_UNDER_TOP then
        ok(counts[p.node], kind .. " " .. p.node .. " has no under-top copy")
      end
    end
    -- Pins carry an order too (the chest bow at 12; Marlow's body clothing is checked below).
    for _, pin in ipairs(rig.pins) do
      ok(type(pin.order) == "number" and pin.order >= 0 and pin.order <= Rig.MAX_ORDER, kind .. " pin " .. pin.name .. " lost its order")
    end
  end
end)

-- otter.glb's painted mesh draw orders: torso 3, far arm 3.2, near arm 4, head 8, eyes 9-10, mouth 11.
-- Marlow's apron and rod are body clothing, so they draw under the head and face at every pose; only
-- his hat draws above them. These are pond/shopkeeper.ts's orders, which the exporter keeps.
local OTTER_HEAD, OTTER_MOUTH = 8, 11
local PLAYER_PIN_ORDERS = {
  shirt_yellow_body = 3.5, shirt_yellow_sleeve_a = 4.5, shirt_yellow_sleeve_b = 4.4,
  scarf_purple = 4.8, bow_purple = 18,
  sweater_carrot_body = 4.2, sweater_carrot_sleeve_L = 4.4, sweater_carrot_sleeve_R = 4.5,
  sweater_bear_body = 4.2, sweater_bear_sleeve_L = 4.4, sweater_bear_sleeve_R = 4.5,
}

test("rig art: Marlow's body clothing stays under the otter's head and face", function()
  local otter = require "main.characters.otter_rig"
  local order = {}
  for _, pin in ipairs(otter.pins) do order[pin.name] = pin.order end
  eq(order.marlow_apron, 3.1)
  eq(order.marlow_rod, 3.9)
  eq(order.marlow_hat, 12)
  ok(order.marlow_apron < OTTER_HEAD, "Marlow's apron draws over his head")
  ok(order.marlow_rod < OTTER_HEAD, "Marlow's rod draws over his head")
  ok(order.marlow_hat > OTTER_MOUTH, "Marlow's hat must cover his face")
  for name, want in pairs(PLAYER_PIN_ORDERS) do eq(order[name], want, "the player's " .. name .. " layer moved") end
end)

test("rig art: the exported textures are raw PNGs, not ICC-converted", function()
  for _, kind in ipairs(KINDS) do
    local model = assert(io.open("main/characters/" .. kind .. ".model"))
    local body = model:read("*a")
    model:close()
    local seen = 0
    for path in body:gmatch('texture: "([^"]+)"') do
      seen = seen + 1
      local chunks = png_chunks("." .. path)
      eq(chunks.iCCP, nil, path .. " kept an iCCP profile")
    end
    ok(seen > 0, kind .. " model has no textures")
  end
end)

test("rig art: the real rigs hide and restore body parts, and lower a dress under a top", function()
  local otter = require "main.characters.otter_rig"
  local cat = require "main.characters.cat_rig"
  local bunny = require "main.characters.bunny_rig"
  eq(Rig.costumes(otter.parts, nil, "daisy-clip", nil).otter_star, false)
  eq(Rig.costumes(otter.parts, nil, nil, nil).otter_star, true)
  eq(Rig.costumes(cat.parts, "tutu", nil, nil).cat_ribbon, false)
  eq(Rig.costumes(cat.parts, nil, nil, nil).cat_ribbon, true)
  local e = Rig.costumes(bunny.parts, "kiki", nil, "cardigan-red")
  eq(e.costume_kiki__body, false); eq(e.costume_kiki__body__under_top, true)
  eq(e.bunny_arm_L_kiki, false); eq(e.bunny_arm_L_kiki__under_top, true)
  eq(e["costume_cardigan__body_cardigan-red"], true)
  eq(e.bowtie, false)
  e = Rig.costumes(bunny.parts, "kiki", nil, nil)
  eq(e.costume_kiki__body, true); eq(e.costume_kiki__body__under_top, false)
  eq(e.bunny_arm_L_kiki, true); eq(e.bowtie, false)
  e = Rig.costumes(bunny.parts, nil, nil, nil)
  eq(e.bowtie, true)
end)

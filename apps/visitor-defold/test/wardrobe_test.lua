-- Vectors from apps/web scene/closet.test.ts, mirror.test.ts and wardrobe.test.ts.
local W = require "lua.wardrobe"
local O = require "lua.outfit"
local N = O.NULL

local function look_eq(a, b)
  for _, k in ipairs({ "kind", "costume", "bow", "top", "shoes" }) do eq(a[k], b[k], k) end
end

test("wardrobe: the wheels turn any number of steps either way and find each choice again", function()
  for i = 1, #W.OUTFITS do
    local id = W.OUTFITS[i] or nil
    eq(W.choice_at(W.OUTFITS, W.position_of(W.OUTFITS, id)), id)
  end
  eq(W.choice_at(W.OUTFITS, 0), nil)
  eq(W.choice_at(W.OUTFITS, -1), "cowboy-boots")
  eq(W.choice_at(W.HEADPIECES, #W.HEADPIECES * 3 + 1), "kiki")
  eq(W.position_of(W.HEADPIECES, "cape"), 0)
end)

test("wardrobe: the mirror runs round all five characters, a swipe moves one", function()
  eq(W.kind_at(0), "bunny"); eq(W.kind_at(-1), "cheese"); eq(W.kind_at(6), "cat")
  eq(W.settle(2, -10, 300), 2); eq(W.settle(2, -80, 300), 3); eq(W.settle(2, 80, 300), 1)
  eq(W.settle(2, -900, 300), 3); eq(W.settle(2, -20, 300, -0.8), 3); eq(W.settle(2, 20, 300, -0.8), 2)
  eq(W.settle(2, 0, 300, 1), 2)
end)

test("wardrobe: the cardigan goes over a dress, the cape and cardigan swap instead of stacking", function()
  local l = W.put_on({}, "kiki")
  l = W.put_on(l, "cardigan-red")
  eq(l.costume, "kiki"); eq(l.top, "cardigan-red")
  l = W.put_on(l, "gold-cape")
  eq(l.costume, "gold-cape"); eq(l.top, nil)
  l = W.put_on(l, "cardigan-red")
  eq(l.costume, nil); eq(l.top, "cardigan-red")
  l = W.toggle(l, "cardigan-red")
  eq(l.top, nil)
  eq(W.is_worn({ costume = "tutu" }, "tutu"), true); eq(W.is_worn({}, nil), false)
  local wish = { costume = "gold-cape", top = "cardigan-red" }
  eq(W.settle_clash(wish, "top").costume, nil)
  eq(W.settle_clash(wish, "costume").top, nil)
end)

test("wardrobe: a change restamps only the places that changed, and unknown pieces read as nothing", function()
  local doc = O.empty()
  local a = W.dress(doc, { kind = "bunny", costume = "kiki", bow = "flower-crown" }, 1000)
  look_eq(W.look_of(a), { kind = "bunny", costume = "kiki", bow = "flower-crown" })
  eq(a.character, doc.character); eq(a.top, doc.top)
  local b = W.dress(a, { kind = "cat", costume = "blue-floral", bow = "flower-crown" }, 1000)
  eq(b.bow, a.bow)
  ok(b.costume.at > a.costume.at)
  eq(b.character.v, "cat")
  local c = W.dress(b, { kind = "cat" }, 5000)
  eq(c.costume.v, N); eq(c.bow.v, N); eq(c.bow.at, 5000)
  c.costume = { v = "cape", at = 1 }
  eq(W.look_of(c).costume, nil)
end)

test("wardrobe: the yellow shirt stacks over the purple scarf, and both are known", function()
  eq(W.layer_of("shirt-yellow"), "top"); eq(W.layer_of("scarf-purple"), "costume")
  local l = W.put_on({}, "scarf-purple")
  eq(l.costume, "scarf-purple"); eq(l.top, nil)
  l = W.put_on(l, "shirt-yellow")
  eq(l.costume, "scarf-purple"); eq(l.top, "shirt-yellow")
  eq(W.is_worn(l, "shirt-yellow"), true); eq(W.is_worn(l, "scarf-purple"), true)
  local look = W.look_of({ character = { v = "bunny", at = 0 }, costume = { v = "scarf-purple", at = 1 },
    bow = { v = "bow-purple", at = 2 }, top = { v = "shirt-yellow", at = 3 }, shoes = { v = N, at = 0 } })
  look_eq(look, { kind = "bunny", costume = "scarf-purple", bow = "bow-purple", top = "shirt-yellow" })
  eq(W.position_of(W.OUTFITS, "shirt-yellow") >= 0, true)
  eq(W.position_of(W.OUTFITS, "scarf-purple") >= 0, true)
  eq(W.position_of(W.HEADPIECES, "bow-purple") >= 0, true)
end)

test("wardrobe: boots go on under anything and come off alone", function()
  eq(W.layer_of("cowboy-boots"), "shoes")
  local l = W.toggle({ costume = "gold-cape" }, "cowboy-boots")
  eq(l.costume, "gold-cape"); eq(l.shoes, "cowboy-boots"); eq(W.is_worn(l, "cowboy-boots"), true)
  l = W.put_on(l, "cardigan-red") -- swaps the cape, keeps the boots
  eq(l.costume, nil); eq(l.top, "cardigan-red"); eq(l.shoes, "cowboy-boots")
  l = W.put_on(l, "tutu"); eq(l.shoes, "cowboy-boots")
  l = W.toggle(l, "cowboy-boots")
  eq(l.shoes, nil); eq(l.costume, "tutu"); eq(l.top, "cardigan-red")
  local doc = W.dress(O.empty(), { kind = "cat", bow = "lure-hat", shoes = "cowboy-boots" }, 1000)
  look_eq(W.look_of(doc), { kind = "cat", bow = "lure-hat", shoes = "cowboy-boots" })
end)

test("wardrobe: each body has two boots, one pinned to each leg, and only the boots show them", function()
  local Rig = require "lua.rig"
  for _, kind in ipairs(W.MIRROR_KINDS) do
    local rig = require("main.characters." .. kind .. "_rig")
    local bones = {}
    for _, p in ipairs(rig.pins) do if p.name:match("^cowboy_boot_") then bones[p.name] = p.bone end end
    eq(bones.cowboy_boot_L, "leg_L", kind); eq(bones.cowboy_boot_R, "leg_R", kind)
    local on = Rig.costumes(rig.parts, "tutu", "lure-hat", nil, "cowboy-boots")
    eq(on.cowboy_boot_L and on.cowboy_boot_R and on.lure_hat, true, kind)
    local off = Rig.costumes(rig.parts, "tutu", "blue-cap", nil, nil)
    eq(off.cowboy_boot_L or off.cowboy_boot_R or off.lure_hat, false, kind)
  end
end)

test("wardrobe: every body has Cheese's outfit and cap, each sleeve on its own arm, and a top takes the outfit's place", function()
  local Rig = require "lua.rig"
  for _, kind in ipairs(W.MIRROR_KINDS) do
    local rig = require("main.characters." .. kind .. "_rig")
    local bones = {}
    for _, p in ipairs(rig.pins) do bones[p.name] = p.bone end
    ok(bones.cheese_sleeve_a ~= bones.cheese_sleeve_b and bones.cheese_sleeve_a:match("^arm_"), kind)
    local on, off = Rig.costumes(rig.parts, "cheese-outfit", "fish-cap"), Rig.costumes(rig.parts, "tutu", "kiki")
    for _, name in ipairs({ "cheese_backpack", "cheese_shorts", "cheese_shirt", "cheese_sleeve_a", "cheese_sleeve_b", "cheese_straps", "fish_cap" }) do
      eq(on[name], true, kind .. name); eq(off[name], false, kind .. name)
    end
  end
  local l = W.put_on({ costume = "cheese-outfit" }, "cardigan-red")
  eq(l.costume, nil); eq(l.top, "cardigan-red")
  l = W.put_on(l, "cheese-outfit")
  eq(l.costume, "cheese-outfit"); eq(l.top, nil)
end)

test("wardrobe: the shelf's hat, boots and crown each put on the piece they show", function()
  local tap = {}
  for _, it in ipairs(require("lua.atelier").entrance(2)) do if it.name then tap[it.name] = it.tap end end
  eq(tap["hat-blue"], "head:lure-hat"); eq(tap.boots, "piece:cowboy-boots"); eq(tap.tiara, "head:flower-crown")
end)

test("wardrobe: the PUT body is the slot route's JSON, with null and big stamps", function()
  local doc = W.dress(O.empty(), { kind = "otter", top = "cardigan-red" }, 1732900000123)
  eq(W.body(doc), '{"version":4,"doc":{"character":{"v":"otter","at":1732900000123},"costume":{"v":null,"at":0},'
    .. '"bow":{"v":null,"at":0},"top":{"v":"cardigan-red","at":1732900000123},"shoes":{"v":null,"at":0}}}')
end)

local Booth = require "lua.booth"
local Wire = require "lua.presence_wire"
-- The hall as lua/hall_scene.lua builds it, with one painting and the two room doors.
local Plan = require "lua.hall_plan"
local plan = Plan.new { slots = 1, doors = 0 }
local scene = require("lua.hall_scene").build { plan = plan, total = 1, member = true, member_sign = { label = "Juniper and Otto's Den" },
  slots = { { display = { pieceId = "0123456789", title = "Jiji Learns to Fish", canvas = { w = 2.05, h = 2.9 } } } },
  doors = require("lua.hall_doors").place({ { id = "a", to = "atelier", label = "Costume Atelier" }, { id = "p", to = "pond", style = "forest" } }) }

test("booth: the bow takes the place of the character's own, and the red hat of the otter's star", function()
  local star = { bowtie = true, otter_star = true }
  Booth.hide_own_bow(star, 1)
  eq(star.bowtie, true)
  eq(star.otter_star, false)
  local on = { bowtie = true, otter_star = true }
  Booth.hide_own_bow(on, 2)
  eq(on.otter_star, true)
  Booth.hide_own_bow(on, 8)
  eq(on.bowtie, false)
  eq(on.otter_star, true)
  eq(on.cat_ribbon, nil)
end)

test("booth: a prop goes on and off, and one hat replaces the other", function()
  local p = Booth.toggle(Booth.toggle(0, "santa"), "glasses")
  ok(Booth.wears(p, "santa") and Booth.wears(p, "glasses") and not Booth.wears(p, "party"))
  p = Booth.toggle(p, "party")
  ok(Booth.wears(p, "party") and not Booth.wears(p, "santa") and Booth.wears(p, "glasses"))
  eq(Booth.toggle(Booth.toggle(p, "party"), "glasses"), 0)
end)

test("booth: every prop answers a tap on its middle", function()
  for _, name in ipairs(Booth.PROPS) do
    local it = scene.by_key[Booth.KEYS[name]]
    eq(it.prop, name)
    eq(Booth.prop_at(scene, it.x, it.y), name)
  end
  eq(Booth.prop_at(scene, 0, 1), nil)
end)

test("booth: a visitor is in it from one balloon to the other, not in the rest of the Fun Zone", function()
  local place = plan.places.photo
  ok(Booth.inside(plan, place.x, place.y))
  for _, key in ipairs { "booth-balloon-yellow", "booth-table", "booth-balloon-pink" } do ok(Booth.inside(plan, scene.by_key[key].x, place.y), key) end
  ok(not Booth.inside(plan, plan.places.fun.x, place.y)); ok(not Booth.inside(plan, place.x, 0), "nothing below it")
  ok(not Booth.inside(plan, plan.places.entrance.x, plan.places.entrance.y)); ok(not Booth.inside(plan, -50, 0))
end)

test("booth: props go out, come back checked, and a bad value is refused", function()
  local me = { x = 1, vx = 0, facing = 1, look = { kind = "bunny" }, props = 5 }
  ok(Wire.state(me, 3):find('"props":5', 1, true))
  me.props = 0
  ok(not Wire.state(me, 3):find("props", 1, true))
  local function heard(props) return Wire.parse({ t = "state", pid = "aaaaaaaa", name = "A", x = 1, vx = 0, facing = 1, look = { kind = "bunny" }, seq = 1, props = props }) end
  eq(heard(5).props, 5)
  eq(heard(-1), nil); eq(heard(1.5), nil); eq(heard("5"), nil); eq(heard(70000), nil)
end)

test("booth: a photo holds the whole booth on every window", function()
  for _, s in ipairs({ { 1366, 768 }, { 390, 844 }, { 844, 390 } }) do
    local p = Booth.photo(scene, s[1], s[2])
    near(p.w / p.h, s[1] / s[2], 1e-9)
    for _, key in ipairs({ "booth-stage", "booth-table", "booth-bow", "booth-santa", "booth-balloon-pink", "booth-balloon-yellow" }) do
      local it = scene.by_key[key]
      ok(math.abs(it.x - p.x) + it.w / 2 <= p.w / 2 and math.abs(it.y - p.y) + it.h / 2 <= p.h / 2, key)
    end
    for _, v in ipairs(p.crop) do ok(v >= -1e-9 and v <= 1 + 1e-9) end
  end
end)

test("booth: the hall tells its NPCs not to stop there", function()
  local Places, Wander = require "lua.npc_places", require "lua.npc_wander"
  local info = Places.hall_info({ centerX = { 8 }, pedestalX = {}, totalLength = 20 }, -9.1)
  ok(Wander.pass_by(info, Booth.X) and Wander.pass_by(info, Booth.X + 2.5))
  for _, p in ipairs(info.places) do ok(not Wander.pass_by(info, p.x), p.kind) end
end)

test("booth: a tap on each prop picks it", function()
  local Hit = require "main.hit"
  local n = 0
  for _, it in ipairs(scene.items) do
    if it.prop then n = n + 1; local got = Hit.pick(scene.items, it.x, it.y); ok(got and got.prop, it.key) end
  end
  ok(n >= 3)
end)

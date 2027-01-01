local Scene = require "lua.hall_scene"
local Shell = require "lua.hall_shell"
local Plan = require "lua.hall_plan"
local Signs = require "lua.signs"
local Floor = require "lua.hall_floor"
local Mounts = require "lua.hall_mounts"
local Doors = require "lua.hall_doors"
local Hall = require "lua.hall"
local Hit = require "main.hit"
local Taps = require "lua.hall_taps"

Hit.loader = function(path)
  local f = assert(io.open("." .. path, "rb"))
  local data = f:read("*a"); f:close()
  return data
end

local U = Plan.U
local TALL, WIDE = { w = 2.0525, h = 2.9 }, { w = 2.9, h = 2.0525 }
local MAIN_DOORS = {
  { id = "atelier", to = "atelier", x = -9.1, style = "gallery", scale = 1, width = 1.958, height = 2.8, under = false },
  { id = "hall-pond-1", to = "pond", x = 17.3, style = "forest", scale = 0.3, width = 0.643, height = 0.84, under = true },
}

local function slots_of(n, canvas)
  local out = {}
  for i = 0, n - 1 do
    out[i + 1] = { index = i, display = { pieceId = ("%08d-x"):format(i), title = "Painting " .. i, artistName = "A", slug = "a", artistId = "id",
      description = "d", canvas = type(canvas) == "function" and canvas(i) or canvas or TALL,
      image = { preview = { url = "p", width = 320, height = 450 }, pngUrls = { ["640"] = "u" }, variants = { { url = "v", width = 640, height = 900 } } } } }
  end
  return out
end

local plans = {}
local function build(n, over)
  local args = { slots = slots_of(n), total = n, member = false, doors = MAIN_DOORS }
  for k, v in pairs(over or {}) do args[k] = v end
  local hall = Hall.new(args.doors) -- it gives the doors their labels and Wade his post
  args.doors = Doors.place(hall.door_defs)
  local columns = Doors.columns(args.doors)
  local id = args.total .. "/" .. columns
  plans[id] = plans[id] or Plan.new { slots = args.total, doors = columns }
  args.plan = plans[id]
  return Scene.build(args), args.plan
end

local function sign(scene, key)
  for _, s in ipairs(scene.signs) do if s.key == key then return s end end
end
local function edges(it) return it.x - it.w / 2, it.y - it.h / 2, it.x + it.w / 2, it.y + it.h / 2 end
local function overlap(a, b)
  local ax0, ay0, ax1, ay1 = edges(a)
  local bx0, by0, bx1, by1 = edges(b)
  return ax0 < bx1 - 1e-6 and bx0 < ax1 - 1e-6 and ay0 < by1 - 1e-6 and by0 < ay1 - 1e-6
end

-- What stood in the corridor hall (its last build, 2026-12-22): key, picture and the tap fields.
local CORRIDOR = [[
b1|guest-board|interactive=true
b2l|plaque-l|
b2m|plaque-m|
b2r|plaque-r|
b3|guest-sit|
b4|fun-zone-sign|
c1|cafe-front|
c2|cafe-sign|
c3|cafe-menu|
c4|cafe-poster|interactive=true url=https://buymeacoffee.com/inspiratiq track=cafe_poster
c5|cafe-thanks|
c6|cafe-cat|interactive=true
c62|cafe-cat-2|
c63|cafe-cat-3|
c64|cafe-cat-4|
c7|matcha|interactive=true
d1|atelier-door|interactive=true to=atelier
d2|door-hall-pond-1|interactive=true to=pond
g1|gift-shop|
g2|plaque|
g3l|plaque-l|
g3m|plaque-m|
g3r|plaque-r|
g4|gift-shop-note|
g5|gift-shop-sign|
g6|gift-shop-button|interactive=true url=https://www.inspiratiq.art/ track=gift_shop
g6-art|gift-shop-button|
gd2|door-guide|interactive=true to=pond
k|coin|
kh|coin|interactive=true coin=true
md|member-door|interactive=true to=home member_door=true locked=true title=Your room (locked)
mk|member-padlock|
od|odyssey-door|interactive=true title=The Odyssey Dash
op|odyssey-painting|interactive=true title=Paper Boat Sails
p1|piece-af5e9007|interactive=true title=Jiji Learns to Fish
p4|frame|
pc|atelier-rule-book|
pl|atelier-column|
qop|plaque|
s1|pedestal-1|interactive=true voice=owl
s2|pedestal-2|interactive=true
s3|pedestal-3|interactive=true voice=harp
s4|pedestal-4|interactive=true
s5|pedestal-5|interactive=true
sothebys-desk|sothebys-desk|
]]

test("hall scene: everything the corridor hall had is here, with its picture, flags and links", function()
  local slots = slots_of(12)
  slots[1].display.pieceId, slots[1].display.title = "af5e9007-78f3-401e-bc52-78dc3e339f50", "Jiji Learns to Fish"
  slots[4] = { index = 3, withdrawn = true }
  local new = build(12, { slots = slots, coin = { index = 5, spot = "frame", side = 1, found = false } }).by_key
  local seen = 0
  for key, name, fields in CORRIDOR:gmatch("([^|\n]+)|([^|\n]*)|([^\n]*)\n") do
    local it = new[key]
    ok(it, "missing " .. key)
    seen = seen + 1
    if not key:match("^s%d$") then -- which statue a place holds is the plan's
      eq(it.name, name, key)
      eq(it.interactive == true, fields:find("interactive=true", 1, true) ~= nil, key .. " tap")
      for _, f in ipairs { "to", "url", "track", "title" } do
        local want = f == "title" and fields:match("title=(.+)$") or fields:match("%f[%w]" .. f .. "=(%S+)")
        if want then eq(it[f], want, key .. "." .. f) end
      end
    end
  end
  ok(seen > 40)
  for i = 5, 12 do ok(new["p" .. i].interactive and new["q" .. i], "painting " .. i) end
end)

test("hall scene: a painting carries its preview, variants and png links", function()
  local p = build(2).by_key.p1
  eq(p.preview.url, "p"); eq(p.variants[1].url, "v"); eq(p.urls["640"], "u")
  eq(Scene.preview_of({ preview = { url = "" } }), nil); eq(Scene.preview_of({ preview = { url = "x", width = 0, height = 1 } }), nil)
end)

test("hall scene: number 1 hangs beside the Odyssey door and number 3 is the hero wall, whatever they are called", function()
  local by = build(26, { slots = slots_of(26, function(i) return i == 2 and WIDE or TALL end) }).by_key
  eq(by.p1.room, "pond"); eq(by.od.room, "pond"); eq(by.op.room, "pond")
  ok(by.p1.x < by.od.x and by.od.x < by.op.x)
  -- Low and wide, to sit under the balcony: its lower edge at 152, at most 205 high, so that its title fits too.
  local x, y = Plan.from_room({ x0 = 5000 * U, y0 = 0 }, 680, 152 + 102.5)
  eq(by.p3.room, "great"); near(by.p3.x, x, 1e-9); near(by.p3.y, y, 1e-9)
  near(by.p3.h, 205 * U, 0.02); near(by.p2.h, 463 * U, 1e-9)
end)

test("hall scene: a painting's visitor stands at its own place, on the balcony for the one over it", function()
  local s, plan = build(26)
  for i = 0, 25 do
    local it, at = s.by_key["p" .. i + 1], plan.stances[i]
    eq(it.approach.x, at.x); eq(it.approach.y, at.y)
  end
  near(s.by_key.p8.approach.y, Plan.UPSTAIRS, 1e-9)
  near(s.by_key.p18.approach.x, plan.by_id.east.x0 + 3285 * U, 1e-9)
  near(s.by_key.p3.approach.y, 0, 1e-9)
end)

test("hall scene: every way through has its label and a box to tap; an arch shows the next room", function()
  local slots = slots_of(26)
  slots[1] = nil -- the one beyond the great hall's arch
  local s, plan = build(26, { slots = slots })
  for _, p in ipairs(plan.portals) do
    if p.kind ~= "stair" then
      local way, words = s.by_key["way-" .. p.id], sign(s, "to-" .. p.id)
      eq(way.portal, p.id); ok(way.interactive and way.pick_only)
      near(way.approach.x, p.x, 1e-9); near(way.approach.y, p.y, 1e-9)
      eq(words.text, p.label)
      local r, x0, y0, x1, y1 = plan.by_id[p.room], edges(way)
      ok(x0 >= r.x0 and x1 <= r.x1 and words.x - words.w / 2 >= r.x0 and words.x + words.w / 2 <= r.x1, "inside the room " .. p.id)
      if p.kind == "runner" then ok(y1 <= p.y + 1e-9 and y0 < p.y - 40 * U and words.y + words.h / 2 < p.y, "at the front, below the feet " .. p.id) end
      eq(words.exit ~= nil, p.kind == "runner", p.id)
      if words.exit then
        local e = words.exit
        ok(e.off - e.w / 2 >= words.w / 2 and p.x - e.off - e.w / 2 >= r.x0 and p.x + e.off + e.w / 2 <= r.x1, "its arrows are beside the name, in the room")
        ok(Signs.at_exit(e, p.x + 80 * U, p.y) and not Signs.at_exit(e, p.x + 100 * U, p.y) and not Signs.at_exit(e, p.x, p.y + U), "and grow where Down takes it")
      end
      if p.kind == "arch" then ok(words.y - words.h / 2 > y1, "over the arch") end
      if p.kind == "side" then ok(math.abs(words.x - p.x) < 200 * U and words.y > p.y + 200 * U, "on the wall near the end") end
    end
    local seen = s.by_key["glimpse-" .. p.id]
    eq(seen ~= nil, p.kind == "arch", p.id)
    if seen then
      ok(not seen.interactive and not seen.piece_id)
      ok(seen.y + seen.h / 2 < p.y + p.h and seen.y - seen.h / 2 > p.y and math.abs(seen.x - p.x) + seen.w / 2 < p.w / 2, "inside the opening")
      if seen.name:find("^piece") or seen.name:find("^frame") then ok(seen.y - seen.h / 2 > p.y + 126.5 * U, "over the far skirting " .. p.id) end
    end
  end
  eq(s.by_key["glimpse-great-pond"].name, "frame")
  local full, few = build(26).by_key, build(8).by_key
  eq(full["glimpse-great-pond"].name, full.p1.name)
  -- Nothing hangs in the first works' cafe, and never anything in the gift shop or by the photo booth.
  eq(few["glimpse-foyer-cafe"].name, "cafe-front"); eq(full["glimpse-foyer-cafe"].name, full.p13.name)
  eq(full["glimpse-great-west"].name, full.p2.name)
  local gone = slots_of(8); gone[1] = { index = 0, withdrawn = true }
  ok(build(8, { slots = gone }).by_key["glimpse-great-pond"].name ~= "frame", "a withdrawn place is no glimpse")
end)

test("hall scene: every stair can be tapped in each of its rooms, and says where it leads", function()
  local s, plan = build(8)
  local function names(n) return sign(s, "up-" .. n).text .. "/" .. sign(s, "down-" .. n).text end
  eq(names(1), "Great hall balcony/Great hall"); eq(names(2), "Fun Zone/Café & gift shop"); eq(names(3), "East gallery/Pond gallery")
  for n, st in ipairs(plan.stairs) do
    local foot, top = s.by_key["stair-" .. n], s.by_key["stair-" .. n .. "-top"]
    eq(foot.stair, n); eq(foot.room, st.room); near(foot.approach.x, st.x, 1e-9); near(foot.approach.y, 0, 1e-9)
    eq(Hit.pick(s.items, st.x, 200 * U), foot)
    eq(top ~= nil, st.room ~= st.to)
    if top then
      eq(top.stair, n); eq(top.room, st.to); near(top.approach.x, st.top_x, 1e-9); near(top.approach.y, st.top_y, 1e-9)
      eq(Hit.pick(s.items, st.top_x, st.top_y - 20 * U), top)
    end
  end
end)

test("hall scene: only what is on the visitor's floor responds, on through the rooms that adjoin there", function()
  local s, plan = build(26)
  local by = s.by_key
  local function at(id) -- the middle of a destination's floor
    for _, d in ipairs(plan.destinations) do if d.id == id then return (d.x0 + d.x1) / 2, d.y end end
  end
  local function answers(key, id) local x, y = at(id); return Scene.responds(plan, by[key], x, y) end
  ok(answers("p3", "great") and answers("p3", "foyer") and not answers("p3", "balcony") and not answers("p3", "fun"))
  ok(answers("p8", "balcony") and answers("p8", "fun") and not answers("p8", "great") and not answers("p8", "foyer"))
  ok(answers("p4", "cafe") and answers("g1", "pond") and not answers("p4", "great"), "an arch joins no floors")
  ok(not answers("booth-santa", "west") and not answers("p6", "balcony"), "a closed wall")
  ok(answers("way-great-pond", "great") and not answers("way-great-pond", "balcony"))
  ok(answers("way-great-west", "balcony") and not answers("way-great-west", "great"))
  for _, id in ipairs { "great", "foyer", "balcony", "fun" } do ok(answers("stair-1", id), id) end
  ok(not answers("stair-1", "pond"))
  ok(answers("stair-2", "cafe") and not answers("stair-2", "fun") and answers("stair-2-top", "fun") and not answers("stair-2-top", "cafe"))
  local st = plan.stairs[1]
  ok(Scene.responds(plan, by.p3, st.x + 9 * U, 100 * U) and Scene.responds(plan, by.p8, st.x + 27 * U, 300 * U), "half-way up, the floor changes")
end)

test("hall scene: slots: missing, withdrawn, past the end, and gaps move nothing", function()
  local full = build(26).by_key
  local slots = slots_of(26)
  slots[5], slots[9] = nil, { index = 8, withdrawn = true, canvas = WIDE }
  slots[30] = slots_of(30)[30]
  local s = build(26, { slots = slots })
  local by = s.by_key
  ok(by.p5.loading and not by.p5.interactive); eq(by.p5.name, "frame"); eq(by.q5, nil); eq(sign(s, "t5"), nil)
  ok(by.p9.withdrawn and not by.p9.interactive); eq(by.p9.name, "frame-landscape"); eq(by.q9, nil)
  eq(Taps.react(by.p9).open, nil)
  eq(by.p30, nil); eq(by.p27, nil)
  for i = 1, 26 do near(by["p" .. i].x, full["p" .. i].x, 1e-9) end
  eq(build(0, { slots = {} }).by_key.p1, nil)
end)

test("hall scene: 0, 1, 26, 27 and 60 places keep every shop, statue and door where it was", function()
  local first = build(0).by_key
  for _, n in ipairs { 1, 26, 27, 60 } do
    local s = build(n)
    local count, seen = 0, {}
    for _, it in ipairs(s.items) do
      ok(not seen[it.key], "twice " .. it.key); seen[it.key] = true
      eq(s.by_key[it.key], it)
      if it.piece_id then count = count + 1 end
      ok(it.x and it.y and it.w > 0 and it.h > 0 and it.z and it.fx and it.fy and it.room and it.approach.x and it.approach.y, it.key)
      ok(it.z > -176 and it.z < 23.9, "in the camera's range " .. it.key)
    end
    eq(count, n)
    -- What an arch shows of the next room is its painting, once it has one.
    for key, it in pairs(first) do if not key:find("^glimpse") then near(s.by_key[key].x, it.x, 1e-9, key); near(s.by_key[key].y, it.y, 1e-9, key) end end
  end
end)

local EXTRA = { MAIN_DOORS[1], MAIN_DOORS[2] }
for i = 1, 5 do EXTRA[#EXTRA + 1] = { id = "x" .. i, to = "atelier", x = i, style = i % 2 == 0 and "forest" or "gallery", scale = i / 2, label = "Extra door " .. i,
  guide = i > 3 and { npc = "percy", lines = {} } or nil } end

test("hall scene: nothing hung overlaps a door, a sign or another painting, whatever the shapes", function()
  for _, canvas in ipairs { TALL, WIDE, { w = 5, h = 1 }, { w = 1, h = 4 } } do
    local s, plan = build(60, { slots = slots_of(60, canvas), doors = EXTRA })
    local hung = {}
    for _, it in ipairs(s.items) do
      if it.piece_id or it.key == "op" or it.key == "od" or it.key == "md" or it.key:match("^d%d+$") or it.under then hung[#hung + 1] = it end
    end
    -- What stands on the floor may hide no name of a way, and a stair none at all.
    for _, g in ipairs(s.signs) do
      if g.kind == "door" then
        hung[#hung + 1] = g
        for _, st in ipairs(plan.stairs) do
          local x = g.room == st.room and st.x or g.room == st.to and st.top_x
          ok(not x or g.y - g.h / 2 > 479 * U and g.key == "up-1" or g.room == "great" and math.abs(g.x - x) > g.w / 2 + 150 * U or g.y > Shell.STAIR_DOOR.top * U or math.abs(g.x - x) >= g.w / 2 + 187 * U, g.key .. " behind the stair")
        end
      end
    end
    for i, a in ipairs(hung) do
      for j = i + 1, #hung do
        local b = hung[j]
        -- A door's own clear edge may pass under its own sign.
        if not (a.key == b.key or a.key == "od" and b.key == "the-odyssey-dash") then ok(not overlap(a, b), a.key .. " over " .. b.key) end
      end
    end
  end
end)

test("hall scene: a visitor can walk to everything there is to tap", function()
  local s, plan = build(60, { doors = EXTRA })
  local from = plan.places.entrance
  for _, it in ipairs(s.items) do
    ok(Floor.contains(plan, it.approach.x, it.approach.y, 1e-6), "off the floor: " .. it.key)
    if it.interactive then ok(#Floor.path(plan, from.x, from.y, it.approach.x, it.approach.y) > 0, "no way to " .. it.key) end
  end
end)

test("hall scene: the coin is always one, reachable and tappable, wherever it was hidden", function()
  local from
  local slots = slots_of(26)
  slots[9] = { index = 8, withdrawn = true }
  for index = 0, 25 do
    for _, spot in ipairs { "frame", "pedestal" } do
      for _, side in ipairs { -1, 1 } do
        local coin = { index = index, spot = spot, side = side, found = false }
        local s, plan = build(26, { slots = slots, coin = coin })
        from = plan.places.entrance
        local where, tap = spot .. index .. "/" .. side, nil
        for _, it in ipairs(s.items) do if it.coin then ok(not tap, "two coins"); tap = it end end
        ok(tap and tap.interactive, "no coin " .. where)
        eq(Hit.pick(s.items, tap.x, tap.y).coin, true, where)
        ok(plan.room_at(tap.x, tap.y), "outside " .. where)
        ok(#Floor.path(plan, from.x, from.y, tap.approach.x, tap.approach.y) > 0, "no way to the coin " .. where)
      end
    end
  end
  local coin = { index = 3, spot = "frame", side = 1, found = true }
  local by = build(26, { coin = coin }).by_key
  ok(by.k and not by.kh and not by.k.interactive)
  coin.spot = "pedestal"; by = build(26, { coin = coin }).by_key
  ok(by.k and not by.k.coin and not by.k.interactive)
  coin.gone = true
  eq(build(26, { coin = coin }).by_key.k, nil)
  -- Its painting's page has not come yet: no coin, rather than one that moves.
  local early = slots_of(26); early[4] = nil
  eq(build(26, { slots = early, coin = { index = 3, spot = "frame", side = 1 } }).by_key.k, nil)
end)

test("hall scene: what stands behind a counter is behind it, what is on it in front", function()
  local by = build(26).by_key
  ok(by["help-cat-1"].z < by["help-center"].z)
  ok(by.c6.z < by.c1.z); ok(by.c7.z > by.c1.z); ok(by.pc.z > by.pl.z)
  for _, name in ipairs { "party", "glasses", "moustache", "bow" } do ok(by["booth-" .. name].z > by["booth-table"].z, name) end
  ok(by["booth-santa"].z > by["booth-stage"].z)
  -- The visitor at the counter stands in front of it all.
  for _, key in ipairs { "c7", "help-center", "s1" } do ok(Plan.z() > by[key].z, key) end
  -- And everyone, up on the stairs too, in front of all that stands or hangs.
  for _, it in pairs(by) do ok(it.guide or it.z > Plan.Z.floor and it.z <= Plan.Z.stair, it.key) end
end)

test("hall scene: twelve statues in the plan's order, with their voices and helmets", function()
  local by = build(26).by_key
  local voices = { ["pedestal-1"] = "owl", ["pedestal-3"] = "harp" }
  for i = 1, 12 do
    local s = by["s" .. i]
    eq(s.stand, i - 1); eq(s.voice, voices[s.name]); eq(s.holds_helm, s.name == "pedestal-4")
  end
  eq(by.s13, nil)
end)

test("hall scene: a picture's painted part has the plan's height and stands on its foot", function()
  local by = build(26).by_key
  local wx, wy = by.md.fx, by.md.fy
  near(by.md.h * 805 / 813, 251 * U, 1e-9)
  near(by.md.y - by.md.h / 2 + by.md.h * 4 / 813, wy + 49.5 * U, 1e-9) -- in the wall; four clear rows at its foot
  near(by.md.x + by.md.w * (5 + 506 / 2 - 515 / 2) / 515, wx, 1e-9)
  near(by.g6.h, 39 * U, 1e-9); near(by["g6-art"].h * 102 / 105, 39 * U, 1e-9)
end)

test("hall scene: the member's door: locked for a guest, the member's own glowing name for a member", function()
  local guest = build(1)
  ok(guest.by_key.mk and guest.by_key.md.locked); eq(guest.by_key.md.title, "Your room (locked)")
  eq(sign(guest, "md").text, "Your Room"); ok(not sign(guest, "md").glow)
  local member = build(1, { member = true, member_sign = { label = "Bartholomew's Tiny Room" } })
  ok(not member.by_key.mk and not member.by_key.md.locked)
  local s = sign(member, "md")
  ok(s.glow); eq(#s.lines, 2); eq(s.lines[1], "BARTHOLOMEW'S")
  eq(#sign(guest, "the-odyssey-dash").lines, 1)
  eq(sign(build(1, { member = true }), "md").text, "Your Room")
end)

test("hall scene: doors stand at their anchors with their signs; a guide keeps his door", function()
  local s, plan = build(1, { doors = EXTRA })
  local by = s.by_key
  near(by.d1.fx, plan.places.atelier.x, 1e-9); near(by.d2.fx, plan.places.pond.x, 1e-9)
  near(by.d2.h, 284 * U, 1e-9) -- the stored scale and `under` mean nothing at a main anchor
  eq(sign(s, "d1").text, "Costume Atelier"); eq(sign(s, "d2").text, "Lily Pond"); eq(sign(s, "d4").text, "Extra door 2")
  eq(by.gd2.fx, plan.people.moss.x); eq(by.gd2.fy, plan.people.moss.y); eq(by.gd2.spot.npc, "moss")
  for i = 3, 7 do
    eq(by["d" .. i].room, i == 7 and "doors-1" or i < 6 and "doors-0" or by["d" .. i].room)
    ok(by["d" .. i].h <= 284.3 * U * 1024 / 837 + 1e-9)
  end
  ok(by.gd6 and not by.d6.interactive and by.d3.interactive)
end)

test("hall scene: every painting has its plaque centred under it", function()
  local s = build(26)
  for _, k in ipairs { "p", "op" } do
    for i = 1, k == "p" and 26 or 1 do
      local it, q = s.by_key[k == "p" and "p" .. i or k], s.by_key[k == "p" and "q" .. i or "qop"]
      eq(q.under, it.key); near(q.x, it.x, 1e-9); ok(q.y + q.h / 2 < it.y - it.h / 2, it.key)
    end
  end
end)

test("hall scene: the residents, the sample coin and the art that was never drawn are left out", function()
  for _, it in ipairs(build(26).items) do
    ok(not it.name:find("npc") and not it.name:find("bench") and not it.name:find("stool") and it.key ~= "coin", it.key)
  end
end)

test("hall scene: rebuilding for 60 paintings is quick", function()
  local args = { plan = Plan.new { slots = 60, doors = 0 }, slots = slots_of(60), total = 60, doors = Doors.place(Hall.new(MAIN_DOORS).door_defs),
    coin = { index = 4, spot = "frame", side = 1 } }
  local function time(change)
    local t = os.clock()
    for _ = 1, 50 do
      if change then args.slots = slots_of(60) end
      Scene.build(args)
    end
    return (os.clock() - t) / 50
  end
  local t = os.clock()
  local before = Scene.build(args).by_key
  local first = os.clock() - t
  local fresh, again = time(true), time(false)
  if os.getenv("TM_TIMES") then print(("hall scene: first build %.2f ms, 60 new slots %.3f ms, nothing new %.3f ms"):format(first * 1e3, fresh * 1e3, again * 1e3)) end
  ok(fresh < 0.02, "a rebuild took " .. fresh .. " s") -- far above what it takes, so a busy machine passes
  -- A slot fetched again, now withdrawn, is seen; the rest stay the same tables.
  local kept = Scene.build(args).by_key
  args.slots[2] = { index = 1, withdrawn = true }
  local after = Scene.build(args).by_key
  ok(before.p2.piece_id and after.p2.withdrawn and not after.q2); eq(after.p1, kept.p1)
end)

test("hall scene: every signpost's boards point the way their walk sets off, and a tap on one goes to its place", function()
  local s, plan = build(26)
  eq(#plan.posts, 8)
  for i, post in ipairs(plan.posts) do
    ok(plan.surface_at(post.x, post.floor), post.id)
    for n, to in ipairs(post.to) do
      local it, place = s.by_key[post.id .. "-" .. n], plan.places[to.place]
      ok(place and it, post.id .. " " .. to.text)
      near(it.go.x, place.x, 1e-9) near(it.go.y, place.y, 1e-9)
      local x, tx = post.x, Floor.path(plan, post.x, post.floor, place.x, place.y)
      for _, leg in ipairs(tx) do if math.abs(leg.x - x) > U then eq(it.x < x, leg.x < x, post.id .. " " .. to.text) break end end
      eq(Hit.pick(s.items, it.x, it.y), it, post.id .. " " .. to.text)
    end
  end
end)

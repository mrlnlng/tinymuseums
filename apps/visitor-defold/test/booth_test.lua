local Booth = require "lua.booth"
local Hall = require "lua.hall"
local Peers = require "lua.presence_peers"
local Wire = require "lua.presence_wire"
local b = { height = 1.36, width = 0.94, centerY = 0.12, z = 0.7 }

test("booth: its posts stand clear of the pillar, and its rug of the atelier door", function()
  ok(Booth.X + 2.15 < Hall.PILLAR.x)
  ok(Booth.X - 2.95 > Hall.GALLERY_DOOR.x + Hall.GALLERY_DOOR.height * Hall.GALLERY_DOOR.aspect / 2)
end)

test("booth: depth opens inside and every way out lands on the hall's line", function()
  for _, want in ipairs({ 1, -1 }) do
    local s = Booth.new()
    for _ = 1, 120 do Booth.step(s, 1 / 60, want, Booth.X) end
    near(s.d, want, 1e-6)
    -- Walking out with the key still held.
    local x, last = Booth.X, s.d
    while Booth.inside(x) do
      x = x + 3.4 / 60
      Booth.step(s, 1 / 60, want, x)
      ok(math.abs(s.d - last) < 0.2, "no snap at the edge")
      last = s.d
    end
    eq(s.d, 0)
    ok(Booth.body(b, s.d) == b)
  end
end)

test("booth: a tap on the carpet is the depth whose feet land there, and steering gets there", function()
  local line = b.centerY - b.height / 2
  for _, d in ipairs({ -1, -0.4, 0.5, 1 }) do
    local lift = Booth.place(d)
    local goal = Booth.carpet_at(Booth.X, line + lift, line)
    near(goal, d, 1e-6)
    local s = Booth.new()
    for _ = 1, 240 do Booth.step(s, 1 / 60, Booth.steer(s, goal) or 0, Booth.X) end
    near(s.d, d, 0.04)
  end
  eq(Booth.carpet_at(Booth.X, 1.5, line), nil, "the backdrop is no floor")
  eq(Booth.carpet_at(Booth.X + 3, line, line), nil)
end)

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

test("booth: farther back is higher and smaller, nearer is lower and larger, feet on the lift", function()
  local back, front = Booth.body(b, 1), Booth.body(b, -1)
  ok(back.height < b.height and front.height > b.height)
  local function feet(f) return f.centerY - f.height / 2 end
  ok(feet(back) > feet(b) and feet(front) < feet(b))
  ok(feet(back) < 0, "still on the floor")
  near(feet(back) - feet(b), (Booth.place(1)), 1e-9)
end)

test("booth: depth survives the wire, and outside the booth a peer is on the line", function()
  for _, d in ipairs({ -1, -0.4, 0, 0.7, 1 }) do near(Booth.peer_depth(Booth.wire(d), Booth.X), d, 0.003) end
  ok(Booth.wire(-1) > 0)
  eq(Booth.peer_depth(1, 4), 0)
  local peers = Peers.new(Booth.LINE)
  peers:heard({ pid = "aaaaaaaa", seq = 1, x = 0, vx = 0, facing = 1, look = { kind = "bunny" } }, 0)
  eq(peers:visitors(1)[1].d, Booth.LINE)
  eq(peers:visitors(1)[1].props, 0)
end)

test("booth: nearer visitors draw in front, and off the booth the order is the hall's", function()
  local X = Booth.X
  local z = Booth.peer_layers({ { pid = "a", x = X, d = 1 }, { pid = "b", x = X, d = 0.01 }, { pid = "c", x = X, d = 0.2 } }, 0, 0.7, 0.028)
  ok(z.a < 0.7 and z.c > 0.73 and z.b > z.c and z.b < Booth.Z.table)
  z = Booth.peer_layers({ { pid = "a", x = 0, d = 0.5 }, { pid = "b", x = 1, d = 0.5 } }, 0, 0.7, 0.028)
  near(z.a, 0.68, 1e-9); near(z.b, 0.652, 1e-9)
end)

test("booth: a prop goes on and off, and one hat replaces the other", function()
  local p = Booth.toggle(Booth.toggle(0, "santa"), "glasses")
  ok(Booth.wears(p, "santa") and Booth.wears(p, "glasses") and not Booth.wears(p, "party"))
  p = Booth.toggle(p, "party")
  ok(Booth.wears(p, "party") and not Booth.wears(p, "santa") and Booth.wears(p, "glasses"))
  eq(Booth.toggle(Booth.toggle(p, "party"), "glasses"), 0)
end)

test("booth: every prop answers a tap on its middle", function()
  local Art = require "lua.booth_art"
  for _, name in ipairs(Booth.PROPS) do eq(Booth.prop_at(Booth.X + Art.pieces[name].x, Booth.FOOT + Art.pieces[name].y), name) end
  eq(Booth.prop_at(0, 1), nil)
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
    local p = Booth.photo(s[1], s[2])
    near(p.w / p.h, s[1] / s[2], 1e-9)
    ok(p.x - p.w / 2 <= Booth.X - 2.9 and p.x + p.w / 2 >= Booth.X + 2.9)
    ok(p.y - p.h / 2 <= Booth.FOOT - 1.02 and p.y + p.h / 2 >= Booth.FOOT + 4.22)
    for _, v in ipairs(p.crop) do ok(v >= -1e-9 and v <= 1 + 1e-9) end
  end
end)

test("booth: the hall tells its NPCs not to stop there", function()
  local Places, Wander = require "lua.npc_places", require "lua.npc_wander"
  local info = Places.hall_info({ centerX = { 8 }, pedestalX = {}, totalLength = 20 }, Hall.GALLERY_DOOR.x)
  ok(Wander.pass_by(info, Booth.X) and Wander.pass_by(info, Booth.X + 2.5))
  for _, p in ipairs(info.places) do ok(not Wander.pass_by(info, p.x), p.kind) end
end)

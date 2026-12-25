local Hall = require "lua.hall"
local Layout = require "lua.layout"
local C = require "lua.config"
local Window = require "lua.hall_window"
local NpcPlaces = require "lua.npc_places"
local Layers = require "lua.layers"

local function page(epoch, from, n, next_index)
  local slots = {}
  for i = 0, n - 1 do
    local portrait = (from + i) % 3 ~= 2
    slots[#slots + 1] = { index = from + i, display = { pieceId = ("%08d-x"):format(from + i), title = "t",
      canvas = portrait and { w = 2.0525, h = 2.9 } or { w = 2.9, h = 2.0525 } } }
  end
  return { epochId = epoch, slots = slots, nextIndex = next_index }
end

local DOORS = { { x = -3.6, width = 1.958, height = 2.8, under = false }, { x = 17.3, width = 0.564, height = 0.84, under = true } }

test("hall: pages add slots by index, and the layout grows to a complete hall", function()
  local h = Hall.new(DOORS)
  eq(h:add_page(page(33, 0, 12, 12)), "ok")
  local l1 = h:build()
  eq(#l1.centerX, 12); eq(l1.giftShopX, nil)
  h:add_page(page(33, 0, 12, 12)) -- a repeat changes nothing
  eq(#h:build().centerX, 12)
  h:add_page(page(33, 12, 12, 24)); h:add_page(page(33, 24, 2, nil))
  ok(h:complete())
  local l, items = h:build()
  eq(#l.centerX, 26); ok(l.giftShopX ~= nil)
  for i = 1, 12 do eq(l.centerX[i], l1.centerX[i]) end -- earlier paintings never move
  local paintings = 0
  for _, it in ipairs(items) do if it.piece_id then paintings = paintings + 1 end end
  eq(paintings, 26)
end)

test("hall: the cafe, guest board, gift shop and doors stand where the layout puts them", function()
  local h = Hall.new({ { id = "atelier", to = "atelier", x = -3.6, style = "gallery", scale = 1, width = 1.958, height = 2.8, under = false },
    { id = "hall-pond-1", x = 17.3, style = "forest", scale = 0.3, width = 0.564, height = 0.84, under = true } })
  h:add_page(page(33, 0, 12, 12))
  local _, partial = h:build()
  local by = {}
  for _, it in ipairs(partial) do by[it.key] = it end
  ok(not by.g1) -- no gift shop until the hall is complete
  h:add_page(page(33, 12, 2, nil))
  local l, items = h:build()
  by = {}
  for _, it in ipairs(items) do by[it.key] = it end
  eq(by.c1.x, l.cafeX); eq(by.c1.remote, "pieces/scenery-cafe-front")
  eq(by.b1.x, l.guestBoardX); eq(by.g1.x, l.giftShopX)
  local desk, seller = by["sothebys-desk"]
  for _, npc in ipairs(NpcPlaces.hall_keepers(l)) do
    if npc.id == "sprig" then seller = npc end
  end
  eq(desk.x, seller.x)
  eq(desk.remote, nil) -- bundled on native and web
  ok(desk.x - desk.w / 2 > by.b3.x + by.b3.w / 2, "clear of the guest seating")
  ok(desk.z > Layers.COUNTER_KEEPER and desk.z < Layers.PLAYER, "covers the keeper, behind the visitor")
  ok(seller.counter_top > seller.floor_y and seller.counter_top < seller.floor_y + 0.35, "only hides the lower body")
  -- The sign stretches its middle only: three slices meeting edge to edge, 1.993 wide in all.
  local L, M, R = by.b2l, by.b2m, by.b2r
  ok(math.abs((L.x - L.w / 2) + 1.993 - (R.x + R.w / 2)) < 1e-9 and math.abs(L.x + L.w / 2 - (M.x - M.w / 2)) < 1e-9)
  eq(L.w, R.w)
  -- The lobby arch is fixed hall art now (not a streamed piece), so it cannot come back turned.
  eq(by.d1.remote, nil); eq(by.d1.z, 0.2); eq(by.d1.name, "atelier-door")
  ok(by.d1.interactive); eq(by.d1.mask, false)
  eq(by.d1.to, "atelier"); eq(by.d2.remote, "pieces/scenery-pond-forest-door"); eq(by.d2.z, -0.42) -- set into the wall, its foot behind the floor
  ok(math.abs(by.d2.y - (Layout.HALL_DOOR_FOOT + 0.42)) < 1e-9)
end)

test("hall: a page from another epoch resets the walk", function()
  local h = Hall.new(DOORS)
  h:add_page(page(33, 0, 12, 12))
  eq(h:add_page(page(34, 12, 12, 24)), "reset")
  eq(#h:known(), 0); eq(h.next_index, 0)
end)

test("hall: the painting over the pond door hangs higher; pedestals cycle through five sprites", function()
  local h = Hall.new(DOORS)
  h:add_page(page(33, 0, 12, nil))
  local l, items = h:build()
  local lifted = 0
  for i = 1, #l.lift do if l.lift[i] > 0 then lifted = lifted + 1 end end
  eq(lifted, 1)
  local seen = {}
  for _, it in ipairs(items) do if it.name:match("^pedestal") then seen[#seen + 1] = it.name end end
  ok(#seen >= 2); eq(seen[1], "pedestal-1"); eq(seen[2], "pedestal-2")
end)

test("hall: next page wanted near the known end, once at a time", function()
  local h = Hall.new(DOORS)
  h:add_page(page(33, 0, 12, 12))
  local l = h:build()
  ok(not h:wants_page(0, l))
  ok(h:wants_page(l.totalLength - 5, l))
  -- scene.ts needsMore: PREFETCH before the last known painting's centre, not the floor's end.
  local last_center = l.centerX[#l.centerX]
  local at = last_center - Hall.PREFETCH
  ok(not h:wants_page(at - 0.01, l))
  ok(h:wants_page(at + 0.01, l))
  h.loading = true
  ok(not h:wants_page(l.totalLength - 5, l))
end)

test("hall: live doors replace the bundled ones and move the paintings round them", function()
  local h = Hall.new({})
  h:add_page(page(33, 0, 6, nil))
  local before = h:build().centerX[2]
  h:set_doors({ { x = before, width = 1.5, height = 2.8, under = false } })
  ok(h:build().centerX[2] > before)
end)

test("hall: a withdrawn slot keeps its place and shows only an empty frame", function()
  local h = Hall.new(DOORS)
  h:add_page(page(33, 0, 4, nil))
  local before = h:build().centerX
  local p = page(33, 1, 1, nil)
  p.slots[1] = { index = 1, display = nil, withdrawn = true, canvas = { w = 2.0525, h = 2.9 } }
  h:add_page(p)
  local l, items = h:build()
  for i = 1, 4 do eq(l.centerX[i], before[i]) end -- nothing on the wall moves
  local slot1 = {}
  for _, it in ipairs(items) do if it.key == "p2" or it.key == "q2" then slot1[it.key] = it end end
  ok(slot1.p2.withdrawn); eq(slot1.p2.remote, nil); eq(slot1.p2.interactive, false); eq(slot1.q2, nil)
end)

test("hall: a withdrawn slot never framed takes the usual portrait size", function()
  local h = Hall.new({})
  h:add_page({ epochId = 33, nextIndex = nil, slots = { { index = 0, withdrawn = true, canvas = nil } } })
  local l, items = h:build()
  eq(#l.centerX, 1); ok(items[1].h > items[1].w)
end)

test("hall window: the safe camera span ends at the items' real edges, not at a movement step", function()
  local items = { { x = 0, w = 2 }, { x = 10, w = 4 }, { x = -10, w = 2 } }
  -- Window [cx - 5, cx + 5]: only the centre item overlaps at cx 0. The next edge to cross moving
  -- right is the wide item's left edge (8): cx = 3 touches it, 3.01 does not; moving left the small
  -- item's right edge (-9) is reached at cx = -4.
  local lo, hi = Window.bounds(items, 0, 5)
  near(lo, -4, 1e-9); near(hi, 3, 1e-9)
  ok(not Window.stale(lo, hi, 0))
  ok(not Window.stale(lo, hi, 2.99))
  ok(not Window.stale(lo, hi, -3.99))
  ok(Window.stale(lo, hi, 3.01))
  ok(Window.stale(lo, hi, -4.01))
  -- The bounds agree with Hall.near: a touch past either real edge adds the item. The edge itself is
  -- treated as safe (the camera never rests exactly on it; the next frame past it refreshes).
  eq(#Hall.near(items, 0, 5), 1)
  ok(not Window.stale(lo, hi, hi))
  eq(#Hall.near(items, hi + 0.01, 5), 2)
  ok(not Window.stale(lo, hi, lo))
  eq(#Hall.near(items, lo - 0.01, 5), 2)
  -- A narrow item between two wide ones crops at its own edge, not at a fixed threshold.
  local narrow = { { x = 0, w = 0 }, { x = 6, w = 0 } }
  local lo2, hi2 = Window.bounds(narrow, 0, 5)
  near(hi2, 1, 1e-9) -- the item ahead enters at its own left edge
  near(lo2, -5, 1e-9) -- there is nothing behind, so the current item leaves at its own right edge
end)

test("hall window: every invalidation trigger is pending until taken", function()
  local s = Window.new()
  ok(not Window.pending(s))
  for _, reason in ipairs({ "page", "epoch", "overlay", "resize", "art", "window" }) do
    Window.invalidate(s, reason)
    ok(Window.pending(s))
    ok(Window.take(s))
    ok(not Window.pending(s))
  end
  -- A painting going placeholder -> preview -> ready is the art trigger even when no bound is crossed.
  Window.invalidate(s, "art")
  ok(s.art and Window.pending(s))
  ok(not pcall(Window.invalidate, s, "nope"))
end)

test("hall: near() keeps items overlapping the window", function()
  local items = { { x = 0, w = 2 }, { x = 10, w = 2 }, { x = 5, w = 8 } }
  eq(#Hall.near(items, 0, 1), 2)
  eq(#Hall.near(items, 20, 1), 0)
end)

test("hall: a live page's PNG tier addresses travel with the painting", function()
  local h = Hall.new({})
  local p = page(33, 0, 1, nil)
  p.slots[1].display.image = { pngUrls = { ["640"] = "https://m/a@640.png", ["1024"] = "https://m/a@1024.png" } }
  h:add_page(p)
  local _, items = h:build()
  for _, it in ipairs(items) do
    if it.piece_id then eq(it.urls["1024"], "https://m/a@1024.png") end
  end
end)

test("hall: the guest board's computer answers taps over its screen only", function()
  local h = Hall.new({})
  h:add_page(page(33, 0, 12, 12)); h:add_page(page(33, 12, 2, nil))
  local _, items = h:build()
  local b3
  for _, it in ipairs(items) do if it.key == "b3" then b3 = it end end
  local function at(u, v) return b3.x - b3.w / 2 + u * b3.w, b3.y - b3.h / 2 + v * b3.h end
  ok(Hall.computer_at(items, at(0.7, 0.5)))
  ok(not Hall.computer_at(items, at(0.3, 0.5))) -- the beanbag
  ok(not Hall.computer_at(items, at(0.7, 0.8)))
  ok(not Hall.computer_at({}, 0, 0))
end)

test("hall: the camera reaches past the floor at the entrance, and the door signs are named", function()
  -- room.ts cameraBounds.minX was lobbyX - max(door width, lobby sign width) / 2 - 0.15; the member door
  -- left of that arch moves it to its own left edge, 0.15 past.
  near(Hall.camera_min_x(), -11.55 - 3.1 * 515 / 813 / 2 - 0.15, 1e-9)
  ok(Hall.camera_min_x() < -9.1 - 1.977 / 2 - 0.15)
  local h = Hall.new({ { id = "atelier", to = "atelier", x = -9.1, width = 1.958, height = 2.8, under = false } })
  eq(h.door_defs[1].label, "Costume Atelier")
  local pond = Hall.new({ { id = "hall-pond-1", to = "pond", x = 17.3, width = 0.564, height = 0.84, under = true } })
  eq(pond.door_defs[1].label, nil) -- doorName only names a door the museum as built labelled
end)

test("hall: the lobby pillar and cushion stand by the entrance, and the cat draws over its menu", function()
  local h = Hall.new(DOORS)
  h:add_page(page(33, 0, 12, 12))
  local _, items = h:build()
  local by = {}
  for _, it in ipairs(items) do by[it.key] = it end
  eq(by.pl.name, "atelier-column"); near(by.pl.x, -1.84, 1e-9); near(by.pl.z, 0.3, 1e-9)
  eq(by.pc.name, "atelier-rule-book"); near(by.pc.x, -1.84, 1e-9); near(by.pc.z, 0.32, 1e-9)
  ok(by.pc.y > by.pl.y)
  ok(by.c6.z > by.c3.z) -- the web draws the cat after the menu board; Defold orders by z
  ok(by.c6.z < by.c1.z) -- and behind the counter's glass
end)

test("hall: every scene thing stays behind the visitor", function()
  local Layers = require "lua.layers"
  local h = Hall.new(DOORS)
  h:add_page(page(33, 0, 26, nil))
  local _, items = h:build()
  for _, it in ipairs(items) do
    ok((it.z or 0) < Layers.PLAYER, ("%s z=%s is under the visitor"):format(it.key or it.name or "item", tostring(it.z)))
  end
end)

test("hall: a live first page with no slots trims the bundled hall instead of aborting", function()
  -- A 200 answer is the live first page even when it carries no slots field (L2): the extra bundled
  -- slots go, and the trim does not index nil inside the HTTP callback.
  local h = Hall.new(DOORS)
  h:add_page(page(33, 0, 12, 12))
  eq(#h.slots, 12)
  h:trim_slots({ epochId = 33 })
  eq(#h.slots, 0)
  eq(#h:known(), 0)
end)

test("hall: the Odyssey Dash door stands just right of Jiji Learns to Fish, and the paintings after it make room", function()
  local p = page(33, 0, 12, nil)
  local plain = Hall.new(DOORS); plain:add_page(p)
  local before = plain:build()
  local _, plain_items = plain:build()
  for _, it in ipairs(plain_items) do ok(not it.odyssey) end -- no Jiji on the wall, no door
  p = page(33, 0, 12, nil)
  p.slots[1].display.pieceId = Hall.ODYSSEY_DOOR.piece_id
  local h = Hall.new(DOORS); h:add_page(p)
  local l, items = h:build()
  local door
  for _, it in ipairs(items) do if it.odyssey then door = it end end
  ok(door ~= nil); eq(door.remote, "pieces/scenery-odyssey-door"); ok(door.interactive); eq(door.to, nil)
  eq(l.odysseyX, door.x)
  eq(l.centerX[1], before.centerX[1]) -- Jiji keeps its place
  local w1 = 2.0525 * 1.28
  local gap = door.x - door.w / 2 - (l.centerX[1] + w1 / 2)
  ok(gap > 0.45 and gap < 0.6) -- beside it, a door's clearance away
  ok(math.abs(door.y - door.h / 2 - Layout.HALL_DOOR_FOOT - Hall.ODYSSEY_DOOR.lift) < 1e-9) -- standing on the floor line, as the arch does
  -- The sailing painting hangs beside the door, framed like a portrait, and the paintings after it clear it.
  local art
  for _, it in ipairs(items) do if it.key == "op" then art = it end end
  ok(art ~= nil); eq(art.remote, "pieces/scenery-odyssey-painting"); ok(art.interactive)
  eq(art.title, "Paper Boat Sails")
  eq(require("main.hit").pick(items, art.x, art.y), art)
  local reaction = require("lua.hall_taps").react(art)
  eq(reaction.open, "viewer"); eq(reaction.earn, nil)
  ok(art.x - art.w / 2 > door.x + door.w / 2) -- right of the door
  near(art.w / art.h, 347 / 490, 1e-6); near(art.y - art.h / 2, 0.47, 1e-9) -- the frame art's shape, at painting height
  for _, it in ipairs(items) do
    if it.piece_id then ok(it.x + it.w / 2 <= art.x - art.w / 2 or it.x - it.w / 2 >= art.x + art.w / 2) end
  end
  -- Its plaque hangs under it, level with the paintings' own.
  local plaque, slot_plaque
  for _, it in ipairs(items) do
    if it.of == "op" then plaque = it elseif it.of == "p1" then slot_plaque = it end
  end
  ok(plaque ~= nil and slot_plaque ~= nil); eq(plaque.name, "plaque"); eq(plaque.x, art.x)
  eq(plaque.y, slot_plaque.y); eq(plaque.w, slot_plaque.w)
  -- The next painting starts clear of the door, and none overlaps it.
  for k = 2, #l.centerX do ok(l.centerX[k] > before.centerX[k]) end
  for _, it in ipairs(items) do
    if it.piece_id then ok(it.x + it.w / 2 <= door.x - door.w / 2 or it.x - it.w / 2 >= door.x + door.w / 2) end
  end
  -- The same door by its title, for a re-uploaded copy of the painting.
  p = page(33, 0, 12, nil); p.slots[1].display.title = "Jiji Learns to Fish"
  local t = Hall.new(DOORS); t:add_page(p)
  eq(t:build().odysseyX, door.x)
end)

test("hall: The Odyssey Dash's door carries its name on a plaque, like a labelled room door", function()
  local Signs = require "lua.signs"
  local plain = Hall.new(DOORS); plain:add_page(page(33, 0, 12, nil))
  local l0 = plain:build()
  local without = Hall.door_signs(plain.door_defs, l0)
  eq(#without, 2) -- the two room doors only, while Jiji is not on the wall
  local p = page(33, 0, 12, nil)
  p.slots[1].display.pieceId = Hall.ODYSSEY_DOOR.piece_id
  local h = Hall.new(DOORS); h:add_page(p)
  local l = h:build()
  local signed = Hall.door_signs(h.door_defs, l)
  eq(#signed, 3)
  local fish = signed[3]
  eq(fish.label, "The Odyssey Dash"); eq(fish.x, l.odysseyX)
  local set = Signs.doors(signed)
  local label
  for _, lab in ipairs(set.labels) do if lab.text == "THE ODYSSEY DASH" then label = lab end end
  ok(label ~= nil, "the sign reads THE ODYSSEY DASH")
  -- Over the 2.4-unit door, as high above its top as the lobby plaque is above the entrance.
  local top = Layout.HALL_DOOR_FOOT + Hall.ODYSSEY_DOOR.height
  ok(math.abs(label.y - (top + Signs.SIGN.centerY - (Signs.DOOR_FOOT + Signs.DOOR_HEIGHT))) < 1e-9)
  eq(label.x, l.odysseyX)
end)

test("hall: the museum map's spots stand where their parts of the hall are, once loaded", function()
  local p = page(33, 0, 12, 12)
  p.slots[1].display.pieceId = Hall.ODYSSEY_DOOR.piece_id
  local h = Hall.new(DOORS); h:add_page(p)
  local l = h:build()
  eq(Hall.spot_x(l, "entrance", 0.3), 0.3)
  eq(Hall.spot_x(l, "gallery", 0.3), l.centerX[1])
  eq(Hall.spot_x(l, "odyssey", 0.3), l.odysseyX)
  eq(Hall.spot_x(l, "cafe", 0.3), l.cafeX); ok(l.cafeX ~= nil)
  eq(Hall.spot_x(l, "giftShop", 0.3), nil); eq(Hall.spot_x(l, "ochre", 0.3), nil) -- the gift shop comes with the last page
  eq(Hall.spot_x(l, "nowhere", 0.3), nil)
  h:add_page(page(33, 12, 12, 24)); h:add_page(page(33, 24, 2, nil))
  l = h:build()
  eq(Hall.spot_x(l, "giftShop", 0.3), l.giftShopX); ok(l.giftShopX ~= nil)
  ok(Hall.spot_x(l, "ochre", 0.3) < l.giftShopX and Hall.spot_x(l, "ochre", 0.3) > l.giftShopX - 1, "beside Ochre's desk")
  -- Near spots are a walk, far ones a dip to dark.
  eq(Hall.spot_move(0.3, l.centerX[1]), "walk")
  eq(Hall.spot_move(0.3, l.odysseyX), "walk")
  eq(Hall.spot_move(0.3, l.cafeX), "dip")
  eq(Hall.spot_move(l.cafeX, l.giftShopX), "dip")
end)

test("hall: the member door stands left of the atelier, locked with a padlock until the visitor is a member", function()
  local h = Hall.new(DOORS)
  h:add_page(page(33, 0, 12, 12))
  local _, items = h:build()
  local by = {}
  for _, it in ipairs(items) do by[it.key] = it end
  local d = by.md
  eq(d.name, "member-door"); eq(d.to, "home"); ok(d.member_door and d.interactive and d.locked)
  near(d.x, -11.55, 1e-9); near(d.h, 3.1, 1e-9); near(d.w, 3.1 * 515 / 813, 1e-9)
  -- Clear of the atelier arch (x -9.1, 1.958 wide) and the floor reaches its foot.
  ok(d.x + d.w / 2 < -9.1 - 1.958 / 2)
  near(C.lobby.minX, d.x, 1e-9)
  ok(Hall.camera_min_x() <= d.x - d.w / 2)
  -- Its painted foot sits on the arch's: 25 of 1024 px clear under the arch, 4 of 813 under this door.
  near(d.y - d.h / 2 + 4 / 813 * d.h, Layout.HALL_DOOR_FOOT + 2.8 * 25 / 1024, 0.01)
  local lock = by.mk
  eq(lock.name, "member-padlock"); ok(not lock.interactive)
  ok(lock.z > d.z, "the padlock hangs in front of the door")
  ok(math.abs(lock.x - d.x) < d.w * 0.1, "at the seam between the leaves")
  ok(lock.y > d.y - d.h / 2 and lock.y < d.y, "on the lower half, at the handles")
  eq(d.title, "Your room (locked)")
  -- A member: the padlock comes off and the same door opens; set_member says when that changed.
  ok(h:set_member(true)); ok(not h:set_member(true))
  _, items = h:build()
  by = {}
  for _, it in ipairs(items) do by[it.key] = it end
  ok(by.md and not by.md.locked and by.md.to == "home"); eq(by.md.title, "Your room")
  eq(by.mk, nil)
  -- Signed out again: locked again.
  ok(h:set_member(false))
  _, items = h:build()
  local locked = false
  for _, it in ipairs(items) do if it.key == "mk" then locked = true end end
  ok(locked)
end)

test("hall: a slot carries its piece's small artwork JPEG when the page names one", function()
  eq(Hall.preview_of(nil), nil)
  eq(Hall.preview_of({ pngUrls = {} }), nil)
  eq(Hall.preview_of({ preview = { url = "", width = 320, height = 457 } }), nil)
  eq(Hall.preview_of({ preview = { url = "a.jpg", width = 0, height = 457 } }), nil)
  local p = Hall.preview_of({ preview = { url = "a.jpg", width = 320, height = 457 } })
  eq(p.url, "a.jpg"); eq(p.width, 320); eq(p.height, 457)
end)

test("hall: a slot carries the artwork JPEGs the page lists, smallest first; an older page lists none", function()
  eq(Hall.variants_of(nil), nil)
  eq(Hall.variants_of({ pngUrls = {} }), nil, "an older server: the framed PNG tiers stay")
  eq(Hall.variants_of({ variants = {} }), nil)
  eq(Hall.variants_of({ variants = { { url = "", width = 640, height = 900 }, { url = "b.jpg", width = 0, height = 1 } } }), nil)
  local v = Hall.variants_of({ variants = { { url = "c.jpg", width = 1080, height = 1520, bytes = 260000 },
    { url = "a.jpg", width = 320, height = 450 }, { url = "b.jpg", width = 640, height = 900, bytes = 122000 } } })
  eq(#v, 3); eq(v[1].url, "a.jpg"); eq(v[3].url, "c.jpg"); eq(v[2].bytes, 122000); eq(v[1].bytes, 0)
end)

test("hall: the member's door carries their room name once it unlocks, never another member's", function()
  local Signs = require "lua.signs"
  local h = Hall.new(DOORS); h:add_page(page(33, 0, 12, nil))
  eq(h:member_sign(), nil) -- a guest: the padlock, no sign
  h:set_member(true)
  eq(h:member_sign(), nil) -- unlocked, name not read yet: no sign
  ok(h:set_room_name("a", "Mimi Moss"))
  eq(h:member_sign().label, "Mimi Moss")
  eq(h:set_room_name("a", "Mimi Moss"), false) -- the same answer again changes nothing
  -- another account signs in: the first one's name is gone until the second one's is read
  ok(h:forget_room_name("b"))
  eq(h:member_sign(), nil)
  eq(h:forget_room_name("b"), false)
  h:set_room_name("b", "  ")
  eq(h:member_sign().label, "Your room") -- unset: the door's own name
  h:set_room_name("b", "Bea")
  local signed = Hall.door_signs(h.door_defs, h:build(), h:member_sign())
  local mine = signed[#signed]
  eq(mine.label, "Bea"); eq(mine.x, Hall.MEMBER_DOOR.x)
  -- signing out takes the sign with the member
  ok(h:set_room_name(nil)); eq(h:member_sign(), nil)
  h:set_room_name("b", "Bea"); h:set_member(false)
  eq(h:member_sign(), nil)
  -- a short name is as big as any sign; a very long one takes two lines, cut, never under FIT_MIN of that
  local short = Signs.doors({ { x = 0, label = "Bea", fit = true } }).labels
  local long = Signs.doors({ { x = 0, label = "Bartholomew Featherstonehaugh the Third of Kent", fit = true } }).labels
  eq(short[1].em, Signs.doors({ { x = 0, label = "Costume Atelier" } }).labels[1].em)
  eq(#short, 1); eq(#long, 2)
  ok(long[1].em >= short[1].em * Signs.FIT_MIN, "still readable")
  ok(long[2].text:sub(-3) == "...", long[2].text)
  local accented = Signs.fit("Zoë Åström-Nørgaard-Ünsal-Ångström")[2]
  ok(accented:sub(1, 8) == "Åström" and not accented:find("[\194-\244]%.%.%.$"), "cut on a character, not mid-byte")
end)

test("hall: the pond door has no sign, and stands in front of the plaque it overlaps", function()
  local signed = Hall.door_signs({ { x = 1, to = "pond", label = "The Pond" }, { x = 2, to = "atelier", label = "Costume Atelier" } })
  eq(signed[1].label, nil); eq(signed[2].label, "Costume Atelier")
  local function plaques(x)
    local h = Hall.new({ { id = "hall-pond-1", to = "pond", style = "forest", x = x, width = 0.564, height = 0.84, scale = 0.3, under = true } })
    h:add_page(page(33, 0, 12, 12))
    local _, items = h:build()
    local door, near_, far = nil, {}, {}
    for _, it in ipairs(items) do if it.to == "pond" and not it.guide then door = it end end
    for _, it in ipairs(items) do
      if it.name == "plaque" and it.key:match("^q") then
        local t = math.abs(it.x - door.x) < (it.w + door.w) / 2 and near_ or far
        t[#t + 1] = it
      end
    end
    return door, near_, far
  end
  local _, _, all = plaques(-40)
  local door, under, rest = plaques(all[2].x)
  eq(#under, 1); ok(under[1].z + 0.01 < door.z, "the plaque and its words are behind the door"); ok(under[1].z > -0.47, "and in front of the wall")
  for _, q in ipairs(rest) do eq(q.z, 0.4) end
end)

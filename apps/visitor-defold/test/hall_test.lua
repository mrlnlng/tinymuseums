local Scene = require "lua.hall_scene"
local Hall = require "lua.hall"
local Window = require "lua.hall_window"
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

test("hall: pages add slots by index until the hall is complete", function()
  local h = Hall.new(DOORS)
  eq(h:add_page(page(33, 0, 12, 12)), "ok")
  eq(#h:known(), 12); ok(not h:complete())
  h:add_page(page(33, 0, 12, 12)) -- a repeat changes nothing
  eq(#h:known(), 12)
  h:add_page(page(33, 12, 12, 24)); h:add_page(page(33, 24, 2, nil))
  ok(h:complete())
  eq(#h:known(), 26); eq(h:known()[26].display.pieceId, "00000025-x")
end)

test("hall: a page from another epoch resets the walk", function()
  local h = Hall.new(DOORS)
  h:add_page(page(33, 0, 12, 12))
  eq(h:add_page(page(34, 12, 12, 24)), "reset")
  eq(#h:known(), 0); eq(h.next_index, 0)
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

test("hall: the guest board's computer answers taps over its screen only", function()
  local b3 = { key = "b3", x = 40, y = 3, w = 5, h = 3 }
  local items = { { key = "b1", x = 40, y = 5, w = 5, h = 4 }, b3 }
  local function at(u, v) return b3.x - b3.w / 2 + u * b3.w, b3.y - b3.h / 2 + v * b3.h end
  ok(Hall.computer_at(items, at(0.7, 0.5)))
  ok(not Hall.computer_at(items, at(0.3, 0.5))) -- the beanbag
  ok(not Hall.computer_at(items, at(0.7, 0.8)))
  ok(not Hall.computer_at({}, 0, 0))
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

test("hall: a slot carries its piece's small artwork JPEG when the page names one", function()
  eq(Scene.preview_of(nil), nil)
  eq(Scene.preview_of({ pngUrls = {} }), nil)
  eq(Scene.preview_of({ preview = { url = "", width = 320, height = 457 } }), nil)
  eq(Scene.preview_of({ preview = { url = "a.jpg", width = 0, height = 457 } }), nil)
  local p = Scene.preview_of({ preview = { url = "a.jpg", width = 320, height = 457 } })
  eq(p.url, "a.jpg"); eq(p.width, 320); eq(p.height, 457)
end)

test("hall: a slot carries the artwork JPEGs the page lists, smallest first; an older page lists none", function()
  eq(Scene.variants_of(nil), nil)
  eq(Scene.variants_of({ pngUrls = {} }), nil, "an older server: the framed PNG tiers stay")
  eq(Scene.variants_of({ variants = {} }), nil)
  eq(Scene.variants_of({ variants = { { url = "", width = 640, height = 900 }, { url = "b.jpg", width = 0, height = 1 } } }), nil)
  local v = Scene.variants_of({ variants = { { url = "c.jpg", width = 1080, height = 1520, bytes = 260000 },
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
  -- signing out takes the sign with the member
  ok(h:set_room_name(nil)); eq(h:member_sign(), nil)
  h:set_room_name("b", "Bea"); h:set_member(false)
  eq(h:member_sign(), nil)
  local accented = Signs.fit("Zoë Åström-Nørgaard-Ünsal-Ångström")[2]
  ok(accented:sub(1, 8) == "Åström" and not accented:find("[\194-\244]%.%.%.$"), "cut on a character, not mid-byte")
end)

test("hall: near() with a height keeps what the view overlaps both ways", function()
  local items = { { key = "here", x = 10, y = 0, w = 2, h = 2 }, { key = "upstairs", x = 10, y = 40, w = 2, h = 2 } }
  local near_items = Hall.near(items, 10, 5, 0, 5)
  eq(#near_items, 1); eq(near_items[1].key, "here")
end)

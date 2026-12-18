-- lua/pondthumb.lua: the owner's thumb dock, measured from .omc/handoffs/fishing-ux/spec/*.html at
-- 828x309 CSS px. On a sideways phone the layout is drawn in a 600-tall virtual space, so these tests also
-- convert back to real CSS px (layout x shrink) and check the phone sizes the brief names.
local P = require "lua.pondthumb"
local G = require "lua.pondgame"

local function near_box(got, want, tol, what)
  near(got.x, want[1], tol, what .. " x"); near(got.y, want[2], tol, what .. " y")
  near(got.w, want[3], tol, what .. " w"); near(got.h, want[4], tol, what .. " h")
end

test("pondthumb: the design unit is a real CSS px on a sideways phone", function()
  local shrink = 309 / 600
  local u = P.unit(828 / shrink, 600, true, shrink)
  near(u, 1 / shrink, 1e-9, "layout px per design px")
  near(108 * u * shrink, 108, 1e-9, "the 108 px ring on a 309-tall phone")
  near(P.unit(1366, 768, false), 768 / 600, 1e-9, "computers grow with the short side")
  near(P.unit(1920, 1080, false), 1.6, 1e-9, "and stop at 1.6x")
  near(P.unit(1024, 768, false), 768 / 600, 1e-9)
end)

test("pondthumb: the action ring sits 50 px inside the bottom-right safe corner", function()
  local shrink = 309 / 600
  local W, H = 828 / shrink, 600
  local u = 1 / shrink
  local c = P.layout(W, H, { u = u, safe = { left = 0, right = 0, top = 0, bottom = 0 } })
  near(c.ring.w, 108 * u, 1e-9, "ring width")
  near(c.ring.h, 108 * u, 1e-9, "ring height")
  near(c.ring.x * shrink, 828 - 50 - 108, 1e-9, "ring right")
  near((H - c.ring.y - c.ring.h) * shrink, 10, 1e-9, "ring bottom")
  near_box(c.button, { c.ring.x + 12 * u, c.ring.y + 12 * u, 84 * u, 84 * u }, 1e-9, "button")
  near(c.button_cx, c.ring.x + c.ring.w / 2, 1e-9)
  near(c.gauge_r, 49 * u, 1e-9, "the mock's r=49 circle")
end)

test("pondthumb: safe-area insets push the corners in, not off screen", function()
  local u = 2
  local c = P.layout(900, 600, { u = u, safe = { left = 30, right = 44, top = 20, bottom = 12 } })
  near(c.ring.x, 900 - 44 - 50 * u - 108 * u, 1e-9, "right inset")
  near(c.ring.y + c.ring.h, 600 - 12 - 10 * u, 1e-9, "bottom inset")
  near(c.bait.x, 30 + 50 * u, 1e-9, "left inset")
  near(c.bait.y + c.bait.h, 600 - 12 - 12 * u, 1e-9, "bait bottom inset")
  near(c.tip.y, 20 + 12 * u, 1e-9, "tip top inset")
end)

test("pondthumb: the left dock's bait button and 44 px rod/net circles", function()
  local u = 2
  local c = P.layout(900, 600, { u = u })
  near(c.bait.w, 64 * u, 1e-9)
  near(c.badge.w, 26 * u, 1e-9)
  near(c.toggle.w, 96 * u, 1e-9)
  near(c.tools[1].w, 44 * u, 1e-9, "first tool target")
  near(c.tools[2].w, 44 * u, 1e-9, "second tool target")
  near(c.tools[2].x - c.tools[1].x, 46 * u, 1e-9, "two 44 px circles, 2 px apart")
  near(c.toggle.x, c.bait.x + c.bait.w + 10 * u, 1e-9, "10 px gap")
end)

test("pondthumb: the reeling bar replaces the bait dock at 300 px", function()
  local u = 2
  local c = P.layout(1100, 600, { u = u })
  near(c.reel.w, 300 * u, 1e-9)
  near(c.reel.track.h, 18 * u, 1e-9)
  near(c.reel.marker_y, c.reel.track.y + c.reel.track.h / 2, 1e-9)
  near(c.reel.y + c.reel.h, 600 - 22 * u, 1e-9, "22 px above the bottom")
end)

test("pondthumb: the pouch opens above the bait button with four 100 px cards", function()
  local u = 2
  local c = P.layout(1450, 600, { u = u })
  ok(c.pouch.y + c.pouch.h <= c.bait.y, "the pouch sits above the bait button")
  near(c.pouch.y + c.pouch.h, c.bait.y - 12 * u, 1e-9, "12 px gap")
  near(c.tiles[1].w, 100 * u, 1e-9)
  near(c.tiles[4].x + c.tiles[4].w, c.pouch.x + c.pouch.w - c.pouch.pad, 1e-9, "the fourth card ends at the padding")
  eq(#c.tiles, 4)
end)

test("pondthumb: a portrait pouch clears the cast button and all bait targets fit the safe area", function()
  local c = P.layout(390, 844, { u = 1, safe = { left = 8, right = 19, bottom = 20 } })
  ok(c.pouch.x >= 16 and c.pouch.x + c.pouch.w <= 363, "the pouch clears both safe edges")
  ok(c.pouch.y + c.pouch.h < c.ring.y, "the pouch clears the cast button")
  ok(c.tiles[4].x + c.tiles[4].w < c.pouch.x + c.pouch.w, "the last tile stays within the pouch")
  ok(c.reel.x + c.reel.w < c.ring.x, "the reel meter stops short of the cast button")
  local small = P.layout(320, 680, { u = 1, owns_net = true })
  ok(small.toggle.y + small.toggle.h < small.bait.y, "the net and rod sit above the bait when inline tools would collide")
  ok(small.pouch.y + small.pouch.h < small.toggle.y, "the pouch also clears the stacked tools")
end)

test("pondthumb: the pouch and picker shrink instead of leaving a short screen", function()
  local shrink = 283 / 600
  local W, H = 757 / shrink, 600
  local c = P.layout(W, H, { u = 1 / shrink })
  ok(c.pouch.y >= 4, "pouch top on a 283 px phone: " .. c.pouch.y)
  ok(c.picker.y >= 0 and c.picker.y + c.picker.h <= H, "picker fits the height")
  local pu = math.min(c.u, (H - 16 * c.u) / P.PICKER_H, (W - 24 * c.u) / P.PICKER_W)
  near(P.PICKER_H * pu * shrink, 258, 1e-6, "the compact picker's 258 design px at the real size")
end)

test("pondthumb: the cast gauge uses the machine's sweet zone", function()
  local arcs, knob = P.gauge("charging", 0.7, nil, true)
  eq(#arcs, 2)
  near(arcs[1].low, 0, 1e-9); near(arcs[1].high, 0.7, 1e-9); eq(arcs[1].colour, P.COLOUR.fill)
  near(arcs[2].low, G.SWEET_LOW, 1e-9); near(arcs[2].high, G.SWEET_HIGH, 1e-9)
  eq(arcs[2].colour, P.COLOUR.gold); eq(arcs[2].width, 11)
  near(knob, 0.7, 1e-9, "the knob follows the live power")
  local idle = P.gauge("idle", 0, nil, false)
  eq(#idle, 1); near(idle[1].low, G.SWEET_LOW, 1e-9); near(idle[1].high, G.SWEET_HIGH, 1e-9)
  local bite = P.gauge("bite", 0, nil, false)
  near(bite[1].low, 0, 1e-9); near(bite[1].high, 1, 1e-9)
end)

test("pondthumb: the reel gauge is the safe band, the danger band and the treasure gold", function()
  local reel = { tension = 0.6, treasure_revealed = false }
  local arcs, knob = P.gauge("reeling", 0, reel, true)
  eq(#arcs, 2)
  local band = G.safe_band(true)
  near(arcs[1].low, band.low, 1e-9); near(arcs[1].high, band.high, 1e-9); eq(arcs[1].colour, P.COLOUR.safe)
  near(arcs[2].low, G.DANGER_TENSION, 1e-9); near(arcs[2].high, 1, 1e-9); eq(arcs[2].colour, P.COLOUR.danger)
  near(knob, 0.6, 1e-9)
  local gold = P.gauge("reeling", 0, { tension = 0.5, treasure_revealed = true }, false)
  eq(#gold, 3); near(gold[3].low, G.GOLD_BAND.low, 1e-9); near(gold[3].high, G.GOLD_BAND.high, 1e-9)
  local grabbed = P.gauge("reeling", 0, { tension = 0.5, treasure_revealed = true, treasure_grabbed = true }, false)
  eq(#grabbed, 2)
  local high = P.gauge("reeling", 0, { tension = 1.2, treasure_revealed = false }, false)
  near(high and select(2, P.gauge("reeling", 0, { tension = 1.2 }, false)), 1, 1e-9, "the knob clamps to the ring")
end)

test("pondthumb: arcs start at the top and run clockwise", function()
  local x, y = P.arc_point(10, 10, 5, 0)
  near(x, 10, 1e-9); near(y, 5, 1e-9, "t=0 is the top")
  x, y = P.arc_point(10, 10, 5, 0.25)
  near(x, 15, 1e-9); near(y, 10, 1e-9, "t=0.25 is the right")
  x, y = P.arc_point(10, 10, 5, 0.5)
  near(x, 10, 1e-9); near(y, 15, 1e-9, "t=0.5 is the bottom")
  local segs = P.arc_segments(50, 50, 49, 0, 0.5, 10, 8)
  eq(#segs, 10)
  ok(segs[1].x > 50 and segs[1].y < 50, "the first segment is in the top-right quadrant")
  ok(segs[10].x > 50 and segs[10].y > 50, "the last segment is in the bottom-right quadrant")
  ok(segs[1].turn > 0, "clockwise from the top")
  for _, s in ipairs(segs) do ok(s.w >= 8 and s.h == 8, "each segment is a stroke box") end
end)

test("pondthumb: the dashed landing marker rings the landing point", function()
  local d = P.ellipse_dashes(100, 60, 20, 8, 12, 0.55)
  eq(#d, 12)
  for _, s in ipairs(d) do
    local dx, dy = (s.x - 100) / 20, (s.y - 60) / 8
    near(dx * dx + dy * dy, 1, 1e-6, "dash on the ellipse")
    ok(s.w >= 3)
  end
end)

test("pondthumb: the tip pill's short copy per phase", function()
  eq(P.hint({ phase = "idle" }), "Hold Cast, let go in the gold")
  eq(P.hint({ phase = "charging" }), "Let go in the gold!")
  -- A quick click (or a phone's tap) starts the charge and the next one casts: the player already let go.
  eq(P.hint({ phase = "charging" }, { tapped = true }), "Click again in the gold!")
  eq(P.hint({ phase = "charging" }, { tapped = true, touch = true }), "Tap again in the gold!")
  eq(P.hint({ phase = "bite" }), "Bite! Tap now")
  eq(P.hint({ phase = "reeling" }), "Hold to reel · let go when it turns red")
  eq(P.hint({ phase = "waiting" }), "Watch the bobber…")
  eq(P.hint({ phase = "waiting", nibble_active = true }), "A nibble — wait for the bite")
  eq(P.hint({ phase = "reeling" }, { net = { cooling = true } }), "Let the water settle")
  eq(P.hint({ phase = "lost" }, { lost = "The line went slack." }), "The line went slack.")
end)

test("pondthumb: the catch card fits a 283 px landscape phone, even with live-bait and extras", function()
  local shrink = 283 / 600
  local u = 1 / shrink
  local H, W = 600, 757 / shrink
  local pu = P.card_scale(u, H, W, 0, false)
  near(P.card_height(0, false) * pu * shrink, 203, 1e-6, "the mock's 203 px card")
  local tall = P.card_scale(u, H, W, 2, true)
  local real_h = P.card_height(2, true) * tall * shrink
  ok(real_h <= 283 - 16 + 1e-6, "a richer card still fits the 283 px screen (" .. real_h .. ")")
  ok(tall < u, "it shrinks to do so")
  eq(P.card_height(0, false), 203); eq(P.card_height(2, true), 203 + 32 + 50)
end)

test("pondthumb: the design colours match the owner's HTML", function()
  eq(P.COLOUR.berry, 0xc8234f); eq(P.COLOUR.gold, 0xf2c14e); eq(P.COLOUR.cream, 0xfff8ee)
  eq(P.COLOUR.safe, 0x7cc46a); eq(P.COLOUR.danger, 0xe2384f); eq(P.COLOUR.teal, 0x4d8a8c)
end)

-- lua/landing.lua against the web landing at 390x844 (getBoundingClientRect) and features/landing/cat.ts.
local Landing = require "lua.landing"

local function seq(...)
  local values, i = { ... }, 0
  return function() i = i + 1; return values[i] end
end

test("landing: the picture covers the screen and the boxes are the web's", function()
  local s, x, y = Landing.cover(390, 844)
  eq(s, 1); eq(x, 0); eq(y, 0)
  s, x, y = Landing.cover(390, 900) -- taller: scaled up, cropped at the sides
  ok(math.abs(s - 900 / 844) < 1e-9 and x < 0 and y == 0)
  ok(Landing.inside(Landing.START, 195, 438))
  ok(not Landing.inside(Landing.START, 195, 470))
  ok(Landing.inside(Landing.CREATE, 195, 493))
  ok(Landing.inside(Landing.LOGIN, 195, 537))
end)

test("landing: the home picture fills a portrait screen with no bars at the sides", function()
  local function covers(B, w, h)
    local s = B.scene
    return s.x <= 1e-9 and s.y <= 1e-9 and s.x + s.w >= w - 1e-9 and s.y + s.h >= h - 1e-9
  end
  -- Safari on a 390 px phone (about 390x700): the short picture, a hair wider than the screen.
  local B = Landing.boxes(390, 700)
  ok(B.short and covers(B, 390, 700))
  ok(math.abs(B.scene.w / B.scene.h - 750 / 1334) < 1e-9)
  ok(math.abs((B.start.x + B.start.w / 2) - 195) < 0.5) -- Start visit stays centred
  -- Between the two pictures' shapes, then the full-screen tall phone and a taller one.
  for _, size in ipairs({ { 390, 760 }, { 390, 800 }, { 390, 844 }, { 430, 932 }, { 360, 800 }, { 412, 915 } }) do
    local w, h = size[1], size[2]
    B = Landing.boxes(w, h)
    ok(not B.wide and covers(B, w, h))
    ok(math.abs(B.scene.w / B.scene.h - 390 / 844) < 1e-9 or math.abs(B.scene.w / B.scene.h - 750 / 1334) < 1e-9)
    ok(math.abs((B.start.x + B.start.w / 2) - w / 2) < 0.5)
  end
  -- The short phone the short picture was made for is unchanged.
  B = Landing.boxes(375, 667)
  ok(B.short); eq(B.scene.x, 0); eq(B.scene.w, 375); eq(B.scene.h, 667)
  -- The 390x844 mock itself keeps the web's boxes exactly.
  B = Landing.boxes(390, 844)
  ok(not B.short); eq(B.scene.x, 0); eq(B.scene.y, 0); eq(B.start.x, Landing.START.x); eq(B.start.y, Landing.START.y)
end)

test("landing: a tablet or a squat window gets the picture unstretched with the buttons on it", function()
  -- iPad portrait, iPad Air, a computer window about 4:5, a small tablet: before, the picture was
  -- stretched to the screen and the buttons sat on a 100u mock at the left, over the cat's portrait.
  for _, size in ipairs({ { 768, 1024 }, { 820, 1180 }, { 776, 976 }, { 600, 800 }, { 700, 900 }, { 300, 500 } }) do
    local w, h = size[1], size[2]
    local B = Landing.boxes(w, h)
    ok(B.short and not B.wide, w .. "x" .. h)
    near(B.scene.w / B.scene.h, 750 / 1334, 1e-9, "never stretched")
    near(B.start.x + B.start.w / 2, w / 2, 0.5, "Start visit centred")
    near(B.scene.x + B.scene.w / 2, w / 2, 0.5, "picture centred")
    -- On the picture where the 375x667 layout puts it, at the picture's own scale.
    near((B.start.x - B.scene.x) / B.scene.w, Landing.PHONE.start.x / 100, 1e-9)
    near((B.start.y - B.scene.y) / B.scene.w, Landing.PHONE.start.y / 100, 1e-9)
    near(B.start.w / B.scene.w, Landing.PHONE.start.w / 100, 1e-9)
    -- Cropped no more than the welcome sign and the floor allow; the buttons and Log in on screen.
    ok(B.scene.y <= 0 and B.scene.y + B.scene.h >= h - 1e-9, "fills the height")
    ok(-B.scene.y <= 370 / 1334 * B.scene.h + 1e-6, "the welcome sign stays")
    ok(B.scene.y + B.scene.h - h <= 40 / 1334 * B.scene.h + 1e-6, "the floor stays")
    ok(B.login.y + B.login.h <= h and B.start.y >= 0)
    -- The otter stands on the picture's floor.
    near(B.walker.y + 41.82 * B.u, B.scene.y + B.scene.h, 1e-6)
  end
  -- Squatter still (a square window): as tall as the screen at the most, page colour beside it.
  local B = Landing.boxes(800, 800)
  ok(B.short and B.scene.x > 0 and B.scene.w < 800)
  near(B.scene.w / B.scene.h, 750 / 1334, 1e-9)
  near(B.start.x + B.start.w / 2, 400, 0.5)
end)

test("landing: Log in takes a finger-sized press without moving the words", function()
  for _, size in ipairs({ { 320, 568 }, { 375, 667 }, { 390, 844 }, { 430, 932 }, { 768, 1024 }, { 1280, 720 } }) do
    local B = Landing.boxes(size[1], size[2])
    local hit = Landing.tap_box(B.login)
    ok(hit.w >= 44 and hit.h >= 44)
    near(hit.x + hit.w / 2, B.login.x + B.login.w / 2, 1e-9)
    near(hit.y + hit.h / 2, B.login.y + B.login.h / 2, 1e-9)
    -- A press just under the words, which the 17 px box missed, now opens sign-in.
    ok(Landing.inside(hit, B.login.x + B.login.w / 2, B.login.y + B.login.h + 4))
    ok(not Landing.inside(B.login, B.login.x + B.login.w / 2, B.login.y + B.login.h + 4))
    -- Start visit is still its own: the grown box never reaches it.
    ok(hit.y > B.start.y + B.start.h)
  end
  local B = Landing.boxes(390, 844)
  ok(B.login.h < 44) -- drawn small: only the press box grows
end)

test("landing: the otter walks off to the right at its pace", function()
  ok(math.abs(Landing.walk_seconds() - 401.7 / (173.2 * 0.58)) < 1e-9)
  local x, frame = Landing.walk_at(0)
  eq(x, Landing.WALKER.x); eq(frame, 1)
  x, frame = Landing.walk_at(0.35)
  eq(frame, 4)
  x = Landing.walk_at(Landing.walk_seconds())
  eq(x, 390)
end)

test("landing: a peek comes in from an edge, holds, and goes", function()
  local w, h = Landing.WALKER.w, Landing.WALKER.h
  local plan = Landing.peek_plan(seq(0, 0.5)) -- bottom, halfway along
  eq(plan.edge, "bottom"); eq(plan.turn, 0)
  ok(math.abs(plan.hidden.x - (390 - w) / 2) < 1e-9)
  eq(plan.hidden.y, 844)
  ok(math.abs(plan.shown.y - (844 - h * 0.52)) < 1e-9)
  local x, y = Landing.peek_at(plan, 0)
  eq(y, 844)
  x, y = Landing.peek_at(plan, 0.75)
  ok(math.abs(y - plan.shown.y) < 1e-9)
  x, y = Landing.peek_at(plan, 1.5)
  ok(math.abs(y - 844) < 1e-6)
  plan = Landing.peek_plan(seq(0.5, 0)) -- the left side, at 30% of the height
  eq(plan.edge, "left"); eq(plan.turn, 90)
  ok(math.abs(plan.hidden.x + (w + h) / 2) < 1e-9)
  ok(math.abs(plan.shown.x - plan.hidden.x - h * 0.52) < 1e-9)
  ok(math.abs(plan.hidden.y - (844 * 0.3 - h / 2)) < 1e-9)
  plan = Landing.peek_plan(seq(0.9, 0))
  eq(plan.edge, "right"); eq(plan.turn, -90)
  eq(Landing.next_peeker(1, seq(0)), 2)
  eq(Landing.next_peeker(2, seq(0)), 1)
  eq(Landing.next_peeker(-1, seq(0.9)), 2)
end)

test("landing: the lights come up and the buttons pop in", function()
  eq(Landing.dark_at(0), 1)
  eq(Landing.dark_at(1.4), 0)
  local alpha, drop = Landing.rise_at(1.0, 1.2, 0.7, 8)
  eq(alpha, 0); eq(drop, 8)
  alpha, drop = Landing.rise_at(1.9, 1.2, 0.7, 8)
  eq(alpha, 1); eq(drop, 0)
end)

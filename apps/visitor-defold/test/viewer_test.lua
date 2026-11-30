local Viewer = require "lua.viewer"

local function near(a, b) ok(math.abs(a - b) < 0.01, ("%s ~= %s"):format(a, b)) end

-- Within 0.6 px of the boxes the web viewer measured (getBoundingClientRect) for this piece at 390x844.
local function box(r, x, y, w, h)
  for k, v in pairs({ x = x, y = y, w = w, h = h }) do ok(math.abs(r[k] - v) < 0.6, ("%s %s ~= %s"):format(k, r[k], v)) end
end

test("viewer: a portrait piece on a 390x844 phone lands where the web viewer puts it", function()
  local L = Viewer.layout(390, 844, 0, 288.5 / 407.6, 60) -- two title lines of 30 px
  ok(math.abs(L.font - 25) < 0.01); ok(math.abs(L.body_font - 12.5) < 0.01)
  ok(math.abs(L.title.y - 56.9) < 0.6)
  box(L.frame, 50.8, 196.1, 288.5, 407.6)
  box(L.plaque, 87.4, 613, 215.3, 106.2)
  box(L.text, 112.5, 627.3, 165.1, 77.5)
  box(L.prev, 18, 496.5, 28.7, 42.3)
  box(L.next, 343.3, 496.5, 28.7, 42.3)
  box(L.column, 312, 614.7, 117, 229.3)
  box(L.no_photos, 319.5, 590.3, 22, 22)
end)

test("viewer: a landscape piece takes the full width and hides the column", function()
  local L = Viewer.layout(390, 844, 0, 1160 / 821)
  near(L.frame.w, 0.955 * 358.8); eq(L.column, nil) -- capped by the stage height, 95.5cqi / aspect
  near(L.frame.x + L.frame.w / 2, 195)
end)

test("viewer: the wall is in orderIndex order, without pieces the game cannot draw, and steps wrap", function()
  local list = Viewer.ordered({
    { id = "c", orderIndex = 3, framePngUrls = {} }, { id = "a", orderIndex = 1, framePngUrls = {} },
    { id = "b", orderIndex = 2 }, "junk",
  })
  eq(#list, 2); eq(list[1].id, "a"); eq(list[2].id, "c")
  eq(Viewer.find(list, "c"), 2); eq(Viewer.find(list, "zz"), nil)
  eq(Viewer.step(1, 2, -1), 2); eq(Viewer.step(2, 2, 1), 1)
end)

test("viewer: a swipe steps one piece past a fifth of the width or a quick flick", function()
  eq(Viewer.swipe(-80, 0, 390, 0), 1) -- 80 > 0.2 * 390, leftward: the next piece
  eq(Viewer.swipe(80, 0, 390, 0), -1)
  eq(Viewer.swipe(-70, 0, 390, 0), 0) -- short and slow: nothing
  eq(Viewer.swipe(-70, 0, 390, 0.5), 0) -- a flick the wrong way does not cancel a short drag
  eq(Viewer.swipe(-70, 0, 390, -0.5), 1) -- a quick flick counts even short
  eq(Viewer.swipe(-5, 0, 390, -2), 0) -- under the 6 px move, a tap
  eq(Viewer.swipe(-80, 120, 390, 0), 0) -- mostly vertical: a plaque drag
  eq(Viewer.swipe(0, 0, 390, 2), 0)
end)

test("viewer: the neighbours either side are prefetched, next then previous, wrapping", function()
  local function list(index, n)
    local out = {}
    for i, v in ipairs(Viewer.around(index, n)) do out[i] = v end
    return table.concat(out, ",")
  end
  eq(list(1, 4), "2,4"); eq(list(2, 4), "3,1"); eq(list(4, 4), "1,3")
  eq(list(1, 2), "2"); eq(list(2, 2), "1"); eq(list(1, 1), "")
end)

test("viewer: a step slides in from the direction it heads", function()
  local next_slide, prev_slide = Viewer.slide(1), Viewer.slide(-1)
  eq(next_slide.from, 50); eq(next_slide.to, -50)
  eq(prev_slide.from, -50); eq(prev_slide.to, 50)
  eq(Viewer.SLIDE_SECONDS, 0.7)
end)

test("viewer: the loading line sits in the middle of the content box", function()
  local p = Viewer.loading_point(390, 844, 0)
  ok(math.abs(p.x - 195) < 0.01); ok(math.abs(p.y - 430.4375) < 0.01)
  eq(Viewer.announcement({ title = "  Jiji\nLearns to Fish " }), "Jiji Learns to Fish")
  eq(Viewer.announcement({}), "Artwork")
end)

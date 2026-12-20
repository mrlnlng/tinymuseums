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

-- The viewer picks the smallest offered JPEG covering the painting's real device pixels: the frame
-- window's cover box, 1.1 as the web draws it, times the page's canvas/CSS ratio.
local function variants(...)
  local out = {}
  for i, w in ipairs({ ... }) do out[i] = { width = w, height = math.floor(w * 1.4125), url = "w" .. w } end
  return out
end

test("viewer: a portrait painting at DPR 3 asks for 640, at DPR 1 for 320", function()
  local frame = { x = 50.8, y = 196.1, w = 288.5, h = 407.6 }
  local aspect = 288.5 / 407.6
  local list = variants(320, 640, 1080, 1600, 2400)
  local image_aspect = 320 / list[1].height
  local need_w, need_h = Viewer.image_device_size(frame, aspect, image_aspect, 3)
  ok(need_w > 600 and need_w < 640, ("a 390x844 DPR 3 phone needs %.1f device px"):format(need_w))
  ok(need_h < 904)
  eq(Viewer.image_choice(list, frame, aspect, 3).width, 640)
  eq(Viewer.image_choice(list, frame, aspect, 1).width, 320)
end)

test("viewer: a landscape painting asks for 1080 on the same phone, and the largest when nothing covers", function()
  local L = Viewer.layout(390, 844, 0, 1160 / 821)
  local list = variants(320, 640, 1080, 1600)
  eq(Viewer.image_choice(list, L.frame, 1160 / 821, 3).width, 1080)
  eq(Viewer.image_choice(variants(320, 640), L.frame, 1160 / 821, 3).width, 640) -- fallback: the largest
  eq(Viewer.image_choice(variants(320), L.frame, 1160 / 821, 8).width, 320)
end)

test("viewer: a sideways phone (844x390 DPR 3) measures its stage in real device pixels", function()
  -- The sideways grid's stage is 405 x 287 CSS px here; the landscape window needs ~881 device px.
  local L = Viewer.layout(844, 390, 0, 1160 / 821, 30, { sideways = true, actions_h = 0 })
  local list = {
    { width = 320, height = 226, url = "w320" }, { width = 640, height = 453, url = "w640" },
    { width = 1080, height = 764, url = "w1080" }, { width = 1600, height = 1132, url = "w1600" },
  }
  eq(Viewer.image_choice(list, L.frame, 1160 / 821, 3).width, 1080)
  eq(Viewer.image_choice(list, L.frame, 1160 / 821, 1).width, 320)
end)

test("viewer: no metadata, no variants and a zero-width list keep imageUrl", function()
  local frame = { x = 0, y = 0, w = 288.5, h = 407.6 }
  eq(Viewer.image_choice(nil, frame, 0.71, 3), nil)
  eq(Viewer.image_choice({}, frame, 0.71, 3), nil)
  eq(Viewer.image_choice({ { width = 0, height = 0 } }, frame, 0.71, 3), nil)
  eq(Viewer.image_choice(variants(320, 640), nil, 0.71, 3), nil)
end)

test("viewer: on a 1920x1080 frame the content keeps the web's portrait column", function()
  -- --stage-col = 60% of the 1056 px frame, 92% of it is the content; the column is centred.
  local C = 0.6 * 1056
  local x0 = (1877.328125 - C) / 2
  local L = Viewer.layout(C, 1056, 0, 288.5 / 407.6, 57.5,
    { x0 = x0, links = 2, button_h = 43.2, button_rows = 1, close_face = 34 })
  box(L.frame, 719.6, 117.5, 438.1, 619)
  box(L.plaque, 763.8, 746.5, 349.8, 172.6)
  box(L.prev, 651.2, 613.3, 46.6, 68.8)
  box(L.next, 1200.9 - 21.3, 613.3, 46.6, 68.8)
  box(L.rope, 647.2, 982.3, 583.0, 63.7)
  box(L.close, 9, 9, 40, 40)
  near(L.actions_y, 929.07)
end)

test("viewer: the action buttons take the web's clamp() sizes", function()
  local d = Viewer.button_style(1056)
  near(d.font, 16); near(d.h, 43.2)
  local s = Viewer.button_style(667)
  near(s.font, 13.7271); near(s.h, 40.0)
end)

test("viewer: a portrait rope is the short reserve, a wide one its own picture height", function()
  local portrait = Viewer.layout(390, 844, 0, 288.5 / 407.6, nil, { x0 = 0 })
  near(portrait.rope.h, 0.0614 * (844 - 16.88))
  local wide = Viewer.layout(390, 844, 0, 1160 / 821, nil, { x0 = 0 })
  near(wide.rope.h, (390 - 2 * 0.04 * 390) / 2.284)
end)

test("viewer: a heading is balanced like text-wrap: balance, not greedily", function()
  local width = function(s) return #s * 13 end
  eq(Viewer.balanced("Totoro's Starry Night", 251, width), "Totoro's\nStarry Night")
  eq(Viewer.balanced("Totoro's Starry Night", 424, width), "Totoro's Starry Night")
  eq(select(2, Viewer.balanced("Totoro's Starry Night", 251, width)), 2)
  eq(Viewer.balanced("Wide", 100, width), "Wide")
  eq(Viewer.balanced("Totoro's Starry Night", 400, width, 2), "Totoro's\nStarry Night")
end)

test("viewer: the 2x backdrops stay out of the bootstrap atlas", function()
  -- Line A step 8: the first download carries the 1x copies; the 2x originals are page-served art
  -- fetched lazily by main/gui/viewer.gui_script. Returning either 2x source to viewer.atlas would
  -- silently add ~4 MB to the first download again.
  local f = assert(io.open("main/gui/viewer.atlas", "rb"), "no viewer.atlas")
  local atlas = f:read("*a"); f:close()
  ok(atlas:find("/main/viewer/viewer-backdrop.png", 1, true), "the 1x portrait backdrop is missing")
  ok(atlas:find("/main/viewer/viewer-backdrop-wide.png", 1, true), "the 1x wide backdrop is missing")
  ok(not atlas:find("assets/ui/viewer-backdrop.png", 1, true), "the 2x portrait backdrop is back in bootstrap")
  ok(not atlas:find("assets/ui/viewer-backdrop-wide.png", 1, true), "the 2x wide backdrop is back in bootstrap")
  ok(not atlas:find("frame-shadow-ring", 1, true), "the unused frame-shadow-ring is back in bootstrap")
  eq(#Viewer.BACKDROP_ART, 2)
  eq(Viewer.BACKDROP_ART[1].anim, "viewer-backdrop")
  eq(Viewer.BACKDROP_ART[1].url, "pieces/scenery-viewer-backdrop@2x.png")
  eq(Viewer.BACKDROP_ART[2].anim, "viewer-backdrop-wide")
  eq(Viewer.BACKDROP_ART[2].url, "pieces/scenery-viewer-backdrop-wide@2x.png")
  ok(Viewer.BACKDROP_LAZY_AFTER >= 3, "give the hall time to settle before the lazy fetch")
end)

test("viewer: the 2x backdrop request waits for the painting and its neighbours", function()
  -- a7491e3 fetched the 1.4 MB backdrop at open, before the wall answer, so its connection could
  -- delay the open painting and the neighbours' prefetch. The request order is: the open painting,
  -- then the neighbours, then the backdrop. An idle hall has no painting to wait for.
  eq(Viewer.art_ready(false, false, false), true)
  eq(Viewer.art_ready(nil, false, false), true)
  eq(Viewer.art_ready(true, false, false), false)
  eq(Viewer.art_ready(true, true, false), false, "the neighbours come before the backdrop")
  eq(Viewer.art_ready(true, true, true), true)
end)

test("viewer: the plaque text follows the finger", function()
  -- Dragging up reads on (the scroll grows), dragging down goes back; it used to run the other way.
  eq(Viewer.drag_scroll(0, 200, 300, 260), 40)
  eq(Viewer.drag_scroll(100, 200, 260, 300), 60)
  eq(Viewer.drag_scroll(10, 200, 100, 180), 0, "clamped at the top")
  eq(Viewer.drag_scroll(190, 200, 300, 200), 200, "clamped at the end")
  eq(Viewer.drag_scroll(nil, nil, 300, 280), 0, "no overflow, no scroll")
end)

test("viewer zoom: the painting fits the screen, and pan is clamped so it never leaves", function()
  local r = Viewer.zoom_rect(390, 844, 0.5, 1, 99, 99) -- tall screen, 1:2 painting: width-limited
  near(r.w, 390); near(r.h, 780); near(r.x, 0); near(r.y, 32)
  local w = Viewer.zoom_rect(844, 390, 2, 1, 0, 0)
  near(w.w, 780); near(w.h, 390)
  local r3, px, py = Viewer.zoom_rect(390, 844, 0.5, 3, 500, -900)
  near(r3.w, 1170); near(px, 390); near(py, (2340 - 844) / -2)
  near(r3.x, 0); near(r3.y + r3.h, 844)
  local _, qx, qy = Viewer.zoom_rect(390, 844, 0.5, 1, 40, 40)
  near(qx, 0); near(qy, 0)
end)

test("viewer zoom: zooming about a point keeps that point still, within 1x..5x", function()
  local z, px, py = Viewer.zoom_about(400, 800, 0.5, 1, 0, 0, 2, 300, 600)
  near(z, 2)
  local r = Viewer.zoom_rect(400, 800, 0.5, z, px, py)
  -- the painting point at (300,600) before (fraction .75,.75 of the 400x800 fit rect) is still there
  near(r.x + 0.75 * r.w, 300 - 0); near(r.y + 0.75 * r.h, 600)
  eq(Viewer.zoom_about(400, 800, 0.5, 4, 0, 0, 10, 200, 400), 5, "capped at 5x")
  eq(Viewer.zoom_about(400, 800, 0.5, 1.5, 30, 30, 0.01, 200, 400), 1, "floored at 1x")
  local z1, p1x, p1y = Viewer.zoom_about(400, 800, 0.5, 1.5, 30, 30, 0.01, 10, 10)
  eq(z1, 1); near(p1x, 0); near(p1y, 0)
end)

test("viewer zoom: double-tap toggles 1x and 2.5x; the tap area is the frame's opening", function()
  eq(Viewer.double_tap_zoom(1), 2.5); eq(Viewer.double_tap_zoom(2.5), 1); eq(Viewer.double_tap_zoom(5), 1)
  local f = { x = 50, y = 200, w = 300, h = 400 }
  local win = Viewer.painting_window(f, 0.75, true)
  near(win.x, 50 + 300 * 0.1993); near(win.h, 400 * 0.659)
  eq(Viewer.painting_window(f, 0.75, false), f)
  local v = Viewer.image_largest({ { width = 640, height = 800, url = "a" }, { width = 2400, height = 3000, url = "b" },
    { width = 5000, height = 6000, url = "c" } }, 4096)
  eq(v.url, "b", "largest within the texture limit")
  eq(Viewer.image_largest(nil, 4096), nil); eq(Viewer.image_largest({}, 4096), nil)
end)

test("viewer: a piece opened on the wall's picture is sharpened only when that is worth a download", function()
  local A = 821 / 1160 -- Jiji Learns to Fish, portrait
  local art = { kind = "art", width = 320, height = 472 }
  eq(Viewer.needs_sharper(art, { kind = "art", width = 640, height = 944 }, A, 600), true)
  eq(Viewer.needs_sharper(art, { kind = "art", width = 320, height = 472 }, A, 600), false, "the same size is no upgrade")
  eq(Viewer.needs_sharper(art, { kind = "art", width = 640, height = 944 }, A, 250), false, "the window is already covered")
  -- The audit's case at device pixel ratio 2: the wall's 725x1024 framed PNG puts ~428 artwork pixels
  -- across the window; the 320x472 JPEG would put ~272 there. That is a downgrade, never a sharpening.
  local framed = { kind = "framed", width = 725, height = 1024 }
  near(Viewer.window_px(framed, A), 725 * 0.5899)
  near(Viewer.window_px(art, A), math.min(320, 472 * A * 0.5899 / 0.659) / 1.1)
  eq(Viewer.needs_sharper(framed, { kind = "art", width = 320, height = 472 }, A, 1000), false, "a smaller JPEG never replaces a framed PNG")
  eq(Viewer.needs_sharper(framed, { kind = "art", width = 1080, height = 1593 }, A, 1000), true, "a larger JPEG does")
  -- No artist wall (The Odyssey Dash's painting): the candidate's size is unknown until it lands.
  local small = { kind = "framed", width = 453, height = 640 }
  eq(Viewer.needs_sharper(small, nil, A, 250), false)
  eq(Viewer.needs_sharper(small, nil, A, 600), true)
  eq(Viewer.needs_sharper(small, nil, A, nil), false)
  eq(Viewer.needs_sharper(nil, nil, A, 600), true, "nothing on screen yet")
  -- A landscape work measures its own window.
  local L = 1160 / 821
  near(Viewer.window_px({ kind = "framed", width = 1024, height = 725 }, L), 1024 * 0.659)
  near(Viewer.window_need({ w = 300, h = 212 }, L, 2), 300 * 0.659 * 2)
end)

test("viewer: an answer is drawn only when it brings more of the artwork into the window", function()
  local A = 821 / 1160
  local framed = { kind = "framed", width = 725, height = 1024 }
  eq(Viewer.better_picture(framed, { kind = "art", width = 320, height = 472 }, A), false, "the audit's downgrade is refused")
  eq(Viewer.better_picture(framed, { kind = "framed", width = 725, height = 1024 }, A), false, "the same picture again")
  eq(Viewer.better_picture(framed, { kind = "art", width = 1080, height = 1593 }, A), true)
  eq(Viewer.better_picture(nil, { kind = "art", width = 320, height = 472 }, A), true, "a blank slot takes any picture")
  eq(Viewer.better_picture({ kind = "art", width = 320, height = 472 }, { kind = "framed", width = 725, height = 1024 }, A), true)
end)

test("viewer: a zoom asks for the smallest picture that covers it, the widest on a fast link", function()
  local vs = {
    { width = 320, height = 472, url = "w320" }, { width = 640, height = 943, url = "w640" },
    { width = 1080, height = 1592, url = "w1080" }, { width = 1600, height = 2359, url = "w1600" },
  }
  eq(Viewer.zoom_choice(vs, 488, 4096, nil, 800000).url, "w640", "1x on a desktop window")
  eq(Viewer.zoom_choice(vs, 1170, 4096, 100000, 800000).url, "w1600", "past 1080 takes the widest")
  eq(Viewer.zoom_choice(vs, 900, 4096, 100000, 800000).url, "w1080", "a deeper zoom steps up")
  eq(Viewer.zoom_choice(vs, 488, 4096, 2000000, 800000).url, "w1600", "a measured fast link skips the steps")
  eq(Viewer.zoom_choice(vs, 9999, 4096, nil, 800000).url, "w1600", "nothing covers: the widest")
  eq(Viewer.zoom_choice(vs, 488, 1000, nil, 800000).url, "w640", "the texture limit bounds the choice")
  eq(Viewer.zoom_choice(nil, 488, 4096, nil, 800000), nil)
end)

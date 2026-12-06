local SS = require "lua.screen_scale"

test("screen_scale: a sideways phone is the exact desktop stage, shrunk", function()
  -- The owner's iPhone: 844x280 CSS, s = 280/600. The desktop page would be 1808.57x600, whose stage
  -- is the 1024x576 canvas framed on the beige page. Those are the layout dimensions the screens get.
  local d = SS.decide(844, 280, true)
  eq(d.mode, "phone_landscape")
  near(d.s, 280 / 600, 1e-9)
  near(d.page_h, 600, 1e-9)
  near(d.page_w, 844 / (280 / 600), 1e-9)
  near(d.w, 1024, 1e-9)
  near(d.h, 576, 1e-9)
  -- Exact copy: no tap boost, no panel boost. Every desktop size and position stays.
  eq(d.boost, 1)
  eq(d.panel_boost, 1)
  local big = SS.decide(932, 430, true)
  near(big.h, 576, 1e-9)
  near(big.w, 1024, 1e-9)
  eq(big.mode, "phone_landscape")
end)

test("screen_scale: a very short window stops shrinking at 0.45", function()
  local d = SS.decide(600, 200, true)
  eq(d.s, 0.45)
  near(d.page_h, 200 / 0.45, 1e-9)
  -- The stage is derived from the same 600-tall desktop page.
  local w, h = SS.stage(600 / 0.45, 200 / 0.45)
  near(d.w, w, 1e-9)
  near(d.h, h, 1e-9)
end)

test("screen_scale: the stage is the web player's framed canvas", function()
  -- 1808x600 is the owner's phone page at 3x: a 1024x576 stage, 12 px margins, 16 px top and bottom
  -- beige (the stage is 576 tall in a 600 window).
  local w, h, x, y = SS.stage(1808, 600)
  near(w, 1024, 1e-9)
  near(h, 576, 1e-9)
  near(x, (1808 - 1024) / 2, 1e-9)
  near(y, 12, 1e-9)
  -- A tablet window uses the 16:9 cap: 1000x744 inside 1024x768.
  local tw, th = SS.stage(1024, 768)
  near(tw, 1000, 1e-9)
  near(th, 744, 1e-9)
  -- Degenerate windows never produce a negative stage.
  local dw, dh = SS.stage(20, 20)
  ok(dw > 0 and dh > 0, "degenerate stage stays positive")
end)

test("screen_scale: corner_css stays for the desktop/portrait paths", function()
  eq(SS.corner_css(283, 48), 44)
  eq(SS.corner_css(390, 48), 48)
  eq(SS.corner_css(844, 64), 52)
  eq(SS.corner_css(200, 48), 44)
end)

test("screen_scale: fit shrinks a box into the visible area less the margin", function()
  -- A 250x299 settings panel inside 828x309 with an 8 px margin: height is the binding side.
  near(SS.fit(250, 299, 828, 309, 8), 293 / 299, 1e-9)
  -- A wide panel on a phone: width binds.
  near(SS.fit(900, 100, 828, 309, 8), 812 / 900, 1e-9)
  -- It fits: no shrink, and a degenerate box is a no-op.
  eq(SS.fit(100, 100, 828, 309, 8), 1)
  eq(SS.fit(0, 0, 828, 309, 8), 1)
  -- The same panel in 390 CSS px of height fits with the default margin.
  eq(SS.fit(250, 360, 844, 390, 8), 1)
end)

test("screen_scale: an upright phone is asked to turn; tablets and computers keep their layouts", function()
  eq(SS.decide(390, 844, true).mode, "phone_portrait")
  eq(SS.decide(390, 844, false).mode, "desktop")
  eq(SS.decide(768, 1024, true).mode, "tablet")
  eq(SS.decide(1024, 768, true).mode, "tablet")
  local desk = SS.decide(1366, 768, false)
  eq(desk.mode, "desktop")
  eq(desk.s, 1)
  eq(desk.boost, 1)
  eq(desk.panel_boost, 1)
  -- A desktop keeps its own canvas box: no stage substitution.
  near(desk.w, 1366, 1e-9)
  near(desk.h, 768, 1e-9)
  eq(SS.decide(800, 500, false).mode, "desktop")
  -- A coarse sideways window 600 or taller is a tablet/desktop, not the shrunk phone layout.
  eq(SS.decide(1024, 600, true).mode, "tablet")
end)

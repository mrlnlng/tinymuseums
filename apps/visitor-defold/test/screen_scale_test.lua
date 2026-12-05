local SS = require "lua.screen_scale"

test("screen_scale: a sideways phone is laid out 600 tall and shrunk", function()
  local d = SS.decide(844, 390, true)
  eq(d.mode, "phone_landscape")
  near(d.s, 0.65, 1e-9)
  near(d.h, 600, 1e-9)
  near(d.w, 844 / 0.65, 1e-9)
  -- 48 px corner control fits this height, so the web's 0.85/s boost is unchanged.
  near(d.boost, 0.85 / 0.65, 1e-9)
  near(d.panel_boost, 0.7 / 0.65, 1e-9)
  local big = SS.decide(932, 430, true)
  near(big.h, 600, 1e-9)
  eq(big.mode, "phone_landscape")
end)

test("screen_scale: a very short window stops shrinking at 0.45", function()
  local d = SS.decide(600, 200, true)
  eq(d.s, 0.45)
  near(d.h, 200 / 0.45, 1e-9)
end)

test("screen_scale: corner controls are 44-52 CSS px and cap the boost on short screens", function()
  -- A phone with the browser bars showing (828x309): a 56 px disc cannot be drawn at 1.65x.
  local short = SS.decide(828, 309, true)
  local corner = SS.corner_css(309, 48)
  near(corner, 46.35, 1e-9)
  near(short.boost, corner / (SS.CORNER_REF * short.s), 1e-9)
  eq(short.boost < 0.85 / short.s, true)
  -- The very short iPhone (757x283) still gets the 44 px Apple minimum.
  eq(SS.corner_css(283, 48), 44)
  -- Taller phones keep 48, never more than 52 even if a caller asks for more.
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

test("screen_scale: an upright phone is asked to turn; tablets and computers are not", function()
  eq(SS.decide(390, 844, true).mode, "phone_portrait")
  eq(SS.decide(390, 844, false).mode, "desktop")
  eq(SS.decide(768, 1024, true).mode, "tablet")
  eq(SS.decide(1024, 768, true).mode, "tablet")
  local desk = SS.decide(1366, 768, false)
  eq(desk.mode, "desktop")
  eq(desk.s, 1)
  eq(desk.boost, 1)
  eq(desk.panel_boost, 1)
  eq(SS.decide(800, 500, false).mode, "desktop")
end)

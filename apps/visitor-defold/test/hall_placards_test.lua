local P = require "lua.hall_placards"

test("placards: sizes as overlay.ts gives them at 390 px (8 px plaque floor, title 15 px)", function()
  local vw = 7.7907 * 390 / 844
  local s = P.sizes(vw, 390)
  near(s.plaque.width, 0.86 * 0.78)
  near(s.plaque.em, 8 * vw / 390, 1e-9)
  near(s.title.em, 2.02 * 0.069, 1e-9)
  near(P.title_y({ x = 0, y = 2, h = 3 }, 0.2, 10, s.per_px), 3.57, 1e-9)
  -- A tall title on a short view stays under the top.
  near(P.title_y({ x = 0, y = 2, h = 3 }, 0.2, 3.6, s.per_px), 3.4 - 4 * s.per_px, 1e-9)
end)

test("placards: the artist's line is clamped to five lines with an ellipsis", function()
  local lines_of = function(t) return math.ceil(#t / 10) end
  eq(P.clamp("short", lines_of), "short")
  local long = ("word "):rep(20)
  local c = P.clamp(long, lines_of, 5)
  ok(lines_of(c) <= 5 and c:sub(-3) == "…", c)
  eq(P.clamp(nil, lines_of), "")
  -- The plaque's own clamp: on a sideways phone the 8 px floor makes five lines taller than the
  -- plaque, so sizes() lowers M.LINES and clamp cuts the artist's line to what fits.
  local short = P.sizes(17.15, 1608, 0.515)
  ok(P.LINES < 5, "a sideways phone fits fewer than five lines: " .. P.LINES)
  local fitted = P.clamp(long, lines_of)
  ok(lines_of(fitted) <= P.LINES and fitted:sub(-3) == "…", fitted)
end)

test("placards: titles break as the web's text-wrap: balance does", function()
  local measure = function(s) return #s end
  -- The two long titles the audit names: greedy would leave "...Falling / Star" and "...Cherry / Blossoms".
  eq(P.balance("Catbus by the Cherry Blossoms", 18, measure), "Catbus by the\nCherry Blossoms")
  eq(P.balance("Howl and the Falling Star", 18, measure), "Howl and the\nFalling Star")
  eq(P.balance("short", 18, measure), "short")
end)

test("placards: a title is written once well inside the view, over 0.9 s", function()
  eq(P.in_middle(1.3, 0, 3.6), true)
  eq(P.in_middle(1.4, 0, 3.6), false)
  local share, alpha, drop = P.reveal(0)
  eq(share, 0); eq(alpha, 0); near(drop, 0.35)
  share = P.reveal(0.9)
  eq(share, 1)
  eq((P.reveal(0, true)), 1)
  eq(P.prefix("Kiki’s", 0.5), "Kik")
  eq(P.prefix("Kiki’s", 1), "Kiki’s")
  eq(P.prefix("Kiki", 0.01), "K")
  eq(P.prefix("Kiki", 0), "")
end)

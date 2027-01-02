local C = require "lua.pondcinema"

test("fishing style settings validate and cycle old or missing preferences", function()
  local key = C.choice(C.SETTINGS[1], {})
  eq(key, "comet")
  local next_key = C.choice(C.SETTINGS[1], { reel_fx = "lily" }, true)
  eq(next_key, "comet")
  local default_view = C.choice(C.SETTINGS[3], { fish_view = "old-value" })
  eq(default_view, "bank")
  eq(C.reveal_style({ tier = "legendary" }, "bubble"), "bubble")
  eq(C.reveal_style({ variant = "moonlit" }, "auto"), "moon")
  eq(C.reveal_style({ is_new_species = true }, "auto"), "postcard")
  eq(C.reveal_style({ tier = "rare" }, "auto"), "curtain")
  eq(C.reveal_style({ tier = "common" }, "auto"), "bubble")
end)

test("all reel curves start at the cast and end at the ordinary landing point", function()
  local landing = { x = .78, y = .72 }
  for _, style in ipairs(C.SETTINGS[1].choices) do
    local start = C.reel_pose(style, 0, landing)
    near(start.x, landing.x)
    near(start.y, landing.y)
    local previous = start
    for i = 1, 100 do
      local next_pose = C.reel_pose(style, i / 100, landing)
      ok(math.abs(previous.x - next_pose.x) < .04, "reel curve jumped")
      ok(math.abs(previous.y - next_pose.y) < .04, "reel curve jumped")
      previous = next_pose
    end
    near(previous.x, landing.x - .2)
    near(previous.y, landing.y + .012)
  end
end)

test("the reel and reveal effects stay within their GUI node pools", function()
  local drawn = 0
  local function paint(_, _, x, y, w, h, _, alpha)
    drawn = drawn + 1
    ok(x == x and y == y and w >= 0 and h >= 0, "invalid drawing rect")
    ok(not alpha or (alpha >= 0 and alpha <= 1), "invalid opacity")
  end
  local function point(p) return p.x * 800, p.y * 500 end
  for i = 0, 100 do
    for _, style in ipairs(C.SETTINGS[1].choices) do
      drawn = 0
      C.reel_layer(paint, style, i / 100, { x = .78, y = .72 }, point, 1, 0)
      ok(drawn > 0 and drawn <= 26, "reel pool overflow")
    end
    for style, duration in pairs(C.DURATION) do
      ok(duration * C.ACCENT[style] < duration, "catch accent must precede the card")
      for _, first in ipairs({ false, true }) do
        drawn = 0
        C.reveal_layer(paint, "catch-puffer", style, i / 100, 390, 280, 262, 217, first)
        ok(drawn > 0 and drawn <= 48, "reveal pool overflow")
      end
    end
  end
end)

test("a completed reveal holds before the hero fades and the stats card appears", function()
  for style, duration in pairs(C.DURATION) do
    local u, card, hero = C.reveal_timing(style, duration + .30)
    eq(u, 1)
    eq(card, 0)
    eq(hero, 1)
    local handoff = C.card_at(style)
    u, card, hero = C.reveal_timing(style, handoff + C.DISSOLVE * .48)
    ok(card > 0 and card < .25, "card entered too early")
    ok(hero > 0 and hero < .25, "hero illustration competes with card")
    u, card, hero = C.reveal_timing(style, handoff + C.DISSOLVE + .01)
    eq(card, 1)
    eq(hero, 0)
  end
end)

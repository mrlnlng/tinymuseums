local C = require "lua.colorgame"

-- A plain LCG: the properties hold for any stream.
local function seeded(seed)
  local s = seed
  return function() s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648 end
end

test("colorgame: the colour maths matches lib/color.ts", function()
  local l = C.hex_to_oklab("#c22252")
  near(l.L, 0.5343877878439636, 1e-9); near(l.a, 0.1903356451811462, 1e-9); near(l.b, 0.03495118281525955, 1e-9)
  eq(C.to_hex(C.oklch(0.7, 0.12, 140)), "#75b168")
  eq(C.to_hex({ L = 0.62, a = 0.05, b = -0.03 }), "#9a7a98")
  for _, hex in ipairs({ "#ff0000", "#00ff00", "#0000ff", "#8a8a8a", "#fff1d2", "#6d402e", "#c22252" }) do
    local lab = C.hex_to_oklab(hex)
    ok(C.in_gamut(lab), hex); ok(C.delta_e(lab, C.hex_to_oklab(C.to_hex(lab))) < 0.002, hex)
  end
  local white = C.linear_to_oklab(1, 1, 1)
  near(white.L, 1, 1e-4); near(white.a, 0, 1e-4); near(white.b, 0, 1e-4)
  eq(C.delta_e({ L = 0, a = 0, b = 0 }, { L = 3, a = 4, b = 0 }), 5)
end)

test("colorgame: separation and show time tighten with the streak, down to a floor", function()
  for s = 0, 199 do ok(C.separation(s) >= C.separation(s + 1)); ok(C.show_s(s) >= C.show_s(s + 1)) end
  near(C.separation(0), 0.05, 1e-12); eq(C.separation(500), 0.018)
  eq(C.show_s(0), 1.4); eq(C.show_s(500), 0.7)
end)

test("colorgame: rounds keep every option unique, in gamut and correctly spaced", function()
  for seed = 1, 20 do
    for streak = 0, 30 do
      local r = C.make_round(streak, seeded(seed * 1000 + streak))
      local d = C.separation(streak)
      eq(#r.options, 4); eq(r.options[r.answer], r.target)
      local labs, seen = {}, {}
      for i, hex in ipairs(r.options) do
        ok(hex:match("^#%x%x%x%x%x%x$"), hex); ok(not seen[hex]); seen[hex] = true
        labs[i] = C.hex_to_oklab(hex); ok(C.in_gamut(labs[i]), hex)
      end
      for i = 1, 4 do for j = i + 1, 4 do ok(C.delta_e(labs[i], labs[j]) >= 0.7 * d) end end
      for i = 1, 4 do
        if i ~= r.answer then ok(math.abs(C.delta_e(labs[r.answer], labs[i]) - d) <= d * 0.1 + 1e-9) end
      end
    end
  end
end)

test("colorgame: a run shows, masks, takes picks and ends on the first miss", function()
  local g = C.new(2, seeded(7))
  eq(g.phase, "intro")
  eq(g:start()[1].sound, "click"); eq(g.phase, "show"); eq(g:panel(), g.round.target)
  eq(#g:choose(1), 0) -- no picks while showing
  g:tick(1.39); eq(g.phase, "show"); g:tick(0.02); eq(g.phase, "mask"); eq(g:panel(), "#8a8a8a")
  g:tick(0.35); eq(g.phase, "pick")
  local ev = g:choose(g.round.answer)
  eq(ev[1].sound, "success"); eq(g.streak, 1); eq(#ev, 1) -- best stays 2
  eq(#g:choose(1), 0) -- the right answer is shown for a beat
  g:tick(0.5); eq(g.phase, "show"); eq(g.picked, nil)
  g:tick(1.35); g:tick(0.35); eq(g.phase, "pick")
  local wrong = g.round.answer % 4 + 1
  ev = g:choose(wrong)
  eq(g.phase, "over"); eq(g.picked, wrong)
  eq(ev[1].quest, "color-recall"); eq(ev[1].score, 1); eq(ev[2].sound, "failure")
  eq(ev[3].earn.game, "colorrecall"); eq(ev[3].earn.score, 1); eq(ev[4], nil)
  g:start(); eq(g.streak, 0); eq(g.phase, "show")
end)

test("colorgame: a miss on the first colour earns nothing; a new best is reported", function()
  local g = C.new(0, seeded(3))
  g:start(); g:tick(2); g:tick(1)
  local ev = g:choose(g.round.answer)
  eq(ev[2].best, 1)
  g:tick(1); g:tick(2); g:tick(1)
  g:choose(g.round.answer % 4 + 1)
  local h = C.new(0, seeded(4)); h:start(); h:tick(2); h:tick(1)
  ev = h:choose(h.round.answer % 4 + 1)
  eq(#ev, 2)
end)

local SG = require "lua.sketchguess"

local function seq(...)
  local v, i = { ... }, 0
  return function() i = i % #v + 1; return v[i] end
end

local function dto(round, answer)
  return { round = round, poolSize = 26, answer = { pieceId = answer, title = "Seal Friends", artistName = "Ann" },
    choices = { { pieceId = "a", title = "A" }, { pieceId = "b", title = "B" }, { pieceId = "c", title = "C" }, { pieceId = "d", title = "D" } } }
end

test("sketchguess: a plan keeps the first round and gives distinct paintings", function()
  local plan = SG.plan(26, 3, { first = 5, rng = math.random })
  eq(#plan, 3); eq(plan[1], 5)
  local seen = {}
  for _, r in ipairs(plan) do ok(not seen[r % 26], "repeat"); seen[r % 26] = true; ok(r >= 0 and r < 1000) end
  -- Avoided paintings come last, only when nothing fresh is left.
  local avoid = {}
  for r = 0, 24 do avoid[r] = true end
  eq(SG.plan(26, 1, { avoid = avoid, rng = math.random })[1] % 26, 25)
end)

test("sketchguess: best keys match the web's localStorage names", function()
  eq(SG.best_key("sketch", "medium"), "tiny-museum:sketch-best")
  eq(SG.best_key("sketch", "hard"), "tiny-museum:sketch-best:hard")
  eq(SG.best_key("zoom", "easy"), "tiny-museum:sketch-best:zoom:easy")
end)

test("sketchguess: three rounds score by step, a streak of three earns a bonus, and the end claims", function()
  local g = SG.new({ mode = "zoom", difficulty = "hard" }, seq(0.1, 0.5, 0.9), 7)
  eq(g.phase, "choosing"); eq(g:heading(), "Guess the painting")
  local ev = g:start("easy", "sketch")
  eq(g.phase, "loading"); eq(ev[#ev].load, 7); eq(ev[1].value, "easy"); eq(ev[2].value, "sketch"); eq(ev[3].track, "sketch_start")
  g:loaded(7, dto(7, "a")); eq(g.phase, "guessing"); eq(#g.plan, 3); eq(g:heading(), "Round 1 of 3")
  eq(g:clue(), 0.045); g:reveal_more(); eq(g:clue(), 0.11)
  g:choose("a"); eq(g.scores[1], 2); eq(g:message(), "Yes! 2 stars"); eq(g:choice_state("a"), "right"); eq(g:choice_state("b"), "faded")
  ev = g:next(); eq(ev[1].load, g.plan[2])
  g:loaded(g.plan[2], dto(g.plan[2], "b")); g:choose("b")
  g:next(); g:loaded(g.plan[3], dto(g.plan[3], "c"))
  ev = g:choose("c"); eq(ev[1].sound, "level-up"); eq(g:message(), "3 in a row! Bonus star"); eq(g.bonus, 1)
  ev = g:next(); eq(g.phase, "done"); eq(g:total(), 9)
  eq(ev[2].track, "sketch_finish")
  eq(ev[3].earn.game, "sketch"); eq(ev[3].earn.score, 9); eq(ev[4].save, "tiny-museum:sketch-best:easy"); eq(ev[4].value, 9)
  eq(g:mood(), "cheering")
end)

test("sketchguess: the bunny draws, cheers, is sad, and rests between rounds", function()
  local g = SG.new({}, seq(0.3), 2)
  eq(g:mood(), "idle")
  g:start("medium"); g:loaded(2, dto(2, "a"))
  eq(g:mood(true), "drawing"); eq(g:mood(false), "idle")
  g:choose("a"); eq(g:mood(), "cheering")
  g:next(); g:loaded(g.plan[2], dto(g.plan[2], "b")); g:choose("c"); eq(g:mood(), "sad")
end)

test("sketchguess: a wrong pick names the painting and a failed load can be retried", function()
  local g = SG.new({}, seq(0.3), 2)
  g:start("medium")
  eq(g:failed(2)[1].sound, "error"); eq(g.phase, "error")
  eq(g:retry()[1].load, 2)
  g:loaded(99, dto(99, "a")); eq(g.phase, "loading") -- an answer for another round is ignored
  g:loaded(2, dto(2, "a")); g:choose("b")
  eq(g.scores[1], 0); eq(g:message(), "It was Seal Friends by Ann"); eq(g:choice_state("b"), "wrong"); eq(g:mood(), "sad")
  g:play_again(); eq(g.phase, "choosing"); eq(#g.plan, 3); eq(#g.scores, 0)
end)

test("sketchguess: the zoom focus lands on the inked cells", function()
  local f = SG.pick_focus(function(x, y) return (x >= 40 and x < 50 and y >= 20 and y < 30) and 255 or 0 end, 60, 60, function() return 0 end)
  near(f.x, 4.5 / 6); near(f.y, 2.5 / 6)
end)

test("sketchguess: sharing tries the system share sheet, then the clipboard, keeping the text's new lines", function()
  local js = SG.share_js("a\nb's \"c\"")
  ok(js:find("navigator.share({text:t})", 1, true)); ok(js:find("navigator.clipboard.writeText(t)", 1, true))
  ok(js:find("AbortError", 1, true)); ok(js:find([[("a\nb's \"c\"")]], 1, true), js)
end)

test("sketchguess: the clue eases as the web's CSS transitions do", function()
  local function near(a, b) ok(math.abs(a - b) < 0.002, a .. " ~ " .. b) end
  near(SG.BLUR_EASE(0.5), 0.8024); near(SG.BLUR_EASE(0.25), 0.4085)
  near(SG.ZOOM_EASE(0.5), 0.9614); eq(SG.ZOOM_EASE(0), 0); eq(SG.ZOOM_EASE(1), 1)
end)

test("sketchguess: the share text is the web's", function()
  eq(SG.share_text("Tiny", "sketch", "easy", { 3, 0 }, 1, "https://x/museum"),
    "Guess the Painting at Tiny\nSketch · easy\n⭐⭐⭐ " .. ("▫️"):rep(3) .. "\n3/6 stars +1 streak bonus\nhttps://x/museum")
end)


local B = require "lua.minigame_board"
local SG = require "lua.sketchguess"
local Book = require "lua.sketchbook"

test("minigame board: every game has its words, and the footer says where the player stands", function()
  for _, id in ipairs(B.ORDER) do ok(B.GAMES[id].tab and B.GAMES[id].about, id) end
  local b = B.parse({ rows = { { rank = 1, name = "Moss", points = 9 }, { rank = 2, name = "Fern", points = 8 } }, me = { rank = 2, name = "Fern", points = 8 } })
  eq(b.rows[2].mine, true); eq(B.footer("ready", b, true), nil)
  local far = B.parse({ rows = { { rank = 1, name = "Moss", points = 9 } }, me = { rank = 12, name = "Fern", points = 3 } })
  eq(B.footer("ready", far, true), "You're 12th with 3.")
  ok(B.footer("ready", far, false):find("Sign in"))
  ok(B.footer("loading"):find("Fetching")); ok(B.footer("failed"):find("didn't load"))
  ok(B.footer("ready", B.parse({ rows = {} }), true):find("No scores yet"))
  eq(B.place_line(3, true), "You're 3rd on the leaderboard!"); eq(B.place_line(14, true), "You're 14th of all players."); eq(B.place_line(3, false), nil)
end)

test("minigame board: a Sketch Guess streak is handed over once, across games, and never lost to a miss", function()
  local g = SG.new({}, math.random, 0)
  eq(g:take_run(), nil)
  local function answer(right)
    g.phase, g.loaded = "guessing", { answer = { pieceId = "a", title = "A", artistName = "B" } }
    g:choose(right and "a" or "b")
  end
  answer(true); answer(true); eq(g:take_run(), 2); eq(g:take_run(), nil)
  answer(true); answer(false); eq(g.streak, 0); eq(g:take_run(), 3)
  answer(false); eq(g:take_run(), nil)
end)

test("minigame board: the card fits its window, ten rows in one column or five beside five", function()
  for _, w in ipairs({ { 375, 667 }, { 390, 844 }, { 844, 390 }, { 667, 375 }, { 1366, 768 } }) do
    local L = Book.board(w[1], w[2], { 80, 80, 130 })
    ok(L.card.y >= 0 and L.card.y + L.card.h <= w[2], w[1] .. " card height " .. L.card.h)
    ok(L.card.x >= 0 and L.card.x + L.card.w <= w[1])
    eq(#L.rows_list, 10); eq(#L.tabs_list, 3)
    for _, r in ipairs(L.rows_list) do ok(r.x >= L.card.x and r.x + r.w <= L.card.x + L.card.w and r.y + r.h <= L.note.y) end
    ok(L.tabs_list[3].x + L.tabs_list[3].w <= L.card.x + L.card.w - 13)
    eq(L.rows_list[6].x > L.rows_list[1].x, w[2] < 500)
  end
end)

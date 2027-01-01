local B = require "lua.odyssey_board"

test("odyssey board: keeps good rows, marks the player's own and says where they stand", function()
  local b = B.parse({ rows = { { rank = 1, name = "Moss", points = 900, seconds = 60 }, { rank = 2 }, { rank = 2, name = "Fern", points = 800, seconds = 50 } },
    me = { rank = 2, name = "Fern", points = 800, seconds = 50 } })
  eq(#b.rows, 2); eq(b.rows[1].mine, nil); eq(b.rows[2].mine, true)
  eq(B.footer("ready", b, true), nil)
  local far = B.parse({ rows = { { rank = 1, name = "Moss", points = 900 } }, me = { rank = 23, name = "Fern", points = 10 } })
  eq(B.footer("ready", far, true), "You're 23rd with your best run.")
  ok(B.footer("ready", far, false):find("Sign in"))
  ok(B.footer("failed", nil, true):find("didn't load"))
  eq(B.parse(nil), nil); eq(B.parse({}), nil)
end)

test("odyssey board: ordinals and the game-over line", function()
  eq(B.ordinal(1), "1st"); eq(B.ordinal(2), "2nd"); eq(B.ordinal(11), "11th"); eq(B.ordinal(113), "113th"); eq(B.ordinal(43), "43rd")
  eq(B.place_line(3, true), "You're 3rd on the leaderboard!")
  eq(B.place_line(3, false), nil); eq(B.place_line(nil, true), nil)
end)

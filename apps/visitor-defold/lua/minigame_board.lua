-- The computer's games' top 10s (GET /api/minigames/<game>/leaderboard, POST /api/minigames/<game>/score), without
-- Defold calls: which games, their words, and when a streak is worth sending. Rows are read by lua/odyssey_board.lua.
local Board = require "lua.odyssey_board"
local M = {}

M.ORDER = { "sketch", "colorrecall", "rps" }
M.GAMES = {
  sketch = { tab = "Sketch Guess", about = "Most paintings guessed in a row" },
  colorrecall = { tab = "Color Recall", about = "Longest streaks" },
  rps = { tab = "Rock Paper Scissors", about = "Most rounds won" },
}

M.parse = Board.parse

-- The line under the rows, or nil. state: "loading" | "failed" | "ready"; member: true, false, or nil while unknown.
function M.footer(state, board, member)
  if state == "loading" then return "Fetching the scores…" end
  if state == "failed" or not board then return "The scores didn't load. Try again in a moment." end
  if member == false then return "Sign in and your scores count too." end
  if board.me and not board.mine then return ("You're %s with %d."):format(Board.ordinal(board.me.rank), board.me.points) end
  if #board.rows == 0 then return "No scores yet. Yours could be the first!" end
  return nil
end

-- What a finished game's card says about the place its streak earned, or nil to say nothing.
function M.place_line(rank, improved)
  if not (rank and improved) then return nil end
  return rank <= 10 and ("You're %s on the leaderboard!"):format(Board.ordinal(rank)) or ("You're %s of all players."):format(Board.ordinal(rank))
end

return M

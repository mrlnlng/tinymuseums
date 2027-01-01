-- The Odyssey Dash's leaderboard (GET /api/odyssey/leaderboard, POST /api/odyssey/score), without Defold calls:
-- what the server's answer becomes on the logbook's two pages.
local M = {}
M.PAGE = 5 -- rows on each page of the logbook

local function row(r)
  if type(r) ~= "table" or type(r.name) ~= "string" then return nil end
  local rank, points = tonumber(r.rank), tonumber(r.points)
  if not (rank and points) then return nil end
  return { rank = rank, name = r.name, points = points }
end

function M.parse(data)
  if type(data) ~= "table" or type(data.rows) ~= "table" then return nil end
  local out = { rows = {}, me = row(data.me) }
  for _, r in ipairs(data.rows) do
    local clean = row(r)
    if clean and #out.rows < 10 then out.rows[#out.rows + 1] = clean end
  end
  -- The player's own row, by rank, points and name: the board carries no ids.
  local me = out.me
  for _, r in ipairs(out.rows) do
    if me and not out.mine and r.rank == me.rank and r.points == me.points and r.name == me.name then r.mine, out.mine = true, true end
  end
  return out
end

function M.ordinal(n)
  local tens, ones = n % 100, n % 10
  local tail = (tens >= 11 and tens <= 13) and "th" or ones == 1 and "st" or ones == 2 and "nd" or ones == 3 and "rd" or "th"
  return n .. tail
end

-- The line under the rows. state: "loading" | "failed" | "ready"; member: true, false, or nil while unknown.
function M.footer(state, board, member)
  if state == "loading" then return "Fetching the scores…" end
  if state == "failed" or not board then return "The scores didn't load. Try again in a moment." end
  if member == false then return "Sign in and your best run counts too." end
  if board.me and not board.mine then return ("You're %s with your best run."):format(M.ordinal(board.me.rank)) end
  if #board.rows == 0 then return "No runs yet. Yours could be the first!" end
  return nil
end

-- What the game-over card says about the place a run earned, or nil to say nothing.
function M.place_line(rank, improved)
  if not (rank and improved) then return nil end
  return rank <= 10 and ("You're %s on the leaderboard!"):format(M.ordinal(rank)) or ("You're %s of all sailors."):format(M.ordinal(rank))
end

return M

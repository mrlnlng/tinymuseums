-- Rock, paper, scissors with another player, as this page sees it (mocks 9 and 10). The room decides
-- every round (presence room-logic.ts): this only keeps what to show. Phases: "pick" (Pick one!),
-- "waiting" (we picked; Waiting for <Name>...), "result" (both picks, the winner, Play again / All done).
-- Times are seconds on the caller's clock. No Defold calls.
local M = {}

M.QUIET_SECONDS = 30 -- nothing from either player this long: the game ends for both, kindly
M.CHOICES = { "rock", "paper", "scissors" }
M.LABELS = { rock = "Rock", paper = "Paper", scissors = "Scissors" }
local BEATS = { rock = "scissors", scissors = "paper", paper = "rock" }
local REASONS = { rock = "Rock smashes scissors", scissors = "Scissors cut paper", paper = "Paper covers rock" }

function M.new() return {} end

-- The room started a round (the first, or the next after both pressed Play again). The caller may
-- keep g.name and g.kind (who they are) across rounds; close clears them.
function M.start(g, m, clock)
  g.with, g.round, g.score = m.with, m.round, { m.score[1], m.score[2] }
  g.phase, g.pick, g.result, g.again, g.chip, g.at = "pick", nil, nil, false, nil, clock
end

function M.playing(g) return g.phase ~= nil end

-- Our pick: once a round, only while picking. True when it should go to the room.
function M.pick(g, choice, clock)
  if g.phase ~= "pick" or not BEATS[choice] then return false end
  g.pick, g.phase, g.at = choice, "waiting", clock
  return true
end

-- The room's result for this round (a stale or someone else's is ignored). The winner's chip waits
-- for the site's answer: "+3 stamps!" or, past today's five paid wins, "Great game!".
function M.result(g, m, clock)
  if not g.phase or m.with ~= g.with or m.round ~= g.round then return false end
  g.phase, g.result, g.pick, g.again, g.at = "result", m, m.you, false, clock
  g.score = { m.score[1], m.score[2] }
  g.chip = m.outcome == "win" and "pending" or nil
  return true
end

-- The site paid (granted > 0) or did not (capped, or it failed): what the winner's chip reads.
function M.paid(g, granted)
  if g.chip ~= "pending" then return end
  g.chip = (granted or 0) > 0 and "stamps" or "great"
end

-- Play again: once per result. True when it should go to the room.
function M.again(g, clock)
  if g.phase ~= "result" or g.again then return false end
  g.again, g.at = true, clock
  return true
end

function M.quiet(g, clock) return g.phase ~= nil and clock - g.at >= M.QUIET_SECONDS end

function M.close(g)
  for k in pairs(g) do g[k] = nil end
end

-- The result's words, from our side: the headline and the reason line.
function M.headline(outcome, name)
  if outcome == "win" then return "You win!" end
  if outcome == "lose" then return name .. " wins!" end
  return "It's a tie!"
end

function M.reason(you, them)
  if you == them then return "You both picked " .. you end
  return BEATS[you] == them and REASONS[you] or REASONS[them]
end

-- What the other player hears when the game ends.
function M.ended(why, name)
  if why == "quit" then return name .. " is all done playing. Good game!" end
  if why == "gone" then return name .. " had to go. Good game!" end
  return "The game took a nap. Play again soon!"
end

return M

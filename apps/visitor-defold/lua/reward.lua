-- A finished game's coins (economy/lib/claim.ts buildClaim, earn('game', ...)): the body of
-- POST /api/wallet/claim. The server works out the amount from the score and refuses a repeat of the
-- same run (claim key game:<day>:<runId>), so the request is safe to retry. No Defold calls.
local M = {}

local ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz"

local function base36(n)
  n = math.floor(n)
  if n <= 0 then return "0" end
  local s = ""
  while n > 0 do
    local d = n % 36
    s = ALPHABET:sub(d + 1, d + 1) .. s
    n = (n - d) / 36
  end
  return s
end

-- "r", the time in ms base 36, then 10 random characters: [a-z0-9], 8..40 long as the server asks.
function M.run_id(now_ms, rng)
  rng = rng or math.random
  local tail = {}
  for i = 1, 10 do
    local d = math.floor(rng() * 36)
    tail[i] = ALPHABET:sub(d + 1, d + 1)
  end
  return ("r" .. base36(now_ms) .. table.concat(tail)):sub(1, 40)
end

-- game: colorrecall | sketch | pond; score 0..100; tz: minutes east of UTC. nil when there is nothing to claim.
function M.claim(game, score, tz, run_id)
  score = math.floor(tonumber(score) or 0)
  if score <= 0 then return nil end
  return { source = "game", game = game, score = math.min(score, 100), runId = run_id, tzOffset = math.floor(tz or 0) }
end

return M

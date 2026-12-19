-- One priority rule for every download the visitor's first minute shares a connection with. The hall's
-- art queue, the NPC sheets, the room packs, the viewer's 2x backdrop and the old door-metadata page each
-- used to start on its own clock, so on a slow phone ten NPC sheets, a pond pack and a 1.9 MB backdrop
-- took the bandwidth the first two paintings needed and the wall timed out.
--
-- The rule: while the visitor is waiting for a painting (the tapped one, one on screen, or the nearest
-- one they are walking to), optional downloads wait. A source that waits reports what it still wants
-- with M.wait(source, n); everything optional asks M.background_ok() before it starts a request.
-- No Defold calls, so it runs under plain LuaJIT; modules are shared by every script in the engine, so
-- the hall script, the NPC script, the pack script and the viewer's GUI script read the same table.
local M = {}

-- source -> number of paintings that source is still waiting to show (0 or nil: nothing waiting).
M.waiting = {}
-- source -> true while that source has not yet learnt what it will want (the hall before its first page).
M.pending = {}
-- Seconds of quiet after the last painting appeared before optional work starts, so the sharp tier that
-- follows a preview is not raced by a walk sheet started in the same frame.
M.SETTLE = 0.5
-- Optional work waits at most this long (s) after the last painting made progress (a byte arrived or a
-- picture appeared): a wall that can never load (the visitor is offline, or the art server is down)
-- must not keep the NPCs frozen for the whole visit, but a slow wall that is still loading keeps the
-- connection however long that takes.
M.MAX_HOLD = 30
-- A speculative download (a room pack nobody asked for yet) starts only if the measured link would bring
-- it in this many seconds; a slower link leaves it for the room's own entry.
M.SPECULATE_SECONDS = 30
-- Transfers smaller than this say more about latency than bandwidth and are not sampled.
M.SAMPLE_MIN_BYTES = 60000
M.SAMPLES = 6

M.quiet_since = nil
M.hold_since = nil
M.progress_at = nil
M.samples = {}

local function count()
  local n = 0
  for _, v in pairs(M.waiting) do n = n + (v or 0) end
  for _, v in pairs(M.pending) do if v then n = n + 1 end end
  return n
end

-- A source reports how many paintings it still waits for (n = 0 when none). now: seconds, any clock.
function M.wait(source, n, now)
  M.waiting[source] = (n and n > 0) and n or nil
  M.tick(now)
end

-- A source that will want paintings but does not know which yet (the hall's metadata is in flight).
function M.expect(source, on, now)
  M.pending[source] = on and true or nil
  M.tick(now)
end

-- A source is gone (its room was left): nothing it said holds any more.
function M.forget(source, now)
  M.waiting[source], M.pending[source] = nil, nil
  M.tick(now)
end

function M.tick(now)
  now = now or 0
  if count() > 0 then
    M.quiet_since = nil
    M.hold_since = M.hold_since or now
  else
    M.quiet_since = M.quiet_since or now
    M.hold_since = nil
  end
end

-- A painting made progress (bytes arrived, or a picture appeared): the hold is not stuck.
function M.progress(now)
  M.progress_at = now
end

-- One finished transfer: bytes over seconds from request to answer. Several at once share the link,
-- so each underestimates it; the best of the last few is the estimate.
function M.sample(bytes, seconds)
  if not bytes or bytes < M.SAMPLE_MIN_BYTES or not seconds or seconds <= 0 then return end
  local s = M.samples
  s[#s + 1] = bytes / seconds
  while #s > M.SAMPLES do table.remove(s, 1) end
end

-- Bytes a second the link has shown lately, or nil before anything big enough has been timed.
function M.rate()
  local best
  for _, r in ipairs(M.samples) do if not best or r > best then best = r end end
  return best
end

-- The middle of the recent samples (the lower middle of an even count), nil before any: one lucky
-- transfer (a cache hit, a burst) does not make a slow link fast, as it does for M.rate().
function M.typical_rate()
  local n = #M.samples
  if n == 0 then return nil end
  local s = {}
  for i = 1, n do s[i] = M.samples[i] end
  table.sort(s)
  return s[math.ceil(n / 2)]
end

-- May a speculative download of `bytes` start? Only when nothing waits (background_ok) and the link
-- has been measured fast enough to finish it soon. A link nothing has been timed on (a hall with no
-- streamed paintings) keeps the plain idle rule: every real hall times its paintings before it idles.
function M.speculate_ok(bytes, now)
  if not M.background_ok(now) then return false end
  local r = M.rate()
  if not r then return true end
  return (bytes or 0) / r <= M.SPECULATE_SECONDS
end

-- True when the visitor is waiting for a painting right now.
function M.busy()
  return count() > 0
end

-- May optional work start? kind is for the probe only ("npc-walk", "pack", "backdrop", "doors", ...).
function M.background_ok(now)
  now = now or 0
  if count() == 0 then
    return M.quiet_since == nil or now - M.quiet_since >= M.SETTLE
  end
  if M.hold_since == nil then return false end
  return now - math.max(M.hold_since, M.progress_at or M.hold_since) >= M.MAX_HOLD
end

-- Tests start from a clean slate.
function M.reset()
  M.waiting, M.pending, M.quiet_since, M.hold_since = {}, {}, nil, nil
  M.progress_at, M.samples = nil, {}
end

return M

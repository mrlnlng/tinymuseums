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
-- Optional work never waits longer than this from the first wait (s): a wall that can never load (the
-- visitor is offline, or the art server is down) must not keep the NPCs frozen for the whole visit.
M.MAX_HOLD = 45

M.quiet_since = nil
M.hold_since = nil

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
  return M.hold_since ~= nil and now - M.hold_since >= M.MAX_HOLD
end

-- Tests start from a clean slate.
function M.reset()
  M.waiting, M.pending, M.quiet_since, M.hold_since = {}, {}, nil, nil
end

return M

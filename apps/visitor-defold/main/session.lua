-- State that outlives a room ([script] shared_state = 1 shares modules across collections).
-- gen: moves on every room change; anything asynchronous records it and drops its result if it moved.
-- hooks: test builds only (tiny.test_hooks = 1).
local M = { gen = 0, hooks = sys.get_config_int("tiny.test_hooks", 0) == 1 }

-- GET /api/me once per account change, shared by every script that asks (H2-31: the hall, the economy and
-- the account sheets each asked at boot, three requests for one answer). version is main/account.lua's
-- Account.version: signing in or out asks again. ask(reply) makes the request with the caller's own
-- client and calls reply(r) with its { outcome, status, body }; done(r) gets the shared answer, at once
-- when it is already here. An ask whose answer never comes back (its room was left and its transport
-- dropped it) does not hold the others: after STALE seconds the next caller asks again.
-- An answer serves only the askers of the same moment (the boot): a room entered later asks afresh,
-- so an expired token is still noticed there.
local STALE, FRESH = 15, 10
local me = nil -- { version, at, r, waiting }

function M.me(version, ask, done)
  local now = socket and socket.gettime() or os.time()
  if not me or me.version ~= version or (not me.r and now - me.at > STALE) or (me.r and now - me.got > FRESH) then
    local entry = { version = version, at = now, waiting = {} }
    me = entry
    ask(function(r)
      if entry.r then return end
      entry.r, entry.got = r, socket and socket.gettime() or os.time()
      -- A failed answer is not kept: the next caller asks again.
      if r.outcome ~= "ok" and me == entry then me = nil end
      local waiting = entry.waiting
      entry.waiting = {}
      for _, f in ipairs(waiting) do f(r) end
    end)
  end
  local entry = me
  if entry and entry.r then return done(entry.r) end
  if entry then entry.waiting[#entry.waiting + 1] = done end
end

function M._reset_me() me = nil end

return M

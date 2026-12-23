local Net = require "lua.net"

test("net: a member's writes count as pending until the server answers", function()
  local calls = {}
  local n = Net.new(function(method, url, headers, body, done) calls[#calls + 1] = { done = done } end, "")
  local base = Net.pending_writes()
  eq(Net.pending_writes(), base)
  n:set_member("m1")
  n:request({ method = "PUT", path = "api/me/slots/outfit", body = "{}", done = function() end })
  eq(Net.pending_writes(), base + 1)
  eq(Net.pending_writes(n), base)
  n:request({ path = "api/me", done = function() end }) -- a read is not a saved thing
  eq(Net.pending_writes(), base + 1)
  calls[1].done(200, "", {})
  calls[2].done(200, "{}", {})
  eq(Net.pending_writes(), base)
  -- A failed safe write waits in the retry queue, still pending, and settles when it lands.
  n:request({ method = "POST", path = "api/wallet/claim", body = "{}", key = "k1", done = function() end })
  calls[3].done(503, "", {})
  eq(Net.pending_writes(), base + 1)
  n:update(60)
  eq(#calls, 4); eq(Net.pending_writes(), base + 1)
  calls[4].done(200, "", {})
  eq(Net.pending_writes(), base)
  -- Answers from before a sign-out never count against the next account.
  n:request({ method = "PUT", path = "api/me/slots/outfit", body = "{}", done = function() end })
  n:set_member("m2")
  eq(Net.pending_writes(), base)
  calls[5].done(200, "", {})
  eq(Net.pending_writes(), base)
  -- A guest's writes never count.
  n:set_member(nil)
  n:request({ method = "PUT", path = "api/me/slots/letters", body = "{}", done = function() end })
  eq(Net.pending_writes(), base)
  calls[6].done(200, "", {})
end)


test("net: keep answers survive a member change and pending keep retries still run", function()
  local calls, got = {}, {}
  local n = Net.new(function(method, url, headers, body, done) calls[#calls + 1] = { done = done } end, "")
  n:set_member("m1")
  -- A cast started for the view on screen must not be dropped when /api/me resolves and bumps the gen.
  n:request({ method = "POST", path = "api/pond/cast", body = "{}", keep = true, done = function(r) got.cast = r end })
  n:request({ method = "POST", path = "api/pond/reel", body = "{}", done = function(r) got.reel = r end })
  n:set_member("m2")
  calls[1].done(200, "{}", {})
  calls[2].done(200, "{}", {})
  ok(got.cast ~= nil, "the kept cast answer reaches the view")
  eq(got.cast.status, 200)
  eq(got.reel, nil, "a non-keep fishing answer from the old member is still dropped")
  -- A landed reel report is a safe write: if it fails it waits for a retry, and a sign-in must not throw
  -- the waiting report away.
  n:request({ method = "POST", path = "api/pond/reel", body = "{}", keep = true, done = function(r) got.retry = r end })
  calls[3].done(503, "", {})
  n:set_member("m3")
  eq(#calls, 3)
  n:update(60)
  eq(#calls, 4)
  calls[4].done(200, "{}", {})
  eq(got.retry.status, 200)
end)


test("net: route rules see a path with or without the /api slash", function()
  eq(Net.rule("POST", "api/pond/reel"), "safe")
  eq(Net.rule("POST", "/api/pond/reel"), "safe")
  eq(Net.rule("POST", "api/pond/cast"), "never")
  eq(Net.rule("GET", "api/pond/cast"), "safe")
end)

test("net: changes an owner still holds count as unsaved", function()
  local n = Net.new(function() end, "")
  local base = Net.pending_writes()
  n.unsaved = 1
  eq(Net.pending_writes(), base + 1)
end)

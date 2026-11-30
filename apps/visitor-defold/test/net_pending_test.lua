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

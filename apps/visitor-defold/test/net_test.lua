local Net = require "lua.net"

-- A transport that records requests and lets the test answer them.
local function fake()
  local calls = {}
  return calls, function(method, url, headers, body, done) calls[#calls + 1] = { method = method, url = url, headers = headers, body = body, done = done } end
end

test("net: rules come from the inventory, with path parameters", function()
  eq(Net.rule("GET", "/api/hall?after=6"), "safe")
  eq(Net.rule("POST", "/api/wallet/claim"), "safe")
  eq(Net.rule("POST", "/api/pond/cast"), "never")
  eq(Net.rule("POST", "/api/pond/photos"), "never")
  eq(Net.rule("DELETE", "/api/pond/photos/0b8c-uuid"), "safe")
  eq(Net.rule("POST", "/api/rooms/r-abc/open"), "safe")
  eq(Net.rule("PUT", "/api/rooms/r-abc/draft"), "never")
  -- A hyphen in a rule with a parameter is a literal hyphen, not a Lua quantifier.
  Net.RULES["POST /api/pond-test/[id]/re-try"] = "safe"
  eq(Net.rule("POST", "/api/pond-test/7/re-try"), "safe")
  eq(Net.rule("POST", "/api/pond-test/7/retry"), "never")
  Net.RULES["POST /api/pond-test/[id]/re-try"] = nil
end)

test("net: the member header goes with every request while signed in", function()
  local calls, t = fake()
  local n = Net.new(t, "https://x/")
  n:request({ path = "api/me", done = function() end })
  eq(calls[1].headers["X-TM-Member"], nil)
  n:set_member("m1")
  n:request({ method = "POST", path = "api/wallet/buy", body = "{}", done = function() end })
  eq(calls[2].headers["X-TM-Member"], "m1"); eq(calls[2].headers["content-type"], "application/json")
  eq(calls[2].url, "https://x/api/wallet/buy")
end)

test("net: a safe request retries a network failure and a 503 with backoff, honouring retry-after", function()
  local calls, t = fake()
  local n = Net.new(t, "")
  local result
  n:request({ method = "POST", path = "/api/wallet/claim", body = "{}", done = function(r) result = r end })
  calls[1].done(0, "")
  eq(#calls, 1); n:update(0.4); eq(#calls, 1); n:update(0.2); eq(#calls, 2)
  calls[2].done(429, "", { ["retry-after"] = "10" })
  n:update(6); eq(#calls, 2); n:update(4.1); eq(#calls, 3)
  calls[3].done(200, '{"granted":5}')
  eq(result.outcome, "ok"); eq(result.attempts, 3)
end)

test("net: an unprotected write is never retried; a lost answer is an unknown outcome", function()
  local calls, t = fake()
  local n = Net.new(t, "")
  local result
  n:request({ method = "POST", path = "/api/pond/scoop", done = function(r) result = r end })
  calls[1].done(0, "")
  n:update(10)
  eq(#calls, 1); eq(result.outcome, "unknown")
  n:request({ method = "POST", path = "/api/pond/scoop", done = function(r) result = r end })
  calls[2].done(409, '{"error":"no_net"}')
  eq(result.outcome, "failed"); eq(result.status, 409)
end)

test("net: answers and retries from before a sign-out or account switch are dropped", function()
  local calls, t = fake()
  local n = Net.new(t, "")
  n:set_member("a")
  local seen = 0
  n:request({ path = "/api/wallet", done = function() seen = seen + 1 end })
  n:request({ method = "POST", path = "/api/wallet/buy", body = "{}", done = function() seen = seen + 1 end })
  calls[2].done(503, "")          -- queued for a retry
  n:set_member("b")               -- switch while both are in flight
  calls[1].done(200, '{"balance":5}')
  n:update(60)
  eq(seen, 0); eq(n.dropped, 1); eq(#calls, 2)
end)

test("net: retry = false answers a 500 at once, like the web's own fetch (R2-19)", function()
  local calls, t = fake()
  local n = Net.new(t, "")
  local result
  n:request({ path = "/api/rooms/r-lab", retry = false, done = function(r) result = r end })
  calls[1].done(500, "")
  n:update(60)
  eq(#calls, 1); eq(result.outcome, "failed"); eq(result.status, 500); eq(result.attempts, 1)
end)

test("net: a safe request gives up after four attempts with the last status", function()
  local calls, t = fake()
  local n = Net.new(t, "")
  local result
  n:request({ path = "/api/hall", done = function(r) result = r end })
  for i = 1, 4 do calls[i].done(500, ""); n:update(60) end
  eq(#calls, 4); eq(result.outcome, "failed"); eq(result.attempts, 4)
end)

test("net: a photo upload with an Idempotency-Key is retried, sending the same key each time", function()
  local calls, t = fake()
  local n = Net.new(t, "")
  local result
  n:request({ method = "POST", path = "/api/pond/photos", body = "jpeg", content_type = "image/jpeg", key = "k-0123456789abcdef", done = function(r) result = r end })
  calls[1].done(0, "")
  n:update(1)
  eq(#calls, 2)
  eq(calls[1].headers["Idempotency-Key"], "k-0123456789abcdef"); eq(calls[2].headers["Idempotency-Key"], "k-0123456789abcdef")
  eq(calls[2].headers["content-type"], "image/jpeg")
  calls[2].done(200, '{"photo":{}}')
  eq(result.outcome, "ok")
end)

test("net: a failed hall page retries in 0.5 s doubling up to 10 s, and a landing page resets it", function()
  near(Net.page_retry_delay(1), 1, 1e-9)
  near(Net.page_retry_delay(2), 2, 1e-9)
  near(Net.page_retry_delay(3), 4, 1e-9)
  near(Net.page_retry_delay(4), 8, 1e-9)
  near(Net.page_retry_delay(5), 10, 1e-9)
  near(Net.page_retry_delay(9), 10, 1e-9)
  near(Net.page_retry_delay(0), 0.5, 1e-9)
end)

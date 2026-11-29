local Signin = require "lua.signin"
local Net = require "lua.net"

test("signin: base64url matches RFC 4648 vectors, unpadded", function()
  eq(Signin.base64url(""), ""); eq(Signin.base64url("f"), "Zg"); eq(Signin.base64url("fo"), "Zm8")
  eq(Signin.base64url("foo"), "Zm9v"); eq(Signin.base64url("foobar"), "Zm9vYmFy")
  eq(Signin.base64url(string.char(251, 255, 191)), "-_-_")
end)

-- Deterministic stand-ins: the engine passes crypt.hash_sha256 and a secure random source.
local function counting(n) local t = {} for i = 1, n do t[i] = string.char((i * 37) % 256) end return table.concat(t) end
local fake_sha = function(s) return ("x"):rep(32) .. s:sub(1, 0) end

test("signin: an attempt carries a 43-character verifier, its challenge, a state and the sign-in address", function()
  local a = Signin.start("https://museum.example/", fake_sha, counting)
  eq(#a.verifier, 43); eq(#a.challenge, 43); eq(#a.state, 32)
  ok(a.verifier:match("^[A-Za-z0-9_-]+$"))
  eq(a.url, "https://museum.example/native/sign-in?challenge=" .. a.challenge .. "&state=" .. a.state)
end)

test("signin: only our own link with our state gives the code", function()
  local a = Signin.start("https://m/", fake_sha, counting)
  eq(Signin.returned(a, "com.inspiratiq.tinymuseums://auth?code=abc_123&state=" .. a.state), "abc_123")
  eq(select(2, Signin.returned(a, "com.inspiratiq.tinymuseums://auth?code=abc&state=other")), "state")
  eq(select(2, Signin.returned(a, "evil://auth?code=abc&state=" .. a.state)), "not ours")
  eq(select(2, Signin.returned(a, "com.inspiratiq.tinymuseums://authx?code=abc&state=" .. a.state)), "not ours")
  eq(select(2, Signin.returned(a, "com.inspiratiq.tinymuseums://auth?state=" .. a.state)), "no code")
  eq(select(2, Signin.returned(nil, "com.inspiratiq.tinymuseums://auth?code=abc&state=x")), "state")
  eq(select(2, Signin.returned(a, "tinymuseums://auth?code=abc&state=" .. a.state)), "not ours")
  eq(Signin.exchange_body(a, "abc"), '{"code":"abc","verifier":"' .. a.verifier .. '"}')
end)

test("net: a native session sends its bearer with the member header; signing out drops it", function()
  local calls = {}
  local n = Net.new(function(method, url, headers) calls[#calls + 1] = headers end, "")
  n:set_member("m1", "tok-0123456789abcdef")
  n:request({ path = "/api/wallet", done = function() end })
  eq(calls[1]["Authorization"], "Bearer tok-0123456789abcdef"); eq(calls[1]["X-TM-Member"], "m1")
  n:set_member(nil, nil)
  n:request({ path = "/api/me", done = function() end })
  eq(calls[2]["Authorization"], nil)
end)

test("signin: the desktop app returns through a loopback port; only GET /auth lines count", function()
  local ret = Signin.loopback(53682)
  local a = Signin.start("https://m/", fake_sha, counting, ret)
  eq(a.url, "https://m/native/sign-in?challenge=" .. a.challenge .. "&state=" .. a.state .. "&return=http%3A%2F%2F127.0.0.1%3A53682%2Fauth")
  local link = Signin.loopback_link(53682, "GET /auth?code=c1&state=" .. a.state .. " HTTP/1.1\r")
  eq(link, "http://127.0.0.1:53682/auth?code=c1&state=" .. a.state)
  eq(Signin.returned(a, link), "c1")
  eq(select(2, Signin.returned(a, Signin.RETURN .. "?code=c1&state=" .. a.state)), "not ours")
  eq(Signin.loopback_link(53682, "GET /favicon.ico HTTP/1.1"), nil)
  eq(Signin.loopback_link(53682, "POST /auth?code=c1 HTTP/1.1"), nil)
  eq(Signin.loopback_link(53682, nil), nil)
end)

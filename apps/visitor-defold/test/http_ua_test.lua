-- lua/http_ua.lua: the User-Agent stand-in is native-only (on the web it forces a CORS preflight the CDN refuses).
local function load(is_html5)
  local seen = {}
  _G.http = { request = function(url, method, cb, headers, body, options) seen.headers, seen.options = headers, options end }
  _G.html5 = is_html5 and {} or nil
  package.loaded["lua.http_ua"] = nil
  require "lua.http_ua"
  return seen
end

test("http_ua: native requests get a User-Agent and skip the engine cache", function()
  local seen = load(false)
  http.request("https://cdn.example/a.jpg", "GET", function() end)
  eq(seen.headers["User-Agent"], "TinyMuseums")
  eq(seen.options.ignore_cache, true)
end)

test("http_ua: web requests carry no custom header, so a CDN GET needs no preflight", function()
  local seen = load(true)
  http.request("https://cdn.example/a.jpg", "GET", function() end)
  eq(next(seen.headers), nil)
  eq(seen.options, nil)
  local own = { ["content-type"] = "application/json" }
  http.request("/api/x", "POST", function() end, own)
  eq(seen.headers["content-type"], "application/json")
  eq(seen.headers["User-Agent"], nil)
end)

_G.http, _G.html5 = nil, nil
package.loaded["lua.http_ua"] = nil

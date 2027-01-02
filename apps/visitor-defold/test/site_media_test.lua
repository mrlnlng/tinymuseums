local Site = require "main.site"

local BASE = "http://127.0.0.1:8098/"

test("media url: another host's /api/media/ URL moves to the site base", function()
  eq(Site.media_url("http://192.168.1.66:3000/api/media/pieces/p1/frame/v7@640.png", BASE),
    "http://127.0.0.1:8098/api/media/pieces/p1/frame/v7@640.png")
end)

test("media url: keeps the site base's own path, query and fragment", function()
  eq(Site.media_url("https://cdn.example/api/media/artists/a/derivatives/d/w1080.jpg?x=1#top", "http://127.0.0.1:8098/app"),
    "http://127.0.0.1:8098/app/api/media/artists/a/derivatives/d/w1080.jpg?x=1#top")
end)

test("media url: a URL already on the site's host is unchanged", function()
  eq(Site.media_url("http://127.0.0.1:8098/api/media/pieces/p1/frame/v7@640.png", BASE),
    "http://127.0.0.1:8098/api/media/pieces/p1/frame/v7@640.png")
  eq(Site.media_url("http://LOCALHOST:3000/api/media/pieces/p1/frame/v7@640.png", "http://localhost:3000/"),
    "http://LOCALHOST:3000/api/media/pieces/p1/frame/v7@640.png")
end)

test("media url: relative URLs are unchanged", function()
  eq(Site.media_url("/api/media/pieces/p1/frame/v7@640.png", BASE), "/api/media/pieces/p1/frame/v7@640.png")
  eq(Site.media_url("pieces/p1@640.png", BASE), "pieces/p1@640.png")
end)

test("media url: a non-media URL, any host, is unchanged", function()
  eq(Site.media_url("https://cdn.example/pieces/p1@640.png", BASE), "https://cdn.example/pieces/p1@640.png")
  eq(Site.media_url("http://192.168.1.66:3000/assets/logo.png", BASE), "http://192.168.1.66:3000/assets/logo.png")
  eq(Site.media_url("http://192.168.1.66:3000/api/media", BASE), "http://192.168.1.66:3000/api/media")
end)

test("media url: no site base leaves the URL alone", function()
  eq(Site.media_url("http://192.168.1.66:3000/api/media/pieces/p1/frame/v7@640.png", nil),
    "http://192.168.1.66:3000/api/media/pieces/p1/frame/v7@640.png")
end)

test("site: http sends through the http.request of the moment and hands on the answer", function()
  local kept, transport, got = http, Site.http, nil
  http = { request = function() error("the request replaced since") end }
  http = { request = function(url, method, callback, headers, body)
    eq(url .. " " .. method .. " " .. headers.a .. " " .. body, "/api/x POST b text")
    callback(nil, nil, { status = 201, response = "{}", headers = { etag = "1" } })
  end }
  local good, err = pcall(transport, "POST", "/api/x", { a = "b" }, "text", function(status, body, headers) got = status .. body .. headers.etag end)
  http = kept
  ok(good, err)
  eq(got, "201{}1")
end)

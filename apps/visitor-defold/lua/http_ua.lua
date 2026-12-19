-- The painting CDN answers 403 to a request with no User-Agent, and the iOS engine sends none. Give every
-- native request one (a caller's own header wins), and bypass the engine's HTTP cache. Idempotent: a second
-- require does nothing.
-- Never on the web: the browser sends its own User-Agent, Chromium refuses to set it, and WebKit (iPhone Safari)
-- does set it, which turns every cross-origin painting GET into a CORS preflight. CloudFront answers the
-- preflight 403, the game reads status 0, and the wall and viewer stay blank (same-origin scenery still shows).
local request = http and http.request
if request and not http.tm_ua then
  http.tm_ua = true
  http.request = function(url, method, callback, headers, post_data, options)
    headers = headers or {}
    if not html5 and headers["User-Agent"] == nil and headers["user-agent"] == nil then
      local h = {}
      for k, v in pairs(headers) do h[k] = v end
      h["User-Agent"] = "TinyMuseums"
      headers = h
    end
    -- The engine's own HTTP cache revalidates and the server answers 304 with no body, which every caller
    -- reads as a failure (every painting and NPC sheet on iOS). Native only: the browser caches properly.
    if not html5 and (options == nil or options.ignore_cache == nil) then
      local o = {}
      for k, v in pairs(options or {}) do o[k] = v end
      o.ignore_cache = true
      options = o
    end
    return request(url, method, callback, headers, post_data, options)
  end
end

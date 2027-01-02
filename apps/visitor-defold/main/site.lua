-- Where the site and its API are: the page's own directory on the web; elsewhere the tiny.api_base or
-- tiny.art_base setting, https only, or http on this machine's loopback for a development server.
local M = {}

local web_base = nil -- read once: document.baseURI moves as the route pushStates, and the bundle's
-- directory (where the API and archive live) does not.

function M.base(key)
  if html5 then
    -- web/engine_template.html's TM BUNDLE BASE fixes the bundle's directory while the page loads,
    -- before any route write, and also for a reload or deep link below /museum without a <base>
    -- (R6-4). document.baseURI is only the fallback for a page built from another template.
    if web_base == nil then
      web_base = html5.run("window.__tmBundleBase||document.baseURI.replace(/[?#].*$/,'').replace(/[^/]*$/,'')")
    end
    return web_base
  end
  local b = sys.get_config_string(key, "")
  if b:match("^https://") or b:match("^http://127%.0%.0%.1[:/]") or b:match("^http://localhost[:/]") then return b end
  return nil
end

-- The API names its images by absolute URL on its own host (e.g.
-- http://192.168.1.66:3000/api/media/pieces/<id>/frame/v7@640.png). A page served from another address
-- would fetch those cross-origin and the browser refuses them (the media route sends no CORS header).
-- Move an absolute /api/media/ URL onto `base`, the game's own site base, where its api/ proxy serves the
-- same path. A URL already on that host, a relative one, and any other host (a CDN) stay unchanged.
function M.media_url(url, base)
  if type(url) ~= "string" or not base then return url end
  local scheme, host, path = url:match("^([%a][%w+.-]*)://([^/?#]+)(/[^?#]*)")
  if not path or path:match("^/api/media/") == nil then return url end
  local bscheme, bhost = base:match("^([%a][%w+.-]*)://([^/?#]+)")
  if bscheme and bscheme:lower() == scheme:lower() and bhost:lower() == host:lower() then return url end
  local tail = url:sub(#scheme + 3 + #host + #path + 1) -- its query and fragment, as they were
  return base:gsub("/+$", "") .. path .. tail
end

-- lua/net.lua's transport. http.request is looked up on each call: lua/http_ua.lua replaces it.
function M.http(method, url, headers, body, done)
  http.request(url, method, function(_, _, r) done(r.status, r.response, r.headers) end, headers, body)
end

return M

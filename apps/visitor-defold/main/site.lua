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

return M

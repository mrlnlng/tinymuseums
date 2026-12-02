-- Where the site and its API are: the page's own directory on the web; elsewhere the tiny.api_base or
-- tiny.art_base setting, https only, or http on this machine's loopback for a development server.
local M = {}

local web_base = nil -- computed once at boot: document.baseURI moves as the route pushStates, and the
-- bundle's directory (where the API and archive live) does not.

function M.base(key)
  if html5 then
    -- The first call happens at boot (main/gui/home.gui_script init), before any route write moves
    -- the URL, so document.baseURI still names the directory the page was opened in.
    if web_base == nil then web_base = html5.run("document.baseURI.replace(/[^/]*$/, '')") end
    return web_base
  end
  local b = sys.get_config_string(key, "")
  if b:match("^https://") or b:match("^http://127%.0%.0%.1[:/]") or b:match("^http://localhost[:/]") then return b end
  return nil
end

return M

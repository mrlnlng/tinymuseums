-- Where the site and its API are: the page's own directory on the web; elsewhere the tiny.api_base or
-- tiny.art_base setting, https only, or http on this machine's loopback for a development server.
local M = {}

function M.base(key)
  if html5 then return html5.run("document.baseURI.replace(/[^/]*$/, '')") end
  local b = sys.get_config_string(key, "")
  if b:match("^https://") or b:match("^http://127%.0%.0%.1[:/]") or b:match("^http://localhost[:/]") then return b end
  return nil
end

return M

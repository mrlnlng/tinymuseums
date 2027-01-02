-- The TM_ lines the browser labs read: the page's console on the web, stdout elsewhere.
local Session = require "main.session"

local M = {}

function M.log(line)
  if html5 then html5.run("console.log(" .. string.format("%q", line) .. ")") else print(line) end
end

-- Test builds only.
function M.lab(line)
  if Session.hooks then M.log(line) end
end

return M

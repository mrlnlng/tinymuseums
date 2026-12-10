-- Which way a phone has to be held. One owner: the page (web/engine_template.html, tm-orient), which
-- draws the turn cards and blocks input. The game only says when the screen it shows needs landscape
-- (today: the fishing view) and reads the card's Back. No Defold calls; html5 only, since the installed
-- app is locked to landscape.
local M = {}

function M.need_landscape(on)
  if not html5 then return end
  pcall(html5.run, "window.__tmOrient&&window.__tmOrient.need(" .. (on and "true" or "false") .. ")")
end

-- True once after the player pressed Back on the blocking card.
function M.take_back()
  if not html5 then return false end
  local ok, v = pcall(html5.run, "window.__tmOrient&&window.__tmOrient.takeBack()?'1':''")
  return ok and v == "1"
end

return M

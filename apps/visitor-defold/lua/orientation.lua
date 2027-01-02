-- Which way a phone has to be held. One owner: the page (web/engine_template.html, tm-orient), which
-- draws the turn cards and blocks input. The game only says when its screen plays either way up and asks
-- whether the card is up. No Defold calls; html5 only, since the installed app is locked to landscape.
local M = {}

-- A game that plays either way up (Icing on Top, the Odyssey Dash, fishing) is on: the page does not ask for the phone to be turned upright.
function M.either(on)
  if not html5 then return end
  pcall(html5.run, "window.__tmOrient&&window.__tmOrient.either(" .. (on and "true" or "false") .. ")")
end

-- True while the blocking card is up (a phone held upright on a landscape-only screen).
function M.blocked()
  if not html5 then return false end
  local ok, v = pcall(html5.run, "window.__tmOrient&&window.__tmOrient.blocked()?'1':''")
  return ok and v == "1"
end

return M

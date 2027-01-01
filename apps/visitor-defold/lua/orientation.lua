-- Which way a phone has to be held. One owner: the page (web/engine_template.html, tm-orient), which
-- draws the turn cards and blocks input. The game only says when the screen it shows needs landscape
-- (none today: fishing and the Odyssey Dash play upright too) and reads the card's Back. No Defold calls; html5 only, since the installed
-- app is locked to landscape.
local M = {}

-- verb finishes the card's line, "Turn your phone sideways to <verb>" (default: fish).
function M.need_landscape(on, verb)
  if not html5 then return end
  local arg = (on and verb) and (", " .. string.format("%q", verb)) or ""
  pcall(html5.run, "window.__tmOrient&&window.__tmOrient.need(" .. (on and "true" or "false") .. arg .. ")")
end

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

-- True once after the player pressed Back on the blocking card.
function M.take_back()
  if not html5 then return false end
  local ok, v = pcall(html5.run, "window.__tmOrient&&window.__tmOrient.takeBack()?'1':''")
  return ok and v == "1"
end

return M

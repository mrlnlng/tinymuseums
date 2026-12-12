-- First visit only: the swipe hint shows once per session, as SwipeHint.tsx's sessionStorage claim.
-- A module lives as long as the game session does, across room changes. The browser's sessionStorage
-- outlives a reload too (H2-34): the web keeps the claim there, so a reloaded Defold page must not
-- treat itself as a first visit and show the hint again. Native has no page; the module is its session.
local M = {}

M.claimed = false
M.KEY = "tiny-museum:swipe-hint"
M.WELCOME_KEY = "tiny-museum:peanut-welcome"
M.welcome_claimed = false

local function browser(js)
  if not html5 then return nil end
  local ok, value = pcall(html5.run, js)
  return ok and value or nil
end

-- Stored independently of the module flag so a test can stand in for the browser's session.
function M.seen(key)
  key = key or M.KEY
  return browser(("(function(){try{return sessionStorage.getItem(%q)||''}catch(e){return ''}})()"):format(key)) == "1"
end

function M.remember(key)
  key = key or M.KEY
  browser(("(function(){try{sessionStorage.setItem(%q,'1')}catch(e){}})()"):format(key))
end

function M.claim_swipe_hint()
  if M.claimed or M.seen() then M.claimed = true; return false end
  M.claimed = true
  M.remember()
  return true
end

-- Peanut's three-line welcome shows on the first hall entry of a browser session (a reload keeps the
-- claim). The demo saves nothing else. A signed-in member is asked through M.decide_welcome instead.
function M.claim_welcome()
  if M.welcome_claimed or M.seen(M.WELCOME_KEY) then M.welcome_claimed = true; return false end
  M.welcome_claimed = true
  M.remember(M.WELCOME_KEY)
  return true
end

-- Seconds the hall waits for the account's letters before it decides without them (no API, or a reply
-- that never comes): a new player then still gets the welcome.
M.WELCOME_WAIT = 5

-- Whether a member's saved letters show they have had Peanut's welcome: the welcome event is counted
-- in the account's letters slot (main/gui/guidetalk.gui_script reports it, lua/quests.lua saves it),
-- and any delivered letter follows it. A guest's demo progress is not the account's, so it never counts.
function M.account_welcomed(letters)
  if type(letters) ~= "table" or letters.account ~= true then return false end
  local counters = type(letters.counters) == "table" and letters.counters or {}
  local delivered = type(letters.delivered) == "table" and letters.delivered or {}
  return (tonumber(counters.welcome) or 0) > 0 or #delivered > 0
end

-- The hall's question when its opening walk ends: "show" the welcome, "skip" it, or "wait" for the
-- account. Returning players skip it on every later visit, on any device: the account remembers it,
-- not the browser tab (a new tab or a fresh sign-in used to start a new session and show it again).
-- member: true signed in, false a guest, nil not known yet. letters: Session.letters (nil while loading).
-- waited: seconds since the walk ended. A guest keeps the once-per-session claim.
function M.decide_welcome(member, letters, waited)
  if M.welcome_claimed or M.seen(M.WELCOME_KEY) then M.welcome_claimed = true; return "skip" end
  local loaded = type(letters) == "table" and letters.account == true
  if (member == nil or (member and not loaded)) and (waited or 0) < M.WELCOME_WAIT then return "wait" end
  M.welcome_claimed = true
  M.remember(M.WELCOME_KEY)
  if member and M.account_welcomed(letters) then return "skip" end
  return "show"
end

function M.reset()
  M.claimed = false
  M.welcome_claimed = false
  browser(("(function(){try{sessionStorage.removeItem(%q);sessionStorage.removeItem(%q)}catch(e){}})()"):format(M.KEY, M.WELCOME_KEY))
end

-- SwipeHint.tsx's motion: in over 0.35 s (opacity 0 -> 1, 8 px down -> 0), shown 4.5 s, out over 0.35 s
-- (to 6 px up); the hand sways -45% -> 45% -> -45% of its width every 1.6 s, ease-in-out.
M.HINT_SECONDS, M.HINT_FADE = 4.5, 0.35
local function ease_in_out(t) return t * t * (3 - 2 * t) end
function M.hint_pose(shown_for, leaving_for)
  local alpha, dy
  if leaving_for then
    local k = math.min(1, leaving_for / M.HINT_FADE)
    alpha, dy = 1 - k, -6 * k
  else
    local k = math.min(1, shown_for / M.HINT_FADE)
    alpha, dy = k, 8 * (1 - k)
  end
  local phase = (shown_for % 1.6) / 0.8
  local sway = phase <= 1 and ease_in_out(phase) or ease_in_out(2 - phase)
  return { alpha = alpha, dy = dy, hand = -0.45 + 0.9 * sway }
end

return M

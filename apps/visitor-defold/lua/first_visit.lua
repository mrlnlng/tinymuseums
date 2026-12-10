-- First visit only: the swipe hint shows once per session, as SwipeHint.tsx's sessionStorage claim.
-- A module lives as long as the game session does, across room changes. The browser's sessionStorage
-- outlives a reload too (H2-34): the web keeps the claim there, so a reloaded Defold page must not
-- treat itself as a first visit and show the hint again. Native has no page; the module is its session.
local ScreenScale = require "lua.screen_scale"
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
-- claim). The demo saves nothing else.
function M.claim_welcome()
  if M.welcome_claimed or M.seen(M.WELCOME_KEY) then M.welcome_claimed = true; return false end
  M.welcome_claimed = true
  M.remember(M.WELCOME_KEY)
  return true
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

-- The turn card: a phone held upright (screen_scale's phone_portrait) is asked to turn sideways.
-- suppress lets a full-screen sheet laid out for portrait (the help desk) stand in front of the turn
-- card; it is off unless that sheet is open.
M.suppress = false
function M.upright(w, h, coarse)
  if M.suppress then return false end
  return ScreenScale.decide(w, h, coarse).mode == "phone_portrait"
end

-- Over 2.4 s: upright (0deg) until 25%, ease-in-out to -90deg (sideways) by 55%, held to 85%,
-- back upright at 100%. Degrees.
function M.turn_angle(seconds)
  local p = (seconds % 2.4) / 2.4
  local function ease(a, b, k) k = k * k * (3 - 2 * k); return a + (b - a) * k end
  if p < 0.25 then return 0 elseif p < 0.55 then return ease(0, -90, (p - 0.25) / 0.3)
  elseif p < 0.85 then return -90 end
  return ease(-90, 0, (p - 0.85) / 0.15)
end

return M

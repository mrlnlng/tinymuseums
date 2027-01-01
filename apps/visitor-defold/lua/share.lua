-- Sharing from the games: the links that open one straight away (lua/route.lua ?play=), the words that go with a
-- score, and the browser's share sheet or clipboard.
local M = {}

local BRAND = "Inspiratiq’s Tiny Museum"
M.PATHS = { odyssey = "/museum?play=odyssey", fishing = "/museum/pond?play=fishing" }

-- The system share sheet, else the clipboard. Async, so it leaves "shared" | "cancelled" | "copied" | "failed" in
-- window.__tmShare for M.outcome. Both need a finished tap, and the game can act on the finger going down: then
-- it waits for the finger to lift.
function M.js(text)
  local quoted = ("%q"):format(text):gsub("\\\n", "\\n")
  return ("window.__tmShare='';(async function(t){try{var a=navigator.userActivation;if(a&&!a.isActive)await new Promise(function(r){"
    .. "window.addEventListener('touchend',r,{once:true,capture:true});setTimeout(r,3000)});"
    .. "if(typeof navigator.share==='function'&&(!navigator.canShare||"
    .. "navigator.canShare({text:t})!==false)){try{await navigator.share({text:t});window.__tmShare='shared';return}"
    .. "catch(e){if(e&&e.name==='AbortError'){window.__tmShare='cancelled';return}}}"
    .. "await navigator.clipboard.writeText(t);window.__tmShare='copied'}catch(e){window.__tmShare='failed'}})(%s)"):format(quoted)
end

-- The installed app has no share sheet or clipboard to hand, so its cards show no Share button.
function M.available() return html5 ~= nil end

function M.link(path) return html5.run("location.origin") .. path end

function M.send(text) html5.run(M.js(text)) end

-- How the last M.send ended, once; nil while it is still open.
function M.outcome()
  local outcome = html5.run("var s=window.__tmShare||'';window.__tmShare='';s")
  return outcome ~= "" and outcome or nil
end

function M.odyssey_text(points, link)
  return ("I scored %s points in The Odyssey Dash at %s! Can you beat me?\n%s"):format(points, BRAND, link)
end

function M.catch_text(name, size_cm, link)
  return ("My catch at the %s pond: %s, %.1f cm! Can you land a bigger one?\n%s"):format(BRAND, name, size_cm, link)
end

return M

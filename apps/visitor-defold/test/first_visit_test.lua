-- lua/first_visit.lua: the swipe hint is claimed once per session, as SwipeHint.tsx does.
local FirstVisit = require "lua.first_visit"

test("first visit: the swipe hint appears once per session", function()
  FirstVisit.reset()
  eq(FirstVisit.claim_swipe_hint(), true)
  eq(FirstVisit.claim_swipe_hint(), false)
  eq(FirstVisit.claim_swipe_hint(), false)
  FirstVisit.reset()
  eq(FirstVisit.claim_swipe_hint(), true)
end)

-- H2-34: the web's claim is sessionStorage, which outlives a reload; the module flag alone does not.
test("first visit: the browser's sessionStorage keeps the claim across a reload", function()
  local store = {}
  _G.html5 = { run = function(js)
    if js:find("setItem", 1, true) then store[FirstVisit.KEY] = "1"; return "undefined" end
    if js:find("removeItem", 1, true) then store[FirstVisit.KEY] = nil; return "undefined" end
    if js:find("getItem", 1, true) then return store[FirstVisit.KEY] or "" end
    return ""
  end }
  FirstVisit.reset()
  eq(FirstVisit.claim_swipe_hint(), true)
  eq(store[FirstVisit.KEY], "1")
  -- A reload: the Lua module starts again, the page's sessionStorage does not.
  FirstVisit.claimed = false
  eq(FirstVisit.claim_swipe_hint(), false)
  FirstVisit.reset()
  eq(FirstVisit.claim_swipe_hint(), true)
  _G.html5 = nil
end)

test("first visit: the swipe hint fades in, sways its hand and fades out", function()
  local p = FirstVisit.hint_pose(0)
  eq(p.alpha, 0); eq(p.dy, 8); eq(p.hand, -0.45)
  p = FirstVisit.hint_pose(0.35)
  eq(p.alpha, 1); eq(p.dy, 0)
  ok(math.abs(FirstVisit.hint_pose(0.8).hand - 0.45) < 1e-9)
  ok(math.abs(FirstVisit.hint_pose(1.6).hand + 0.45) < 1e-9)
  p = FirstVisit.hint_pose(2, 0.35)
  eq(p.alpha, 0); eq(p.dy, -6)
end)

-- Peanut's welcome is the account's: a returning member skips it on a new tab, a new device or a fresh
-- sign-in, a new player still gets it once, and a guest keeps the once-per-session claim.
local function member_letters(counters, delivered)
  return { account = true, counters = counters or {}, delivered = delivered or {} }
end

test("first visit: a member who had the welcome skips it", function()
  FirstVisit.reset()
  eq(FirstVisit.decide_welcome(true, member_letters({ welcome = 1 }), 0), "skip")
  -- The skip is claimed for the session, like a shown welcome.
  eq(FirstVisit.decide_welcome(false, nil, 0), "skip")
  -- Letters already delivered (an older account) mean the welcome was had too.
  FirstVisit.reset()
  eq(FirstVisit.decide_welcome(true, member_letters({}, { 0, 1 }), 0), "skip")
end)

test("first visit: a new member gets the welcome once", function()
  FirstVisit.reset()
  eq(FirstVisit.decide_welcome(true, member_letters(), 0), "show")
  eq(FirstVisit.decide_welcome(true, member_letters(), 0), "skip")
end)

test("first visit: a guest gets the welcome once per session", function()
  FirstVisit.reset()
  eq(FirstVisit.decide_welcome(false, nil, 0), "show")
  eq(FirstVisit.decide_welcome(false, nil, 0), "skip")
  -- A guest's demo progress is not an account's, even with the welcome in it.
  FirstVisit.reset()
  eq(FirstVisit.decide_welcome(false, { account = false, counters = { welcome = 1 }, delivered = { 0 } }, 0), "show")
end)

test("first visit: the hall waits for the account, then decides without it", function()
  FirstVisit.reset()
  eq(FirstVisit.decide_welcome(nil, nil, 0), "wait")
  -- Signed in, but the letters are still loading (or still the guest's).
  eq(FirstVisit.decide_welcome(true, nil, 1), "wait")
  eq(FirstVisit.decide_welcome(true, { account = false, counters = {}, delivered = {} }, 1), "wait")
  eq(FirstVisit.claimed, false)
  eq(FirstVisit.decide_welcome(true, member_letters({ welcome = 2 }), 2), "skip")
  -- Nothing ever answers: a new player is not left without the welcome.
  FirstVisit.reset()
  eq(FirstVisit.decide_welcome(nil, nil, FirstVisit.WELCOME_WAIT), "show")
end)

test("first visit: the welcome claim outlives a reload in the browser's session", function()
  local store = {}
  _G.html5 = { run = function(js)
    local key = js:match('"(tiny%-museum:[%w%-]+)"')
    if js:find("removeItem", 1, true) then store = {}; return "undefined" end
    if js:find("setItem", 1, true) then store[key] = "1"; return "undefined" end
    if js:find("getItem", 1, true) then return store[key] or "" end
    return ""
  end }
  FirstVisit.reset()
  eq(FirstVisit.decide_welcome(true, member_letters(), 0), "show")
  FirstVisit.welcome_claimed = false -- a reload
  eq(FirstVisit.decide_welcome(true, member_letters(), 0), "skip")
  FirstVisit.reset()
  _G.html5 = nil
end)

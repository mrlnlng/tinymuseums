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

test("first visit: the upright prompt shows on a sideways phone and turns the phone", function()
  eq(FirstVisit.sideways(844, 390, true), true)
  eq(FirstVisit.sideways(844, 390, false), false)
  eq(FirstVisit.sideways(390, 844, true), false)
  eq(FirstVisit.sideways(1280, 720, true), false)
  eq(FirstVisit.turn_angle(0), -90)
  eq(FirstVisit.turn_angle(0.6), -90)
  ok(math.abs(FirstVisit.turn_angle(0.96) + 45) < 1e-9)
  eq(FirstVisit.turn_angle(1.5), 0)
  eq(FirstVisit.turn_angle(2.4), -90)
end)

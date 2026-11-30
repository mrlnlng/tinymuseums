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

local Q = require "lua.quests"
local L = require "lua.letters"

-- A recorder over a fake server: GETs answer `slot` (a letters slot doc or nil); PUTs are kept and
-- answered later by reply().
local function recorder(slot)
  local calls, changes = {}, 0
  local q = Q.new({
    request = function(method, path, body, done) calls[#calls + 1] = { method = method, path = path, body = body, done = done } end,
    on_change = function() changes = changes + 1 end,
  })
  local function answer_get()
    for _, c in ipairs(calls) do
      if c.method == "GET" and not c.answered then
        c.answered = true
        c.done(200, { slots = slot and { letters = { version = 1, doc = slot } } or {} })
      end
    end
  end
  local function puts()
    local out = {}
    for _, c in ipairs(calls) do if c.method == "PUT" then out[#out + 1] = c end end
    return out
  end
  return q, calls, answer_get, puts, function() return changes end
end

local function finish_demo(q)
  q:report("welcome")
  for _, piece in ipairs({ "a", "b", "c" }) do q:report("view-artwork", piece) end
  q:report("color-recall", L.VALUES.score)
  q:report("change-outfit")
  for _, item in ipairs({ "tree", "wreath", "star" }) do q:report("seasonal-item", item) end
end

test("quests: reports before the member is known wait, then are recorded and saved to their slot", function()
  local q, calls, answer_get, puts = recorder(nil)
  q:report("welcome")
  q:report("view-artwork", "p1")
  q:start()
  eq(#calls, 0)
  q:set_member("m1")
  eq(calls[1].path, "api/me/slots")
  answer_get()
  eq(q.progress.counters["welcome"], 1)
  eq(q.progress.counters["view-artwork"], 1)
  eq(L.unopened_letters(q.progress)[1].id, 0)
  eq(#puts(), 1)
  ok(puts()[1].body:find('"view-artwork":["p1"]', 1, true), puts()[1].body)
  eq(puts()[1].path, "api/me/slots/letters")
end)

test("quests: a guest's demo progress is kept in memory and never saved", function()
  local q, calls, _, puts, changes = recorder(nil)
  q:set_member(nil)
  q:report("welcome")
  eq(#calls, 0)
  eq(q.progress.delivered[1], 0)
  q:open(0)
  eq(q.progress.opened[1], 0)
  q:report("view-artwork", "p1")
  eq(q.progress.counters["view-artwork"], 1)
  eq(#puts(), 0)
  ok(changes() > 0)
end)

test("quests: a guest's demo progress merges into the account, and only then does letter 5 arrive", function()
  local q, _, answer_get, puts = recorder(nil)
  q:set_member(nil)
  finish_demo(q)
  q:report("account-created")
  ok(q.progress.completed[5] == 4, "letter 4 is complete")
  eq(#q.progress.delivered, 5)
  eq(q.progress.delivered[5], 4)

  q:set_member("m1")
  answer_get()
  eq(#q.progress.delivered, 6)
  eq(q.progress.delivered[6], 5)
  eq(q:room_cleaning_free(), true)
  ok(#puts() >= 1, "the merged demo progress was uploaded")
  q:report("room-clean")
  eq(q:room_cleaning_free(), false)
end)

test("quests: signing in alone completes letter 4, with no screen reporting it", function()
  local q, _, answer_get, puts = recorder(nil)
  q:set_member(nil)
  finish_demo(q)
  eq(q.progress.delivered[#q.progress.delivered], 4)
  eq(#q.progress.completed, 4, "letter 4 waits for the account")

  q:set_member("m1")
  answer_get()
  eq(#q.progress.delivered, 6)
  eq(q.progress.delivered[6], 5)
  eq(q:room_cleaning_free(), true)
  ok(#puts() >= 1, "the merged demo progress was uploaded")
  q:report("room-clean")
  eq(q:room_cleaning_free(), false)
end)

test("quests: signing out starts a fresh guest demo; unknown kinds are refused", function()
  local q, _, answer_get = recorder(nil)
  q:set_member(nil)
  q:report("welcome")
  q:set_member("m1")
  answer_get()
  ok(q.progress.delivered[1] == 0)
  q:set_member(nil)
  eq(q.progress.delivered[1], nil)
  q:report("not-a-kind")
  eq(q.progress.counters["not-a-kind"], nil)
end)

test("quests: cleaning the room completes letter 5 and delivers letter 6 in a member slot", function()
  local q, _, answer_get = recorder({
    delivered = { 0, 1, 2, 3, 4, 5 }, opened = { 0, 1, 2, 3, 4 },
    completed = { 0, 1, 2, 3, 4 }, counters = { ["account-created"] = 1 }, seen = {},
  })
  q:set_member("m1")
  answer_get()
  eq(L.current_letter(q.progress).id, 5)
  eq(q:room_cleaning_free(), true)
  q:report("room-clean")
  ok(q.progress.completed[6] == 5, "letter 5 completed")
  ok(q.progress.delivered[7] == 6, "letter 6 delivered")
  eq(q:room_cleaning_free(), false)
end)

test("quests: the server's merge comes back and is adopted", function()
  local q, _, answer_get, puts = recorder({
    delivered = { 0, 1 }, opened = {}, completed = { 0 },
    counters = { ["view-artwork"] = 3, ["account-created"] = 1 }, seen = { ["view-artwork"] = { "a", "b", "c" } },
  })
  q:set_member("m1"); answer_get()
  eq(q.progress.completed[1], 0)
  eq(q.progress.delivered[2], 1)
  eq(#puts(), 0, "an already-settled slot needs no upload")
  q:open(0)
  local put = puts()[1]
  put.done(200, { doc = {
    delivered = { 0, 1 }, opened = { 0 }, completed = { 0 },
    counters = { ["view-artwork"] = 3, ["color-recall"] = 1 }, seen = { ["view-artwork"] = { "a", "b", "c" } },
  } })
  eq(q.progress.counters["color-recall"], 1)
  q:report("not-a-kind")
  eq(#puts(), 1)
end)

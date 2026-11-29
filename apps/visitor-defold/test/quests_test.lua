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

test("quests: a report before the member is known waits, then is recorded and saved to their slot", function()
  local q, calls, answer_get, puts = recorder(nil)
  q:report("view-artwork", "p1")
  q:start()
  eq(#calls, 0)
  q:set_member("m1")
  eq(calls[1].path, "api/me/slots")
  answer_get()
  eq(q.progress.counters["view-artwork"], 1)
  eq(L.unopened_letters(q.progress)[1].id, 0)
  eq(#puts(), 1)
  ok(puts()[1].body:find('"view-artwork":["p1"]', 1, true), puts()[1].body)
  eq(puts()[1].path, "api/me/slots/letters")
end)

test("quests: cleaning the room completes letter 0 and delivers letter 1, wherever it is reported", function()
  local q, _, answer_get, puts = recorder(nil)
  q:set_member("m1"); answer_get()
  q:start()
  q:report("room-clean")
  ok(L.letter_by_id(1) and q.progress.delivered[2] == 1, "letter 1 delivered")
  ok(q.progress.completed[1] == 0, "letter 0 completed")
  q:report("room-clean") -- a repeat changes nothing and writes nothing
  eq(#puts(), 2)
end)

test("quests: a guest's reports are dropped; a sign-out drops the old progress", function()
  local q, calls, answer_get = recorder(nil)
  q:set_member(nil)
  q:report("change-outfit")
  eq(#calls, 0); eq(q.progress, nil)
  q:set_member("m1"); answer_get()
  ok(q.progress)
  q:set_member(nil)
  eq(q.progress, nil); eq(q.member, nil)
end)

test("quests: the server's merge comes back and is adopted; unknown kinds are refused", function()
  local q, _, answer_get, puts = recorder({ delivered = { 0 }, opened = {}, completed = {}, counters = { ["change-outfit"] = 1 }, seen = {} })
  q:set_member("m1"); answer_get()
  eq(q.progress.counters["change-outfit"], 1)
  q:open(0)
  local put = puts()[1]
  put.done(200, { doc = { delivered = { 0 }, opened = { 0 }, completed = {}, counters = { ["change-outfit"] = 1, ["finish-minigame"] = 1 }, seen = {} } })
  eq(q.progress.counters["finish-minigame"], 1)
  q:report("not-a-kind")
  eq(#puts(), 1)
end)

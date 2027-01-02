-- lua/npc_schedule.lua against the web's schedule.test.ts cases, plus its exact output (test/npc_golden.lua).
local S = require "lua.npc_schedule"
local Cast = require "lua.npc_cast"

local HOUR = 3600 * 1000

test("npc schedule: matches the web schedule's rooms sample for sample", function()
  for _, row in ipairs(dofile("test/npc_golden.lua")) do
    local got = {}
    for i, s in ipairs(S.residents_at(row[1])) do got[i] = s.room or "-" end
    eq(table.concat(got, " "), row[2], "at " .. row[1])
  end
end)

test("npc schedule: room caps hold and every move is hall <-> side through nil, for 24 h", function()
  local caps = { hall = 3, atelier = 2, pond = 2 }
  local last, saw_nil = {}, {}
  local transitions, atelier, pond, samples = 0, 0, 0, 0
  for time = 0, 24 * HOUR - 1, 5000 do
    local counts = { hall = 0, atelier = 0, pond = 0 }
    for _, s in ipairs(S.residents_at(time)) do
      if s.room then
        counts[s.room] = counts[s.room] + 1
        local before = last[s.id]
        if before and before ~= s.room then
          ok(saw_nil[s.id], s.id .. " moved without a gap")
          ok((before == "hall") ~= (s.room == "hall"), s.id .. " skipped a room")
          transitions = transitions + 1
        end
        if before ~= s.room then saw_nil[s.id] = false end
        last[s.id] = s.room
      elseif last[s.id] then
        saw_nil[s.id] = true
      end
    end
    for room, cap in pairs(caps) do ok(counts[room] <= cap, room .. " over its cap at " .. time) end
    if counts.atelier > 0 then atelier = atelier + 1 end
    if counts.pond > 0 then pond = pond + 1 end
    samples = samples + 1
  end
  ok(transitions > 0)
  ok(atelier / samples >= 0.7 and pond / samples >= 0.7)
end)

test("npc schedule: residents only take rooms whose kinds their job visits", function()
  for time = 0, 24 * HOUR - 1, 60000 do
    for _, s in ipairs(S.residents_at(time)) do
      if s.room then
        local shares = false
        for _, kind in ipairs(Cast.ROOM_KINDS[s.room]) do shares = shares or Cast.has(Cast.JOBS[s.id].visits, kind) end
        ok(shares, s.id .. " sent to " .. s.room)
      end
    end
  end
end)

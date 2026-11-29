-- lua/npc_schedule.lua against the web's schedule.test.ts cases, plus its exact output (test/npc_golden.lua).
local S = require "lua.npc_schedule"
local Cast = require "lua.npc_cast"

local SPEED, JOBS = Cast.NPC_WALK_SPEED, Cast.JOBS
local HOUR = 3600 * 1000
local function P(x, kind, name, d) return { x = x, kind = kind, name = name, d = d } end

local function infos()
  local route = function(from, to)
    if math.abs(from.x - to.x) < 1e-9 or math.abs(from.d - to.d) < 1e-9 then return { { x = from.x, d = from.d }, { x = to.x, d = to.d } } end
    return { { x = from.x, d = from.d }, { x = to.x, d = from.d }, { x = to.x, d = to.d } }
  end
  return {
    hall = { minX = -4, maxX = 32, places = { P(-3.7, "end"), P(-3.6, "door", "atelier"), P(-0.1, "door", "entrance"), P(0.165, "board"),
      P(1, "painting"), P(3, "plinth"), P(4.39, "desk"), P(5, "painting"), P(6.1, "board"), P(7, "plinth"), P(9, "painting"),
      P(11, "plinth"), P(13, "painting"), P(17, "painting"), P(21, "painting"), P(25, "painting"), P(29, "painting"), P(31.7, "end") } },
    atelier = { minX = -3.1, maxX = 8.5, places = { P(-3.1, "door", "gallery"), P(-3, "end"), P(1.5, "rail"), P(2.6, "painting"),
      P(3.8, "painting"), P(5, "painting"), P(6.2, "painting"), P(7.4, "painting"), P(8.4, "end") } },
    pond = { minX = -5.6, maxX = 13, places = { P(-5.6, "door", "hall"), P(-5.5, "end"), P(-2.7, "board"), P(0.6, "desk"), P(1.1, "water"),
      P(3.2, "water"), P(5.3, "water"), P(12.6, "board"), P(12.9, "end") } },
    ground = { minX = -5.6, maxX = 13, places = { P(-5.6, "door", "hall", 0), P(-5.5, "end", nil, 0), P(-1.8, "board", nil, 0.43),
      P(2.25, "desk", nil, 0.43), P(5.3, "water", nil, 0), P(11.3, "board", nil, 0.43), P(12.9, "end", nil, 0) },
      ground = { route = route } },
  }
end
local INFOS = infos()
local ROOMS = { "hall", "atelier", "pond" }
local function view(room) return { room = room, info = INFOS[room] } end

local function stand_x(place, id, info)
  local lo = info.minX + 0.3
  return math.min(math.max(lo, info.maxX - 0.3), math.max(lo, place.x + JOBS[id].stand))
end

local function fmt(v) if v == nil then return "-" end return tostring(tonumber(("%.6f"):format(v))) end

test("npc schedule: matches the web schedule's output sample for sample", function()
  local fresh = infos() -- its own info tables, so no plan is cached from another test
  local bad = 0
  for _, row in ipairs(dofile("test/npc_golden.lua")) do
    local key, time, want = row[1], row[2], row[3]
    local room = key == "ground" and "pond" or key
    local got = {}
    for i, s in ipairs(S.residents_at(time, { room = room, info = fresh[key] })) do
      got[i] = table.concat({ s.room or "-", fmt(s.x), fmt(s.d), tostring(s.facing), s.walk and fmt(s.walk.done) or "-",
        s.meetingWith or "-", s.emote or "-" }, " ")
    end
    got = table.concat(got, ";")
    if got ~= want then
      bad = bad + 1
      if bad <= 3 then print(("  %s %d\n   want %s\n   got  %s"):format(key, time, want, got)) end
    end
  end
  eq(bad, 0, "samples that differ")
end)

test("npc schedule: deterministic, and room assignment ignores the view", function()
  for _, time in ipairs({ 0, 1, 250, 123456, 7654321 }) do
    local base = S.residents_at(time, view("hall"))
    for _, room in ipairs(ROOMS) do
      for i, s in ipairs(S.residents_at(time, view(room))) do eq(s.room, base[i].room) end
    end
    for i, s in ipairs(S.residents_at(time, nil)) do eq(s.room, base[i].room) end
  end
  for _, s in ipairs(S.residents_at(1234, nil)) do eq(s.x, nil); eq(s.walk, nil) end
  for _, s in ipairs(S.residents_at(1234, view("atelier"))) do
    if s.room == "atelier" then ok(s.x ~= nil) else eq(s.x, nil) end
  end
end)

test("npc schedule: room caps hold and every move is hall <-> side through nil, for 24 h", function()
  local caps = { hall = 3, atelier = 2, pond = 2 }
  local last, saw_nil = {}, {}
  local transitions, atelier, pond, samples = 0, 0, 0, 0
  for time = 0, 24 * HOUR - 1, 5000 do
    local counts = { hall = 0, atelier = 0, pond = 0 }
    for _, s in ipairs(S.residents_at(time, nil)) do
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

test("npc schedule: positions stay continuous and walkers face their way, for 3 h", function()
  for _, room in ipairs(ROOMS) do
    local v, prev = view(room), {}
    for time = 0, 3 * HOUR, 250 do
      for _, s in ipairs(S.residents_at(time, v)) do
        local p = prev[s.id]
        if p and p.room and p.room == s.room and p.x and s.x then
          ok(math.abs(s.x - p.x) <= SPEED * 0.25 + 1e-6, ("%s jumped at %d in %s"):format(s.id, time, room))
        end
        if s.walk then eq(s.facing, s.walk.to.x >= s.walk.from.x and 1 or -1, s.id .. " facing") end
        prev[s.id] = { room = s.room, x = s.x }
      end
    end
  end
end)

test("npc schedule: standing residents stop only at their places or a door", function()
  local checked = 0
  for _, room in ipairs(ROOMS) do
    local v = view(room)
    for time = 0, 2 * HOUR, 250 do
      for _, s in ipairs(S.residents_at(time, v)) do
        if s.room == room and s.x and not s.walk and not s.meetingWith then
          local at_place, at_door = false, false
          for _, p in ipairs(v.info.places) do
            if Cast.has(JOBS[s.id].visits, p.kind) and math.abs(stand_x(p, s.id, v.info) - s.x) < 1e-6 then at_place = true end
            if p.kind == "door" and math.abs(p.x - s.x) < 1e-6 then at_door = true end
          end
          ok(at_place or at_door, ("%s stands at %s in %s"):format(s.id, s.x, room))
          if at_place then checked = checked + 1 end
        end
      end
    end
  end
  ok(checked > 0)
end)

test("npc schedule: flat rooms keep depth 0 and measure walks along x", function()
  for _, room in ipairs(ROOMS) do
    for time = 0, HOUR, 1000 do
      for _, s in ipairs(S.residents_at(time, view(room))) do
        if s.x == nil then eq(s.d, nil); eq(s.walk, nil)
        else
          eq(s.d, 0)
          if s.walk then
            eq(s.walk.from.d, 0); eq(s.walk.to.d, 0)
            near(s.walk.done, math.abs(s.x - s.walk.from.x), 1e-6)
          end
        end
      end
    end
  end
end)

test("npc schedule: meetings pair two standing residents 0.6 apart, one pair per room per slot", function()
  local samples, per_slot, met = 0, {}, {}
  for _, room in ipairs(ROOMS) do
    for time = 0, 2 * HOUR, 250 do
      local states = S.residents_at(time, view(room))
      local by = {}
      for _, s in ipairs(states) do by[s.id] = s end
      for _, s in ipairs(states) do
        if s.meetingWith then
          local p = by[s.meetingWith]
          eq(p.meetingWith, s.id); eq(p.room, s.room)
          ok(s.walk == nil and p.walk == nil)
          local gap = math.abs(s.x - p.x)
          ok(gap >= 0.55 and gap <= 0.65)
          local key = s.room .. "|" .. math.floor(time / S.SLOT_MS)
          local pair = s.id < p.id and s.id .. p.id or p.id .. s.id
          per_slot[key] = per_slot[key] or {}
          per_slot[key][pair] = true
          met[s.id] = true
          samples = samples + 1
        end
      end
    end
  end
  ok(samples > 0)
  local n = 0
  for _ in pairs(met) do n = n + 1 end
  ok(n >= 2)
  for key, pairs_ in pairs(per_slot) do
    local c = 0
    for _ in pairs(pairs_) do c = c + 1 end
    ok(c <= 1, "two meetings in " .. key)
  end
end)

test("npc schedule: the 32-bit hashes match Math.imul arithmetic", function()
  eq(S._fnv1a("clove"), 1002741466) -- node: fnv1a("clove")
  eq(S._mix32(0), 1684164658)
end)

test("npc schedule: residents only take rooms whose kinds their job visits", function()
  for time = 0, 24 * HOUR - 1, 60000 do
    for _, s in ipairs(S.residents_at(time, nil)) do
      if s.room then
        local shares = false
        for _, kind in ipairs(Cast.ROOM_KINDS[s.room]) do shares = shares or Cast.has(JOBS[s.id].visits, kind) end
        ok(shares, s.id .. " sent to " .. s.room)
      end
    end
  end
end)

-- The six residents' shared schedule (apps/web/src/features/npcs/schedule.ts): a pure function of the
-- wall clock, so every device showing a room sees the same residents in the same spots. Ported line
-- for line, hashes included, and checked against the TS output (test/npc_schedule_test.lua).
-- Lua nil stands for the TS null. No Defold calls; `bit` is LuaJIT's and Defold's BitOp.
local Cast = require "lua.npc_cast"
local M = {}

local RESIDENT_IDS, JOBS, ROOM_KINDS, has = Cast.RESIDENT_IDS, Cast.JOBS, Cast.ROOM_KINDS, Cast.has
local SPEED = Cast.NPC_WALK_SPEED
local bxor, rshift = bit.bxor, bit.rshift

M.ROOM_DOORS = {
  hall = { atelier = "atelier", pond = "entrance" },
  atelier = { hall = "gallery" },
  pond = { hall = "hall" },
}

-- One time slice of the shared schedule. Slots let meetings be one pair per room per slice.
M.SLOT_MS = 45000
local SLOT_MS = M.SLOT_MS
-- Rooms change only every few slots, so a resident gets a real visit rather than a hop.
local BLOCK_MS = SLOT_MS * 3
local TRANSITION_MS = 3000
local MEETING_SETTLE_MS = 250
local MEETING_MS = 4000
local MEETING_CHANCE = 0.5
local ARRIVE_EMOTE_MS = 2500
local LEAVE_EMOTE_MS = 2000
local LEAVE_EMOTE_AFTER_MS = 6000
local LEAVE_MARGIN_MS = 2000
local MEETING_END_GAP_MS = 1000
-- The pond's depth units to floor units (rooms/pond/walk.ts).
M.DEPTH_SPAN = 2.6
local DEPTH_SPAN = M.DEPTH_SPAN
local EPS = 1e-9

M.SCHEDULE_SEED = 0x5eed1a7e

-- 32-bit integer hashing as the TS does it with Math.imul and >>>, kept in unsigned doubles.
local TWO32 = 4294967296
local function u32(x) return x % TWO32 end
local function imul(a, b)
  a, b = u32(a), u32(b)
  local al, bl = a % 65536, b % 65536
  local ah, bh = (a - al) / 65536, (b - bl) / 65536
  return u32(((ah * bl + al * bh) % 65536) * 65536 + al * bl)
end
local function mix32(value)
  local x = u32(value + 0x9e3779b9)
  x = imul(u32(bxor(x, rshift(x, 16))), 0x21f0aaad)
  x = imul(u32(bxor(x, rshift(x, 15))), 0x735a2d97)
  return u32(bxor(x, rshift(x, 15)))
end
local function hash32(a, b, c, d)
  local h = mix32(u32(a))
  h = mix32(u32(bxor(h, u32(b))))
  h = mix32(u32(bxor(h, u32(c))))
  return mix32(u32(bxor(h, u32(d or 0))))
end
local function unit(v) return v / TWO32 end
local function fnv1a(text)
  local h = 0x811c9dc5
  for i = 1, #text do h = imul(u32(bxor(h, text:byte(i))), 0x01000193) end
  return h
end
M._hash32, M._fnv1a, M._mix32 = hash32, fnv1a, mix32

-- Resident indices are 0-based here, as in the TS, so hashes and tie-breaks match.
local N = #RESIDENT_IDS
local ID_HASH, INDEX = {}, {}
for i, id in ipairs(RESIDENT_IDS) do ID_HASH[i - 1] = fnv1a(id); INDEX[id] = i - 1 end
local ROOM_HASH = { hall = 1, atelier = 2, pond = 3 }

local function clamp(v, lo, hi) return math.min(hi, math.max(lo, v)) end
local function inner_x(v, info)
  local lo = info.minX + 0.3
  return clamp(v, lo, math.max(lo, info.maxX - 0.3))
end
local function hypot(a, b) return math.sqrt(a * a + b * b) end
local function floor_distance(a, b) return hypot(b.x - a.x, (b.d - a.d) * DEPTH_SPAN) end

-- The route between two spots; a flat room keeps the straight line along x.
local function path_for(info, from, to)
  if not info.ground then return { from = from, to = to, route = { from, to }, length = math.abs(to.x - from.x) } end
  local route = info.ground.route(from, to)
  if #route == 0 then return { from = from, to = to, route = { from }, length = 0 } end
  local length = 0
  for i = 2, #route do length = length + floor_distance(route[i - 1], route[i]) end
  return { from = route[1], to = route[#route], route = route, length = length }
end

-- The spot `distance` world units along a route.
local function along(path, distance)
  local left = clamp(distance, 0, path.length)
  local r = path.route
  for i = 2, #r do
    local a, b = r[i - 1], r[i]
    local gap = floor_distance(a, b)
    if left <= gap or i == #r then
      local t = gap > EPS and left / gap or 1
      return { x = a.x + (b.x - a.x) * t, d = a.d + (b.d - a.d) * t }
    end
    left = left - gap
  end
  return path.to
end

-- The first `distance` world units of a route, for a leg cut short by the end of a stay.
local function truncated(path, distance)
  if distance >= path.length - EPS then return path end
  local route = { path.route[1] or path.from }
  local left = math.max(0, distance)
  for i = 2, #path.route do
    local a, b = path.route[i - 1], path.route[i]
    local gap = floor_distance(a, b)
    if left >= gap - EPS then
      route[#route + 1] = b
      left = math.max(0, left - gap)
    else
      if left > EPS and gap > EPS then
        local t = left / gap
        route[#route + 1] = { x = a.x + (b.x - a.x) * t, d = a.d + (b.d - a.d) * t }
      end
      break
    end
  end
  return { from = route[1], to = route[#route], route = route, length = math.min(distance, path.length) }
end

local function walk_ms(info, from, to) return path_for(info, from, to).length / SPEED * 1000 end

local function facing_of(from, to, fallback)
  local dx = to.x - from.x
  if math.abs(dx) > 1e-6 then return dx > 0 and 1 or -1 end
  return fallback
end
local function facing_to(from, to) return to >= from and 1 or -1 end

local function standing_x(place, job, info) return inner_x(place.x + job.stand, info) end

local function standing_spot(place, job, info)
  local wanted = { x = standing_x(place, job, info), d = place.d or 0 }
  if not info.ground then return wanted end
  -- A stand offset can reach past a path edge; the route ends on the nearest walkable spot.
  local route = info.ground.route({ x = place.x, d = place.d or 0 }, wanted)
  return route[#route] or wanted
end

local function room_offers(id, room)
  local job = JOBS[id]
  if not job then return false end
  for _, kind in ipairs(ROOM_KINDS[room]) do if has(job.visits, kind) then return true end end
  return false
end

-- A side group is exactly half the cast, so the hall keeps three residents and each side room one
-- or two. Groups swap whole visits, which keeps every move a side-room <-> hall move.
local SIDE_A = { { "opal", "atelier" }, { "sprig", "atelier" }, { "tuck", "pond" } }
local SIDE_B_OPTIONS = {
  { { "sorrel", "atelier" }, { "percy", "pond" }, { "kip", "atelier" } },
  { { "sorrel", "pond" }, { "percy", "pond" }, { "kip", "atelier" } },
}
local SIDE_B = {}
for _, option in ipairs(SIDE_B_OPTIONS) do
  local all = true
  for _, p in ipairs(option) do if not room_offers(p[1], p[2]) then all = false end end
  if all then SIDE_B[#SIDE_B + 1] = option end
end
if #SIDE_B == 0 then SIDE_B = { SIDE_B_OPTIONS[1] } end

local function average_roam(side)
  local sum = 0
  for _, p in ipairs(side) do sum = sum + (JOBS[p[1]] and JOBS[p[1]].roam or 0) end
  return sum / #side
end
local ROAM_A, ROAM_B = average_roam(SIDE_A), average_roam(SIDE_B[1])
local VISITS = 48

-- A low-roam group lingers on its side visit; a roamier one comes back to the hall sooner.
local function side_visit_blocks(side_a, visit)
  local roam = side_a and ROAM_A or ROAM_B
  local extra = roam < 0.16 and 2 or 1
  return 1 + hash32(M.SCHEDULE_SEED, visit, side_a and 0x10 or 0x11, 0) % (extra + 1)
end

local function side_for_visit(visit)
  if visit % 2 == 0 then return SIDE_A end
  return SIDE_B[hash32(M.SCHEDULE_SEED, visit, 0x2b, 0) % #SIDE_B + 1]
end

-- ROOM_TABLE[pos + 1].rooms[index] for 0-based pos and resident index.
local ROOM_TABLE = {}
for visit = 0, VISITS - 1 do
  local side = side_for_visit(visit)
  for _ = 1, side_visit_blocks(visit % 2 == 0, visit) do
    local rooms = {}
    for i = 0, N - 1 do rooms[i] = "hall" end
    for _, p in ipairs(side) do
      local index = INDEX[p[1]]
      if index and room_offers(p[1], p[2]) then rooms[index] = p[2] end
    end
    ROOM_TABLE[#ROOM_TABLE + 1] = { rooms = rooms }
  end
end
local TABLE_N = #ROOM_TABLE

local function same_rooms(a, b)
  for i = 0, N - 1 do if a[i] ~= b[i] then return false end end
  return true
end

local RUN_BY_POS = {}
do
  local pos = 0
  while pos < TABLE_N do
    local rooms = ROOM_TABLE[pos + 1].rooms
    local length = 1
    while pos + length < TABLE_N and same_rooms(ROOM_TABLE[pos + length + 1].rooms, rooms) do length = length + 1 end
    local run = { startPos = pos, length = length, rooms = rooms }
    for step = 0, length - 1 do RUN_BY_POS[pos + step] = run end
    pos = pos + length
  end
end

local function seed_offset(seed) return mix32(u32(bxor(seed, 0x5eed))) % TABLE_N end
local function room_at_block(block, seed) return ROOM_TABLE[(block + seed_offset(seed)) % TABLE_N + 1].rooms end

-- A named door wins; the shared doors all sit on the left wall, so a missing one falls back there.
local function door_x(info, room, from)
  local name = M.ROOM_DOORS[room][from]
  if name then
    for _, p in ipairs(info.places) do
      if p.kind == "door" and p.name == name then return clamp(p.x, info.minX, info.maxX) end
    end
  end
  return info.minX
end

local sorted_by_x = Cast.sorted_by_x

-- The places a resident works at, split into sorted-id chunks when the room can spare them.
local function stop_path(id, job, info, room_ids)
  local matching = {}
  for _, p in ipairs(info.places) do if has(job.visits, p.kind) then matching[#matching + 1] = p end end
  local places = sorted_by_x(matching)
  local rank, count = -1, #room_ids
  for i, rid in ipairs(room_ids) do if rid == id then rank = i - 1; break end end
  local subset = places
  -- Two places each keeps a tour moving; below that, share the places and let stand offsets separate them.
  if #places >= count * 2 and count > 0 and rank >= 0 then
    subset = {}
    for i = math.floor(rank * #places / count), math.floor((rank + 1) * #places / count) - 1 do subset[#subset + 1] = places[i + 1] end
  end
  if job.order ~= "tour" then return subset end
  local path = {}
  for i = 1, #subset do path[#path + 1] = subset[i] end
  for i = #subset - 1, 2, -1 do path[#path + 1] = subset[i] end
  return path
end

local function dwell_for(index, ordinal, seed)
  local job = JOBS[RESIDENT_IDS[index + 1]]
  local lo, hi = job and job.dwell[1] or 3, job and job.dwell[2] or 6
  return (lo + unit(hash32(seed, ID_HASH[index], ordinal, 0x4a00)) * (hi - lo)) * 1000
end

local function add_emote(plan, s, e, emote)
  if e > s then plan.emotes[#plan.emotes + 1] = { start = s, ["end"] = e, emote = emote } end
end

local function add_dwell_emotes(state, s, e, dwell_start, dwell_duration)
  local arrival_end = math.min(dwell_start + ARRIVE_EMOTE_MS, dwell_start + dwell_duration)
  local from, to = math.max(s, dwell_start), math.min(e, arrival_end)
  if to > from then add_emote(state.plan, from, to, state.job.emote) end
  if dwell_duration >= LEAVE_EMOTE_AFTER_MS then
    local lf = math.max(s, dwell_start + dwell_duration - LEAVE_EMOTE_MS)
    local lt = math.min(e, dwell_start + dwell_duration)
    if lt > lf then add_emote(state.plan, lf, lt, state.job.emote) end
  end
end

local function add_stand(state, s, e, at, facing, meeting_with, dwell)
  if e <= s then return end
  local ph = state.plan.phases
  ph[#ph + 1] = { start = s, ["end"] = e, room = state.room, from = at, to = at, route = { at }, length = 0, facing = facing, meetingWith = meeting_with }
  if dwell then add_dwell_emotes(state, s, e, dwell.start, dwell.duration) end
end

local function add_walk(state, s, e, path, facing)
  if e <= s then return end
  if path.length < 1e-9 then return add_stand(state, s, e, path.from, facing) end
  local ph = state.plan.phases
  ph[#ph + 1] = { start = s, ["end"] = e, room = state.room, from = path.from, to = path.to, route = path.route, length = path.length, facing = facing }
end

local function add_gap(plan, s, e)
  plan.phases[#plan.phases + 1] = { start = s, ["end"] = e, route = {}, length = 0, facing = 1 }
end

local function choose_next(state, seed, attempt)
  attempt = attempt or 0
  local length = #state.path
  if length == 0 then return nil end
  if state.job.order == "tour" then
    state.cursor = (state.cursor + 1) % length
    return state.path[state.cursor + 1]
  end
  if length == 1 then return state.path[1] end
  local index = hash32(seed, ID_HASH[state.index], state.stopOrdinal + attempt, 0x1b00) % length
  if state.lastPlace and state.path[index + 1] == state.lastPlace then index = (index + 1) % length end
  state.cursor = index
  return state.path[index + 1]
end

local function can_return(state, context, target, dwell, time)
  local there = walk_ms(context.info, { x = state.x, d = state.d }, target)
  local back = walk_ms(context.info, target, { x = state.exitX, d = 0 })
  return time + there + dwell + back <= context.endMs - 500
end

-- Walk out to the door and wait there, so the stay ends at the door rather than mid-floor.
local function plan_exit(state, context, time, limit)
  state.target = nil
  state.dwellLeftMs = 0
  local here, exit = { x = state.x, d = state.d }, { x = state.exitX, d = 0 }
  local need = walk_ms(context.info, here, exit)
  local at = time
  local walk = math.min(need, limit - at)
  if walk > 0 then
    local path = truncated(path_for(context.info, here, exit), SPEED * (walk / 1000))
    local facing = facing_of(here, path.to, state.facing)
    add_walk(state, at, at + walk, path, facing)
    state.x, state.d, state.facing, state.atPlace = path.to.x, path.to.d, facing, nil
    at = at + walk
  end
  if at < limit then add_stand(state, at, limit, { x = state.x, d = state.d }, state.facing) end
end

local function plan_normal(state, context, start, limit)
  local info = context.info
  local time = math.max(start, state.availableAt)
  while time < limit - 1e-9 do
    local here = { x = state.x, d = state.d }
    local to_exit = walk_ms(info, here, { x = state.exitX, d = 0 })
    if context.endMs - time <= to_exit + LEAVE_MARGIN_MS then
      return plan_exit(state, context, time, limit)
    end

    if state.dwellLeftMs > 1e-9 then
      local duration = math.min(state.dwellLeftMs, limit - time)
      add_stand(state, time, time + duration, here, state.facing, nil, { start = state.dwellStartMs, duration = state.dwellDurationMs })
      time = time + duration
      state.dwellLeftMs = state.dwellLeftMs - duration
      if state.dwellLeftMs <= 1e-9 then
        state.atPlace, state.dwellStartMs, state.dwellDurationMs = nil, 0, 0
      end
    elseif state.target then
      local target = standing_spot(state.target, state.job, info)
      local need = walk_ms(info, here, target)
      if time + need > limit then
        local path = truncated(path_for(info, here, target), SPEED * ((limit - time) / 1000))
        local facing = facing_of(here, path.to, state.facing)
        add_walk(state, time, limit, path, facing)
        state.x, state.d, state.facing = path.to.x, path.to.d, facing
        return
      end
      if need > 0 then
        local facing = facing_of(here, target, state.facing)
        add_walk(state, time, time + need, path_for(info, here, target), facing)
        state.x, state.d, state.facing = target.x, target.d, facing
        time = time + need
      end
      state.atPlace, state.lastPlace, state.target = state.target, state.target, nil
      state.stopOrdinal = state.stopOrdinal + 1
      state.dwellStartMs = time
      state.dwellDurationMs = dwell_for(state.index, state.stopOrdinal, context.seed)
      state.dwellLeftMs = state.dwellDurationMs
    else
      local function fits(place)
        return can_return(state, context, standing_spot(place, state.job, info), dwell_for(state.index, state.stopOrdinal + 1, context.seed), time)
      end
      local nxt = choose_next(state, context.seed)
      local attempt = 0
      while nxt and not fits(nxt) and attempt < #state.path do
        attempt = attempt + 1
        nxt = choose_next(state, context.seed, attempt)
      end
      if not nxt or not fits(nxt) then return plan_exit(state, context, time, limit) end
      state.target = nxt
    end
  end
end

local function plan_meeting(context, a, b, first, second, meeting_start, left, right, slot_start, slot_end)
  local meeting_end = meeting_start + MEETING_MS
  -- Each resident meets at its own depth; flat rooms keep both spots on the front line.
  local spots = {
    [a] = { x = a.x <= b.x and left or right, d = a.d },
    [b] = { x = a.x <= b.x and right or left, d = b.d },
  }
  local walks = {}
  for _, s in ipairs({ a, b }) do walks[s] = walk_ms(context.info, { x = s.x, d = s.d }, spots[s]) end

  for _, s in ipairs({ a, b }) do
    local partner = s == a and b or a
    local spot, other, walk = spots[s], spots[partner], walks[s]
    local depart = math.max(slot_start, meeting_start - MEETING_SETTLE_MS - walk)
    local arrival = depart + walk
    local facing = facing_to(spot.x, other.x)
    if depart > slot_start then
      add_stand(s, slot_start, depart, { x = s.x, d = s.d }, s.facing, nil,
        s.dwellLeftMs > 0 and { start = s.dwellStartMs, duration = s.dwellDurationMs } or nil)
    end
    s.dwellLeftMs = 0
    if walk > 0 then
      local from = { x = s.x, d = s.d }
      add_walk(s, depart, arrival, path_for(context.info, from, spot), facing_of(from, spot, s.facing))
      s.x, s.d = spot.x, spot.d
    end
    if arrival < meeting_start then add_stand(s, arrival, meeting_start, spot, facing, RESIDENT_IDS[partner.index + 1]) end
    s.x, s.d, s.facing, s.atPlace, s.target = spot.x, spot.d, facing, nil, nil
  end

  local fa, fb = facing_to(spots[a].x, spots[b].x), facing_to(spots[b].x, spots[a].x)
  local ida, idb = RESIDENT_IDS[a.index + 1], RESIDENT_IDS[b.index + 1]
  add_stand(a, meeting_start, meeting_start + 2000, spots[a], fa, idb)
  add_stand(a, meeting_start + 2000, meeting_end, spots[a], fa, idb)
  add_stand(b, meeting_start, meeting_start + 2000, spots[b], fb, ida)
  add_stand(b, meeting_start + 2000, meeting_end, spots[b], fb, ida)
  add_emote(first.plan, meeting_start, meeting_start + 2000, first.job.meet)
  add_emote(second.plan, meeting_start + 2000, meeting_end, second.job.meet)
  plan_normal(a, context, meeting_end, slot_end)
  plan_normal(b, context, meeting_end, slot_end)
end

local function choose_meeting(context, states, slot_start, slot_end)
  local slot = math.floor(slot_start / SLOT_MS)
  if unit(hash32(context.seed, slot, ROOM_HASH[context.room], 0x6001)) >= MEETING_CHANCE then return nil end
  local cands = {}
  for _, s in ipairs(states) do
    if s.availableAt <= slot_start and s.target == nil and s.atPlace ~= nil then cands[#cands + 1] = s end
  end
  if #cands < 2 then return nil end
  local pairs_ = {}
  for i = 1, #cands do for j = i + 1, #cands do pairs_[#pairs_ + 1] = { cands[i], cands[j] } end end
  local pair = pairs_[hash32(context.seed, slot, ROOM_HASH[context.room], 0x6002) % #pairs_ + 1]
  local a, b = pair[1], pair[2]
  local info = context.info
  local center = clamp((a.x + b.x) / 2, info.minX + 0.6, math.max(info.minX + 0.6, info.maxX - 0.6))
  if info.pass_by and center > info.pass_by[1] and center < info.pass_by[2] then return nil end
  local left, right = center - 0.3, center + 0.3
  local lo = info.minX + 0.3
  local hi = math.max(lo, info.maxX - 0.3)
  if left < lo then left = lo; right = math.min(hi, left + 0.6) end
  if right > hi then right = hi; left = math.max(lo, right - 0.6) end
  local wa = walk_ms(info, { x = a.x, d = a.d }, { x = a.x <= b.x and left or right, d = a.d })
  local wb = walk_ms(info, { x = b.x, d = b.d }, { x = a.x <= b.x and right or left, d = b.d })
  local meeting_start = slot_start + math.max(wa, wb) + MEETING_SETTLE_MS
  local meeting_end = meeting_start + MEETING_MS
  if meeting_end > slot_end - MEETING_END_GAP_MS or meeting_end > context.endMs - LEAVE_MARGIN_MS then return nil end
  return { a, b, meeting_start, left, right }
end

local function plan_slot(context, states, slot_start, slot_end)
  local m = choose_meeting(context, states, slot_start, slot_end)
  if m then
    local a, b = m[1], m[2]
    local first = a.index <= b.index and a or b
    local second = first == a and b or a
    plan_meeting(context, a, b, first, second, m[3], m[4], m[5], slot_start, slot_end)
  end
  for _, s in ipairs(states) do
    if not (m and (s == m[1] or s == m[2])) then plan_normal(s, context, math.max(slot_start, s.availableAt), slot_end) end
  end
end

local function build_stay_plan(room, info, seed, start_block, end_block, residents, build_until)
  local context = { room = room, info = info, seed = seed, startMs = start_block * BLOCK_MS, endMs = end_block * BLOCK_MS }
  local previous, nxt = room_at_block(start_block - 1, seed), room_at_block(end_block, seed)
  local room_ids = {}
  for i, index in ipairs(residents) do room_ids[i] = RESIDENT_IDS[index + 1] end
  table.sort(room_ids)
  local states = {}
  for _, index in ipairs(residents) do
    local id = RESIDENT_IDS[index + 1]
    local job = JOBS[id]
    if job then
      local enters = previous[index] ~= room
      local plan = { phases = {}, emotes = {} }
      if enters then add_gap(plan, context.startMs, context.startMs + TRANSITION_MS) end
      states[#states + 1] = {
        index = index, job = job, path = stop_path(id, job, info, room_ids),
        x = door_x(info, room, previous[index]), d = 0, facing = 1,
        dwellStartMs = 0, dwellDurationMs = 0, dwellLeftMs = 0, cursor = -1, stopOrdinal = 0,
        exitX = door_x(info, room, nxt[index]),
        availableAt = context.startMs + (enters and TRANSITION_MS or 0), room = room, plan = plan,
      }
    end
  end
  local slot_start = context.startMs
  local limit = math.min(context.endMs, build_until)
  while slot_start < limit do
    local slot_end = math.min(slot_start + SLOT_MS, context.endMs)
    local live = {}
    for _, s in ipairs(states) do if s.availableAt < slot_end then live[#live + 1] = s end end
    plan_slot(context, live, slot_start, slot_end)
    slot_start = slot_end
  end
  local by_index = {}
  for _, s in ipairs(states) do by_index[s.index] = s.plan end
  return by_index
end

local function state_from_plan(plan, time, id)
  local phase = plan.phases[#plan.phases]
  for _, c in ipairs(plan.phases) do
    if time < c["end"] then phase = c; break end
  end
  local progress = phase["end"] > phase.start and clamp((time - phase.start) / (phase["end"] - phase.start), 0, 1) or 1
  local has_spot = phase.room ~= nil and phase.from ~= nil and phase.to ~= nil
  local done = phase.length * progress
  local at = has_spot and along(phase, done) or nil
  local walk = nil
  if has_spot and phase.length > 1e-9 then
    walk = { from = { x = phase.from.x, d = phase.from.d }, to = { x = phase.to.x, d = phase.to.d }, length = phase.length, done = done }
  end
  local emote = nil
  for _, e in ipairs(plan.emotes) do
    if time >= e.start and time < e["end"] then emote = e.emote; break end
  end
  return { id = id, room = phase.room, x = at and at.x, d = at and at.d, facing = phase.facing, walk = walk,
    meetingWith = phase.meetingWith, emote = emote }
end

-- A room hands in a new info table when its walkable layout changes. Positions and emotes still
-- interpolate every frame; the underlying itinerary changes once per slot.
local plans = setmetatable({}, { __mode = "k" })

-- Every resident's state at one wall-clock instant (ms); view = { room =, info = } or nil.
function M.residents_at(time_ms, view, seed)
  seed = seed or M.SCHEDULE_SEED
  local block = math.floor(time_ms / BLOCK_MS)
  local block_start = block * BLOCK_MS
  local rooms, previous = room_at_block(block, seed), room_at_block(block - 1, seed)

  local plan = nil
  if view then
    local here = false
    for i = 0, N - 1 do if rooms[i] == view.room then here = true end end
    if here then
      local slot = math.floor(time_ms / SLOT_MS)
      local cached = plans[view.info]
      if cached and cached.room == view.room and cached.seed == seed and cached.slot == slot then
        plan = cached.plan
      else
        local pos = (block + seed_offset(seed)) % TABLE_N
        local run = RUN_BY_POS[pos]
        local start_block = block - (pos - run.startPos)
        local residents = {}
        for i = 0, N - 1 do if rooms[i] == view.room then residents[#residents + 1] = i end end
        plan = build_stay_plan(view.room, view.info, seed, start_block, start_block + run.length, residents, (slot + 1) * SLOT_MS)
        plans[view.info] = { room = view.room, seed = seed, slot = slot, plan = plan }
      end
    end
  end

  local out = {}
  for i = 0, N - 1 do
    local id, room = RESIDENT_IDS[i + 1], rooms[i]
    local resident = plan and view.room == room and plan[i]
    if resident and #resident.phases > 0 then
      out[i + 1] = state_from_plan(resident, time_ms, id)
    else
      local in_gap = room ~= previous[i] and time_ms < block_start + TRANSITION_MS
      out[i + 1] = { id = id, room = (not in_gap) and room or nil, facing = 1 }
    end
  end
  return out
end

return M

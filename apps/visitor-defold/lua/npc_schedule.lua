-- The six residents' shared shifts (apps/web/src/features/npcs/schedule.ts): which room each is in, a pure
-- function of the wall clock, so every device agrees. Ported with its hashes, and checked against the TS
-- output (test/npc_schedule_test.lua). No Defold calls; `bit` is LuaJIT's and Defold's BitOp.
local Cast = require "lua.npc_cast"
local M = {}

local RESIDENT_IDS, JOBS, ROOM_KINDS, has = Cast.RESIDENT_IDS, Cast.JOBS, Cast.ROOM_KINDS, Cast.has
local bxor, rshift = bit.bxor, bit.rshift

-- Rooms change only every few minutes, so a resident gets a real visit rather than a hop.
local BLOCK_MS = 135000
local TRANSITION_MS = 3000
local SCHEDULE_SEED = 0x5eed1a7e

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

-- Resident indices are 0-based here, as in the TS, so hashes and tie-breaks match.
local N = #RESIDENT_IDS
local INDEX = {}
for i, id in ipairs(RESIDENT_IDS) do INDEX[id] = i - 1 end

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
  return 1 + hash32(SCHEDULE_SEED, visit, side_a and 0x10 or 0x11, 0) % (extra + 1)
end

local function side_for_visit(visit)
  if visit % 2 == 0 then return SIDE_A end
  return SIDE_B[hash32(SCHEDULE_SEED, visit, 0x2b, 0) % #SIDE_B + 1]
end

-- ROOM_TABLE[pos + 1][index] for 0-based pos and resident index.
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
    ROOM_TABLE[#ROOM_TABLE + 1] = rooms
  end
end
local TABLE_N = #ROOM_TABLE

local OFFSET = mix32(u32(bxor(SCHEDULE_SEED, 0x5eed))) % TABLE_N
local function room_at_block(block) return ROOM_TABLE[(block + OFFSET) % TABLE_N + 1] end

-- Each resident's { id, room } at one wall-clock instant (ms); room is nil on the way between two.
function M.residents_at(time_ms)
  local block = math.floor(time_ms / BLOCK_MS)
  local rooms, previous = room_at_block(block), room_at_block(block - 1)
  local moving = time_ms < block * BLOCK_MS + TRANSITION_MS
  local out = {}
  for i = 0, N - 1 do
    out[i + 1] = { id = RESIDENT_IDS[i + 1], room = not (moving and rooms[i] ~= previous[i]) and rooms[i] or nil }
  end
  return out
end

return M

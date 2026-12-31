-- Other visitors in the room (apps/web/src/features/presence/lib/peers.ts): their latest state, and where
-- to draw them now, a little behind the latest update so motion stays smooth. Times are seconds. No
-- Defold calls.
local Leap = require "lua.presence_leap"
local Plan = require "lua.hall_plan"
local Floor = require "lua.hall_floor"

local M = {}

M.INTERPOLATION_DELAY = 0.2
M.PEER_TIMEOUT = 12
local MAX_EXTRAPOLATION = 0.3
local SAMPLES = 4
-- In the hall, further between two updates than anyone walks (world units, and a second of the time between) is a trip.
local TRIP, FASTEST = 200 * Plan.U, 600 * Plan.U
-- Updates further apart than this mean the visitor was standing still in between.
local QUIET_GAP = 0.6
local RESUME = 0.2

-- rest: the depth of a visitor who sends none (0, or the hall's walking line).
function M.new(rest) return setmetatable({ entries = {}, size = 0, arrivals = 0, rest = rest or 0 }, { __index = M }) end

function M:clear() self.entries = {}; self.size = 0 end

-- A state from the room; stale or repeated updates are dropped.
function M:heard(peer, now)
  local e = self.entries[peer.pid]
  if e and peer.seq <= e.seq then return end
  local sample = { at = now, x = peer.x, vx = peer.vx, d = peer.d or self.rest, y = peer.y, vy = peer.vy or 0 }
  if not e then
    self.arrivals = self.arrivals + 1
    e = { pid = peer.pid, samples = { sample }, n = self.arrivals, leap = Leap.new(), jump = peer.jump or 0 }
    self.entries[peer.pid] = e
    self.size = self.size + 1
  else
    -- After a quiet spell, they stood where they were until just before this update; without this the
    -- walk would start from a point seconds back and lurch forward.
    local last = e.samples[#e.samples]
    if now - last.at > QUIET_GAP then e.samples[#e.samples + 1] = { at = now - RESUME, x = last.x, vx = 0, d = last.d, y = last.y, vy = 0, room = last.room } end
    e.samples[#e.samples + 1] = sample
    while #e.samples > SAMPLES do table.remove(e.samples, 1) end
  end
  -- A jump shows as late as the walk does, so it leaves the floor where they stood.
  local jump = peer.jump or 0
  if jump > e.jump then e.leap:add(now + M.INTERPOLATION_DELAY, peer.flip, peer.facing) end
  e.jump = jump
  e.name, e.home, e.look, e.top, e.shoes, e.facing = peer.name, peer.home, peer.look, peer.top, peer.shoes, peer.facing
  e.hidden, e.verified, e.props = peer.hidden, peer.verified, peer.props
  e.sit, e.helm, e.cup, e.seq, e.heard_at = peer.sit, peer.helm, peer.cup, peer.seq, now
end

-- Their latest message; false when they are not (yet) known here.
function M:said(pid, text, now)
  local e = self.entries[pid]
  if not e then return false end
  e.said = { text = text, at = now }
  return true
end

function M:name_of(pid) local e = self.entries[pid]; return e and e.name end

function M:verified(pid) local e = self.entries[pid]; return e ~= nil and e.verified == true end

function M:left(pid)
  if self.entries[pid] then self.entries[pid] = nil; self.size = self.size - 1 end
end

-- Forgets anyone silent for longer than the heartbeat allows.
function M:expire(now)
  for pid, e in pairs(self.entries) do
    if now - e.heard_at > M.PEER_TIMEOUT then self:left(pid) end
  end
end

-- The hall's rooms lie apart in x, but the floor and the stairs run on from one to the next: what to add to a place of
-- `from` to have the same place as `to` counts it, or nil when only an arch, or nothing, leads there.
local function shift(plan, from, to)
  for i, p in ipairs(plan.portals) do
    if p.room == from and (p.kind == "side" or p.kind == "stair") then
      local q = plan.portals[i + (i % 2 == 1 and 1 or -1)]
      if q.room == to then return q.x - p.x end
    end
  end
end

-- The hall: puts everyone's updates in the coordinates of the room their latest is in, so a walk on through a side opening
-- or up a stair is one line, and forgets those before an arch or a trip by the map, so it is never drawn as a walk.
function M:follow(plan)
  for _, e in pairs(self.entries) do
    local s, first = e.samples, 1
    for i, b in ipairs(s) do
      if not b.room then local r = plan.room_at(b.x); b.room = r and r.id or "" end
      local a = s[i - 1]
      if a then
        local by = a.room == b.room and 0 or shift(plan, a.room, b.room)
        local far = by and a.y and b.y and math.sqrt((b.x - a.x - by) ^ 2 + (b.y - a.y) ^ 2)
        if not far or far > TRIP + FASTEST * (b.at - a.at) then first = i
        else for j = first, i - 1 do s[j].x, s[j].room = s[j].x + by, b.room end end
      end
    end
    for _ = 2, first do table.remove(s, 1) end
  end
end

-- After follow: where in the plan a drawn visitor is. One between updates may still be in the room before, or already in
-- the next; one whose steps would run past a wall is held where they were last heard of. y is nil for one off this floor.
function M:settle(plan, v)
  local s = self.entries[v.pid].samples
  local last = s[#s]
  local room = plan.room_at(last.x)
  if not last.y or not room or not Floor.contains(plan, last.x, last.y, 0.5) then v.y = nil return end
  for i, p in ipairs(v.y and plan.portals or {}) do
    local past = p.room == room.id and (p.kind == "stair" and (v.y - p.y) * (p.side == "up" and 1 or -1) > 0
      or p.kind == "side" and math.abs(v.y - p.y) < Plan.UPSTAIRS / 2 and (v.x - p.x) * (p.side == "right" and 1 or -1) > 0)
    if past then v.x = v.x + plan.portals[i + (i % 2 == 1 and 1 or -1)].x - p.x break end
  end
  if not v.y or not plan.room_at(v.x) or not Floor.contains(plan, v.x, v.y, 0.5) then
    v.x, v.y, v.vx, v.vy = last.x, last.y, 0, 0
  end
end

-- x, vx, depth, y, vy; y is nil for a visitor who sends none.
local function position_at(samples, at)
  local first = samples[1]
  if at <= first.at then return first.x, first.vx, first.d, first.y, first.vy end
  for i = 2, #samples do
    local a, b = samples[i - 1], samples[i]
    if at <= b.at then
      local t = (at - a.at) / (b.at - a.at)
      return a.x + (b.x - a.x) * t, a.vx + (b.vx - a.vx) * t, a.d + (b.d - a.d) * t,
        a.y and b.y and a.y + (b.y - a.y) * t or b.y, a.vy + (b.vy - a.vy) * t
    end
  end
  local last = samples[#samples]
  local on = math.min(at - last.at, MAX_EXTRAPOLATION)
  return last.x + last.vx * on, last.vx, last.d, last.y and last.y + last.vy * on, last.vy
end

-- Everyone, placed where they stood INTERPOLATION_DELAY ago, in the order they arrived (the web's Map order).
function M:visitors(now)
  local list = {}
  for _, e in pairs(self.entries) do
    local x, vx, d, y, vy = position_at(e.samples, now - M.INTERPOLATION_DELAY)
    list[#list + 1] = { pid = e.pid, name = e.name, home = e.home, look = e.look, top = e.top, shoes = e.shoes, facing = e.facing,
      sit = e.sit, helm = e.helm, cup = e.cup, hidden = e.hidden, x = x, vx = vx, d = d, y = y, vy = vy, said = e.said, n = e.n, leap = e.leap, verified = e.verified, props = e.props or 0 }
  end
  table.sort(list, function(a, b) return a.n < b.n end)
  return list
end

-- The `limit` visitors nearest to x, nearest first. In the hall `seen` says where a place is on screen (x, y), nil when
-- its room is not shown: whoever is there, or sends no y (another version's floor), is left out, and x, y is on screen too.
function M.nearest(list, x, y, limit, seen)
  local out = {}
  for _, v in ipairs(list) do
    local at = v.x
    if seen then at = v.y and seen(v.x, v.y) end
    if not v.hidden and at then
      v.away = (at - x) ^ 2 + (seen and (v.y - y) ^ 2 or 0)
      out[#out + 1] = v
    end
  end
  table.sort(out, function(a, b) if a.away ~= b.away then return a.away < b.away end return a.pid < b.pid end)
  for i = #out, limit + 1, -1 do out[i] = nil end
  return out
end

return M

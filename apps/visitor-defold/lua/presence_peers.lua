-- Other visitors in the room (apps/web/src/features/presence/lib/peers.ts): their latest state, and where
-- to draw them now, a little behind the latest update so motion stays smooth. Times are seconds. No
-- Defold calls.
local Leap = require "lua.presence_leap"

local M = {}

M.INTERPOLATION_DELAY = 0.2
M.PEER_TIMEOUT = 12
local MAX_EXTRAPOLATION = 0.3
local SAMPLES = 4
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
    if now - last.at > QUIET_GAP then e.samples[#e.samples + 1] = { at = now - RESUME, x = last.x, vx = 0, d = last.d, y = last.y, vy = 0 } end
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

-- The `limit` visitors nearest to (x, y), nearest first. y nil: a room with one line to walk. Else a visitor who
-- sends no y, or stands off the floor (on_floor), is left out: they are on another version's floor.
function M.nearest(list, x, y, limit, on_floor)
  local out = {}
  for _, v in ipairs(list) do
    if not v.hidden and (not y or v.y and on_floor(v.x, v.y)) then
      v.away = y and (v.x - x) ^ 2 + (v.y - y) ^ 2 or (v.x - x) ^ 2
      out[#out + 1] = v
    end
  end
  table.sort(out, function(a, b) if a.away ~= b.away then return a.away < b.away end return a.pid < b.pid end)
  for i = #out, limit + 1, -1 do out[i] = nil end
  return out
end

return M

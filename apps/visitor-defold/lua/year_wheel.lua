-- The birthday step's month and year wheels, as a phone's own picker moves: the list follows the finger 1:1
-- both ways, a flick glides on and slows down, and it always comes to rest with one year in the
-- middle band. Positions are float indexes into the years list (1 = the first year), so a row
-- half-way past the band is x.5. No Defold calls: main/sheets/sheets.gui_script draws and feeds it.
local M = {}

M.ROW = 40          -- CSS px per row: a comfortable thumb target (the old wheel's rows were 32)
M.ROWS = 5          -- rows on show; the middle one is the band
M.PROJECT = 0.35    -- seconds of release speed a flick glides on for (distance = speed * PROJECT)
M.SNAP_RATE = 12    -- how fast a slow release or a tap settles onto its row (per second)
M.MAX_SPEED = 150   -- rows per second: a hard flick crosses about 50 years
M.MIN_FLICK = 4     -- rows per second below which a release only settles to the nearest row
M.STRETCH = 0.35    -- past either end the list moves this fraction of the finger, then springs back
M.WINDOW, M.STALE = 0.1, 0.08 -- seconds of samples the release speed is read from; a finger still this long has stopped

local function clamp(v, lo, hi) return math.max(lo, math.min(hi, v)) end
local function round(v) return math.floor(v + 0.5) end

-- Where the wheel opens: on the picked year, or else on 2005, near the newest years that are old
-- enough for an account, with older ones a short flick away.
M.START_YEAR = 2005
function M.start_pos(years, year)
  local want = year or M.START_YEAR
  for i, y in ipairs(years) do if y == want then return i end end
  return clamp(round(#years / 2), 1, #years)
end

-- The position while a finger drags: from where the drag began, so the list stays under the finger.
-- Finger up shows later years (the position grows). Past either end it stretches, as iOS lists do.
function M.drag_pos(start_pos, start_y, y, n)
  local raw = start_pos - (y - start_y) / M.ROW
  if raw < 1 then return 1 - (1 - raw) * M.STRETCH end
  if raw > n then return n + (raw - n) * M.STRETCH end
  return raw
end

-- The list's speed at release, in rows per second (the position's direction), from the drag's
-- samples ({ t = seconds, y = px }, oldest first). 0 when the finger had stopped before letting go,
-- or when every sample shares one time (they came in one frame).
function M.speed(samples, now)
  local last = samples[#samples]
  if not last or now - last.t > M.STALE then return 0 end
  local first
  for _, p in ipairs(samples) do
    if p.t >= last.t - M.WINDOW then first = p; break end
  end
  if not first or last.t <= first.t then return 0 end
  local v = -(last.y - first.y) / (last.t - first.t) / M.ROW
  return clamp(v, -M.MAX_SPEED, M.MAX_SPEED)
end

-- Where a release comes to rest, and how fast it eases there. A flick's glide starts at the
-- release speed (distance * rate = speed), so letting go never jolts.
function M.release(pos, speed, n)
  if math.abs(speed) < M.MIN_FLICK then
    return clamp(round(pos), 1, n), M.SNAP_RATE
  end
  local target = clamp(round(pos + speed * M.PROJECT), 1, n)
  if target == clamp(round(pos), 1, n) then return target, M.SNAP_RATE end
  return target, 1 / M.PROJECT
end

-- One frame of easing toward `target`: the new position and whether it has arrived.
function M.step(pos, target, rate, dt)
  local next_pos = pos + (target - pos) * (1 - math.exp(-rate * dt))
  if math.abs(target - next_pos) < 0.01 then return target, true end
  return next_pos, false
end

-- The row a tap lands on: `dy` CSS px below the band's middle (negative above).
function M.tapped(pos, dy, n)
  return clamp(round(pos + dy / M.ROW), 1, n)
end

-- The rows to draw around `pos`: index and distance from the band in rows (negative above). Rows
-- fade out toward the wheel's top and bottom edges, so nothing needs clipping.
M.REACH = (M.ROWS / 2) + 0.25
function M.visible(pos, n)
  local out = {}
  for i = math.floor(pos) - 3, math.floor(pos) + 3 do
    local d = i - pos
    if i >= 1 and i <= n and math.abs(d) < M.REACH then out[#out + 1] = { i = i, d = d } end
  end
  return out
end

function M.alpha(d)
  local k = math.abs(d) / M.REACH
  return clamp(1 - k * k, 0, 1)
end

return M

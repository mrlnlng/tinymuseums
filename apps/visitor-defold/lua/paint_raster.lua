-- Draws strokes as packages/core/src/paint/replay.ts does: round dabs for the four old brushes, a smooth line otherwise.
-- A path: { points, width, rgb, smooth, opacity (nil, or 0..1; smooth ones only), finished }.
local M = {}
local mt = { __index = M }
local DABS_PER_FRAME = 40
local AREA_PER_FRAME = 8600

-- blend(x, y, rgb, alpha, base, k): with `base` the pixel is mixed over what lay there before the stroke, which blend
-- keeps in base[k] the first time it is asked.
function M.new(width, height, blend)
  return setmetatable({
    width = width, height = height, blend = blend, queue = {}, head = 1, tail = 0,
  }, mt)
end

function M:push(path)
  self.tail = self.tail + 1
  self.queue[self.tail] = path
end

function M:idle() return self.head > self.tail end

local function touched(dirty, x0, y0, x1, y1)
  dirty[1], dirty[2] = math.min(dirty[1], x0), math.min(dirty[2], y0)
  dirty[3], dirty[4] = math.max(dirty[3], x1 + 1), math.max(dirty[4], y1 + 1)
end

local function dab(self, path, cx, cy, dirty)
  local r = path.width / 2
  local x0, x1 = math.max(0, math.floor(cx - r - 1)), math.min(self.width - 1, math.ceil(cx + r + 1))
  local y0, y1 = math.max(0, math.floor(cy - r - 1)), math.min(self.height - 1, math.ceil(cy + r + 1))
  if x1 < x0 or y1 < y0 then return end
  for y = y0, y1 do
    for x = x0, x1 do
      local a = math.min(1, r + 0.5 - math.sqrt((x + 0.5 - cx) ^ 2 + (y + 0.5 - cy) ^ 2))
      if a > 0 then self.blend(x, y, path.rgb, a) end
    end
  end
  touched(dirty, x0, y0, x1, y1)
end

-- One straight piece of a smooth stroke, from a to b.
local function piece(self, path, a, b, dirty)
  local reach = path.width / 2 + 0.5
  local ax, ay, vx, vy = a[1], a[2], b[1] - a[1], b[2] - a[2]
  local len2 = vx * vx + vy * vy
  local y0 = math.max(0, math.floor(math.min(ay, b[2]) - reach))
  local y1 = math.min(self.height - 1, math.ceil(math.max(ay, b[2]) + reach))
  local left, right = self.width, -1
  -- cover[k]: how much of a pixel this stroke covers so far; base[k]: what lay there before it.
  path.cover, path.base = path.cover or {}, path.base or {}
  local cover, base, blend, rgb, opacity = path.cover, path.base, self.blend, path.rgb, path.opacity or 1
  local inner, outer = (reach - 1) ^ 2, reach ^ 2
  for y = y0, y1 do
    local py = y + 0.5 - ay
    -- The part of the piece near this row bounds the pixels to look at.
    local f0, f1 = 0, 1
    if vy ~= 0 then
      f0, f1 = (py - reach) / vy, (py + reach) / vy
      if f0 > f1 then f0, f1 = f1, f0 end
      f0, f1 = math.max(0, math.min(1, f0)), math.max(0, math.min(1, f1))
    end
    local xa, xb = ax + vx * f0, ax + vx * f1
    local x0 = math.max(0, math.floor(math.min(xa, xb) - reach))
    local x1 = math.min(self.width - 1, math.ceil(math.max(xa, xb) + reach))
    left, right = math.min(left, x0), math.max(right, x1)
    for x = x0, x1 do
      local k = y * self.width + x
      local seen = cover[k] or 0
      if seen < 1 then
        local px = x + 0.5 - ax
        local f = len2 == 0 and 0 or (px * vx + py * vy) / len2
        if f < 0 then f = 0 elseif f > 1 then f = 1 end
        local dx, dy = px - vx * f, py - vy * f
        local d2 = dx * dx + dy * dy
        if d2 < outer then
          local alpha = d2 <= inner and 1 or math.min(1, reach - math.sqrt(d2))
          if alpha > seen then
            cover[k] = alpha
            blend(x, y, rgb, alpha * opacity, base, k)
          end
        end
      end
    end
  end
  if right >= left and y1 >= y0 then touched(dirty, left, y0, right, y1) end
end

-- A path's points can grow while the pointer is still down. Carry a partial segment to the next frame.
function M:step()
  local dirty = { self.width, self.height, 0, 0 }
  local dabs, budget = 0, AREA_PER_FRAME
  while self.head <= self.tail and dabs < DABS_PER_FRAME do
    local path = self.queue[self.head]
    local smooth, at = path.smooth or path.opacity, path.at
    local area = (path.width + 2) ^ 2
    if smooth and at and path.points[at] then
      local a, b = path.points[at - 1], path.points[at]
      area = (path.width + 2) * (path.width + 2 + math.sqrt((b[1] - a[1]) ^ 2 + (b[2] - a[2]) ^ 2))
    end
    if area > budget and dabs > 0 then break end
    if smooth and (not at or path.points[at]) then
      piece(self, path, path.points[math.max(1, (at or 1) - 1)], path.points[at or 1], dirty)
      path.at = (at or 1) + 1
      dabs, budget = dabs + 1, budget - area
    elseif not at then
      dab(self, path, path.points[1][1], path.points[1][2], dirty)
      path.at, path.distance = 2, 0.35 * path.width
      dabs, budget = dabs + 1, budget - area
    elseif path.at > #path.points then
      if not path.finished then break end
      path.cover, path.base = nil, nil
      self.queue[self.head] = nil
      self.head = self.head + 1
    else
      local a, b = path.points[path.at - 1], path.points[path.at]
      local dx, dy = b[1] - a[1], b[2] - a[2]
      local len = math.sqrt(dx * dx + dy * dy)
      if path.distance <= len then
        local f = path.distance / len
        dab(self, path, a[1] + dx * f, a[2] + dy * f, dirty)
        path.distance = path.distance + 0.35 * path.width
        dabs, budget = dabs + 1, budget - area
      else
        path.at, path.distance = path.at + 1, path.distance - len
      end
    end
  end
  if self.head > self.tail then self.head, self.tail = 1, 0 end
  if dirty[3] <= dirty[1] then return nil end
  return dirty[1], dirty[2], dirty[3] - dirty[1], dirty[4] - dirty[2]
end

function M:clear()
  self.queue, self.head, self.tail = {}, 1, 0
end

return M

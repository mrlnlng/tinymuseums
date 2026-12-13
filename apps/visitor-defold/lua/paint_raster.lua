-- Dab spacing and feathering follow as packages/core/src/paint/replay.ts.
local M = {}
local mt = { __index = M }
local DABS_PER_FRAME = 40
local AREA_PER_FRAME = 8600
local masks = {}

local function mask(width, cx, cy)
  local fx, fy = math.floor((cx % 1) * 8 + 0.5), math.floor((cy % 1) * 8 + 0.5)
  local key = width * 100 + fx * 10 + fy
  if masks[key] then return masks[key] end
  local r = width / 2
  local out = {}
  for y = -math.ceil(r), math.ceil(r) do
    for x = -math.ceil(r), math.ceil(r) do
      local dx, dy = x + 0.5 - fx / 8, y + 0.5 - fy / 8
      local a = math.min(1, r + 0.5 - math.sqrt(dx * dx + dy * dy))
      if a > 0 then out[#out + 1] = { x, y, a } end
    end
  end
  masks[key] = out
  return out
end

function M.new(width, height, blend)
  return setmetatable({
    width = width, height = height, blend = blend, queue = {}, head = 1, tail = 0,
  }, mt)
end

function M:push(path)
  self.tail = self.tail + 1
  self.queue[self.tail] = path
end

local function dab(self, cx, cy, width, rgb, dirty)
  local ix, iy = math.floor(cx), math.floor(cy)
  for _, pixel in ipairs(mask(width, cx, cy)) do
    local x, y = ix + pixel[1], iy + pixel[2]
    if x >= 0 and x < self.width and y >= 0 and y < self.height then
      self.blend(x, y, rgb, pixel[3])
      dirty[1], dirty[2] = math.min(dirty[1], x), math.min(dirty[2], y)
      dirty[3], dirty[4] = math.max(dirty[3], x + 1), math.max(dirty[4], y + 1)
    end
  end
end

-- A path's points can grow while the pointer is still down. Carry a partial segment to the next frame.
function M:step()
  local dirty = { self.width, self.height, 0, 0 }
  local dabs, budget = 0, AREA_PER_FRAME
  while self.head <= self.tail and dabs < DABS_PER_FRAME do
    local path = self.queue[self.head]
    local area = (path.width + 2) ^ 2
    if area > budget then break end
    if not path.at then
      dab(self, path.points[1][1], path.points[1][2], path.width, path.rgb, dirty)
      path.at, path.distance = 2, 0.35 * path.width
      dabs, budget = dabs + 1, budget - area
    elseif path.at > #path.points then
      if not path.finished then break end
      self.queue[self.head] = nil
      self.head = self.head + 1
    else
      local a, b = path.points[path.at - 1], path.points[path.at]
      local dx, dy = b[1] - a[1], b[2] - a[2]
      local len = math.sqrt(dx * dx + dy * dy)
      if path.distance <= len then
        local f = path.distance / len
        dab(self, a[1] + dx * f, a[2] + dy * f, path.width, path.rgb, dirty)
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

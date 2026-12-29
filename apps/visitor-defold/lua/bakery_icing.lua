local Catalog = require "lua.bakery_catalog"
local Tuning = require "lua.bakery_tuning"

local M, Trace = {}, {}
Trace.__index = Trace

local floor, min, max, sqrt = math.floor, math.min, math.max, math.sqrt
local cell = Tuning.cell
local reach = Tuning.nozzle.wide[2]
local guides = {}

local function distance(x, y)
  return sqrt(x*x + y*y)
end

local function key(x, y)
  -- Both spatial grids fit well within this stride.
  return 128*x + y
end

local function guide_for(id)
  if guides[id] then return guides[id] end
  local motif = assert(Catalog.get(id), "unknown bakery motif")
  local guide = { samples = {}, bins = {}, counts = {} }
  for index, path in ipairs(motif.paths) do
    local offset = 0
    local count = 0
    for i = 2, #path.pts do
      local a, b = path.pts[i-1], path.pts[i]
      local dx, dy = b[1]-a[1], b[2]-a[2]
      local length = distance(dx, dy)
      while offset < length do
        local x, y = a[1]+dx*offset/length, a[2]+dy*offset/length
        local k = key(floor(x/reach), floor(y/reach))
        local bin = guide.bins[k] or {}
        guide.bins[k] = bin
        local sample = { x = x, y = y, path = index, id = #guide.samples + 1 }
        guide.samples[sample.id] = sample
        bin[#bin + 1] = sample
        count = count + 1
        offset = offset + Tuning.guide_step
      end
      offset = offset - length
    end
    guide.counts[index] = count
  end
  guides[id] = guide
  return guide
end

local function credit(d, nozzle)
  return max(0, min(1, (nozzle[2] - d) / (nozzle[2] - nozzle[1])))
end

local function reset(t)
  t:up()
  t.version = t.version + 1
  t.segments, t.cells, t.credits, t.path_credit = {}, {}, {}, {}
  t.guide_credit, t.ink_credit, t.strays, t.stroke = 0, 0, 0, 0
  t.full, t.cached = false, nil
end

function M.new(id, wide)
  local t = setmetatable({
    motif = id, wide = not not wide, guide = guide_for(id), version = -1,
    nozzle = wide and Tuning.nozzle.wide or Tuning.nozzle.plain,
  }, Trace)
  reset(t)
  return t
end

local function deposit(t, x1, y1, x2, y2, stroke)
  if t.full then return end
  local ix, iy = floor(x2/cell + 1e-9), floor(y2/cell + 1e-9)
  local k = key(ix, iy)
  if t.cells[k] then return end
  local x, y = (ix + 0.5)*cell, (iy + 0.5)*cell
  local bx, by = floor(x/reach), floor(y/reach)
  local precision = 0
  for i = bx-1, bx+1 do
    for j = by-1, by+1 do
      local bin = t.guide.bins[key(i, j)]
      if bin then
        for _, sample in ipairs(bin) do
          local q = credit(distance(x - sample.x, y - sample.y), t.nozzle)
          precision = max(precision, q)
          local delta = q - (t.credits[sample.id] or 0)
          if delta > 0 then
            t.credits[sample.id] = q
            t.guide_credit = t.guide_credit + delta
            t.path_credit[sample.path] = (t.path_credit[sample.path] or 0) + delta
          end
        end
      end
    end
  end
  if precision == 0 then
    if t.strays >= Tuning.stray_segments then return end
    t.strays = t.strays + 1
  end
  t.cells[k] = true
  t.ink_credit = t.ink_credit + precision
  t.segments[#t.segments + 1] = { x1, y1, x2, y2, stroke }
  t.full = #t.segments >= Tuning.segments
  t.cached = nil
end

local function coordinate(x)
  if type(x) ~= "number" or x ~= x then return end
  return max(-Tuning.surface, min(Tuning.surface, x))
end

function Trace:down(x, y)
  if self.piping then return end
  x, y = coordinate(x), coordinate(y)
  if not x or not y then return end
  self.piping, self.x, self.y = true, x, y
  self.stroke = self.stroke + 1
  deposit(self, x, y, x, y, self.stroke)
end

function Trace:move(x, y)
  if not self.piping or self.full then return end
  x, y = coordinate(x), coordinate(y)
  if not x or not y then return end
  local x0, y0 = self.x, self.y
  local dx, dy = x - x0, y - y0
  local steps = math.ceil(distance(dx, dy) / Tuning.pointer_step)
  for i = 1, steps do
    local px, py = x0 + dx*i/steps, y0 + dy*i/steps
    deposit(self, self.x, self.y, px, py, self.stroke)
    self.x, self.y = px, py
    if self.full then break end
  end
end

function Trace:up()
  self.piping, self.x, self.y = false, nil, nil
end

function Trace:clear()
  reset(self)
end

function Trace:export()
  local segments = {}
  for i, seg in ipairs(self.segments) do
    segments[i] = { unpack(seg, 1, 5) }
  end
  return segments
end

function Trace:import(segments)
  reset(self)
  if type(segments) ~= "table" then return end
  for i = 1, min(#segments, Tuning.segments) do
    local seg = segments[i]
    if type(seg) == "table" then
      local x1, y1 = coordinate(seg[1]), coordinate(seg[2])
      local x2, y2 = coordinate(seg[3]), coordinate(seg[4])
      local stroke = seg[5]
      if x1 and y1 and x2 and y2 and type(stroke) == "number"
        and stroke >= 1 and stroke <= 2^53 and stroke == floor(stroke) then
        self.stroke = max(self.stroke, stroke)
        deposit(self, x1, y1, x2, y2, stroke)
      end
    end
  end
end

function Trace:undo()
  local last = #self.segments
  while last > 0 and self.piping and self.segments[last][5] == self.stroke do
    last = last - 1
  end
  if last == 0 then return false end
  local removed = self.segments[last][5]
  local segments = {}
  for _, seg in ipairs(self.segments) do
    if seg[5] ~= removed then segments[#segments + 1] = seg end
  end
  local piping, x, y, stroke = self.piping, self.x, self.y, self.stroke
  self:import(segments)
  if piping then self.piping, self.x, self.y, self.stroke = piping, x, y, stroke end
  return true
end

function M.pay(tier, accuracy)
  local p = Tuning.pay[tier]
  local q = min(100, max(0, accuracy)) / 100
  return floor(p[1]*q + 0.5), floor(p[2]*q*q + 0.5)
end

function M.grade(accuracy)
  return accuracy >= 90 and "Masterpiece!" or accuracy >= 70 and "Lovely!"
    or accuracy >= 40 and "Sweet enough" or "A bit wobbly"
end

function Trace:score()
  if self.cached then return self.cached end
  local motif = Catalog.get(self.motif)
  local coverage = min(1, self.guide_credit / #self.guide.samples)
  local precision = #self.segments > 0 and min(1, self.ink_credit / #self.segments) or 0
  local accuracy = 100 * coverage * precision
  local base, tip = M.pay(motif.tier, accuracy)
  local grade = M.grade(accuracy)
  local least, ratio = nil, 0.6
  for i, count in ipairs(self.guide.counts) do
    local q = (self.path_credit[i] or 0) / count
    if q < ratio then least, ratio = motif.paths[i].name, q end
  end
  local hint = "You followed the whole design beautifully."
  if least then hint = "Try adding a little more icing along " .. least .. "."
  elseif coverage < 0.95 then hint = "Follow the dotted line a little farther."
  elseif precision < 0.95 then hint = "Keep your icing closer to the dotted line." end
  self.cached = { accuracy = accuracy, coverage = coverage, precision = precision,
    base = base, tip = tip, total = base + tip, grade = grade, hint = hint }
  return self.cached
end

function M.stars(accuracy)
  return accuracy >= 90 and 3 or accuracy >= 70 and 2 or accuracy >= 40 and 1 or 0
end

-- The part of the dotted line still to ice: its path, and that path's points from the first bare one on. Nil when
-- every path is nearly all touched; how neatly is the score's business.
function Trace:left()
  if self.left_at == #self.segments and self.left_version == self.version then return self.left_path, self.left_pts end
  self.left_at, self.left_version, self.left_path, self.left_pts = #self.segments, self.version, nil, nil
  local touched, bare = {}, {}
  for _, sample in ipairs(self.guide.samples) do
    if (self.credits[sample.id] or 0) > 0.1 then touched[sample.path] = (touched[sample.path] or 0) + 1
    else bare[sample.path] = bare[sample.path] or sample.id end
  end
  for i, count in ipairs(self.guide.counts) do
    if (touched[i] or 0) < 0.85 * count then
      local pts = {}
      for id = bare[i], #self.guide.samples do
        local sample = self.guide.samples[id]
        if sample.path ~= i then break end
        pts[#pts + 1] = { sample.x, sample.y }
      end
      self.left_path, self.left_pts = i, pts
      break
    end
  end
  return self.left_path, self.left_pts
end

function M.dashes(id, on, off)
  local motif = Catalog.get(id)
  local dashes = {}
  if not motif or on <= 0 or off <= 0 then return dashes end
  for _, path in ipairs(motif.paths) do
    local remaining, drawing = on, true
    for i = 2, #path.pts do
      local a, b = path.pts[i-1], path.pts[i]
      local dx, dy = b[1]-a[1], b[2]-a[2]
      local length = distance(dx, dy)
      local along = 0
      while along < length do
        local step = min(remaining, length - along)
        local finish = along + step
        if drawing then
          dashes[#dashes+1] = { a[1]+dx*along/length, a[2]+dy*along/length,
            a[1]+dx*finish/length, a[2]+dy*finish/length }
        end
        along, remaining = finish, remaining - step
        if remaining < 1e-8 then
          drawing = not drawing
          remaining = drawing and on or off
        end
      end
    end
  end
  return dashes
end

return M

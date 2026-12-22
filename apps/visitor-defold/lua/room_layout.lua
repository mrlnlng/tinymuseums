-- Placement geometry v2 for the personal room (the contract is .omc/handoffs/room/MODEL-V2.md §2-§7).
-- Pure numbers: where a placement stands, what it blocks, where it can slide, how big it may grow.
-- Legacy placements (no d/size/s/o) keep their old position and scale 1; only the helpers here read
-- their effective depth and footprint, so the drawing can stay exactly as it was.
local SPEC = require "lua.cozy_spec"
local C = require "lua.config"

local M = { SPEC = SPEC }
local LAYOUT = SPEC.layout
M.LAYOUT = LAYOUT
M.FLOOR_Y = SPEC.floorY
M.CEILING_Y = LAYOUT.ceilingY
M.WALL = SPEC.zones.wall
M.WALL_MIN_Y = SPEC.zones.wall.minY
M.WALL_MAX_Y = SPEC.zones.wall.maxY
M.WALL_CENTER = 2.3
M.FEET_Y = C.character.centerY - C.character.height / 2

local EPS = 1e-6
local CARPET_SINK = 0.7
local DUST_SINK = 0.35

local function clamp(v, lo, hi)
  if lo > hi then return (lo + hi) / 2 end
  return math.max(lo, math.min(hi, v))
end

local function tidy(x)
  return math.floor(x * 1000 + 0.5) / 1000
end

local function copy(p)
  local out = {}
  for key, value in pairs(p) do out[key] = value end
  return out
end

local function findById(list, id)
  for _, entry in ipairs(list or {}) do
    if entry.id == id then return entry end
  end
end

local function layoutOf(theme)
  return (theme and theme.layout) or LAYOUT
end

local function floorYOf(theme)
  return (theme and theme.floorY) or SPEC.floorY
end

local function zonesOf(theme)
  return (theme and theme.zones) or SPEC.zones
end

local function specOf(theme, p)
  if not p then return nil end
  if p.kind == "mess" then
    return theme and theme.messes and theme.messes[p.ref] or SPEC.messes[p.ref]
  end
  return theme and theme.props and theme.props[p.ref] or SPEC.props[p.ref]
end

-- depthScale(d) = backScale + (frontScale - backScale) * d / depthMax.
function M.depthScale(d)
  d = tonumber(d) or 0
  return LAYOUT.backScale + (LAYOUT.frontScale - LAYOUT.backScale) * d / LAYOUT.depthMax
end

-- The size step a prop is at (absent = 1) and the parent's depth scale for a rider.
function M.scaleOf(theme, p, placements)
  local k = (p and p.size) or 1
  if not p then return k, 1 end
  if p.zone == "top" and p.s ~= nil and placements then
    local parent = findById(placements, p.on)
    if parent then
      local _, ds = M.scaleOf(theme, parent, placements)
      return k, ds
    end
  end
  if p.zone == "floor" and p.d ~= nil then return k, M.depthScale(p.d) end
  return k, 1
end

-- Scaled picture size in world units: width, height, size step, depth scale, spec.
function M.dimensions(theme, p, placements)
  local spec = specOf(theme, p)
  if not spec then return 0, 0, 1, 1, nil end
  local k, ds = M.scaleOf(theme, p, placements)
  return spec.width * k * ds, spec.height * k * ds, k, ds, spec
end

-- The depth a floor placement counts at: its own d, or the legacy rule (rugs sink with their height).
function M.effectiveDepth(theme, p)
  if not p or p.zone ~= "floor" then return nil end
  if p.d ~= nil then return p.d end
  local spec = specOf(theme, p)
  if spec and spec.floorCovering then
    return LAYOUT.playerD + 0.7 * spec.height * ((p.size) or 1)
  end
  return 0
end

-- Floor footprint depth (world units at size 1).
function M.footDepth(theme, p)
  local spec = specOf(theme, p)
  if not spec then return 0 end
  if spec.floorCovering then return spec.height end
  if spec.footDepth ~= nil then return spec.footDepth end
  return clamp(0.3 * spec.width, 0.15, 0.5)
end

-- The world y of a placement's bottom edge. For a v2 floor thing the feet line is floorY - d; legacy
-- floor things keep the old base (rugs sink, dust sinks, the rest stand on the floor line).
function M.baseOf(theme, p, placements)
  if not p then return floorYOf(theme) end
  local _, h, _, _, spec = M.dimensions(theme, p, placements)
  if p.zone == "wall" then
    return p.y or (M.WALL_CENTER - h / 2)
  elseif p.zone == "ceiling" then
    local hang = (spec and spec.hang) or 0
    return layoutOf(theme).ceilingY - hang - h
  elseif p.zone == "top" then
    return p.y or floorYOf(theme)
  elseif p.zone == "floor" then
    if p.d ~= nil then return floorYOf(theme) - p.d end
    if spec and spec.floorCovering then return M.FEET_Y - CARPET_SINK * h end
    if p.ref == "dust" then return M.FEET_Y - DUST_SINK * h end
    return floorYOf(theme)
  end
  return floorYOf(theme)
end

-- All the surfaces in the room: { parentId, s, y, minX, maxX, clearance?, k, ds, scale, width, height }.
-- A parent's width/height/base and a clearance all scale by its size step and depth scale.
function M.surfaces(theme, placements, exclude)
  theme = theme or SPEC
  exclude = exclude or {}
  local surfaces = {}
  for _, placement in ipairs(placements or {}) do
    if placement.kind == "prop" and not exclude[placement.id] then
      local spec = specOf(theme, placement)
      if spec and spec.surfaces then
        local w, h, k, ds = M.dimensions(theme, placement, placements)
        local left = placement.x - w / 2
        local base = M.baseOf(theme, placement, placements)
        -- s counts from 0, as the server (layout.ts surfacesOf) and the web save it.
        for i, surface in ipairs(spec.surfaces) do
          local s = i - 1
          local from = placement.flip and (1 - surface.to) or surface.from
          local to = placement.flip and (1 - surface.from) or surface.to
          local entry = {
            parentId = placement.id, s = s, parent = placement,
            y = tidy(base + surface.y * h), minX = left + from * w, maxX = left + to * w,
            k = k, ds = ds, scale = k * ds, width = w, height = h,
          }
          if surface.clearance ~= nil then entry.clearance = surface.clearance * k * ds end
          surfaces[#surfaces + 1] = entry
        end
      end
    end
  end
  return surfaces
end

function M.surfaceFor(theme, placements, parentId, s, exclude)
  for _, surface in ipairs(M.surfaces(theme, placements, exclude)) do
    if surface.parentId == parentId and (s == nil or surface.s == s) then return surface end
  end
  return nil
end

-- The surface index a legacy rider with no s rests on, found by matching its saved y, as before.
function M.surfaceIndex(theme, placements, parentId, y, exclude)
  local only
  for _, surface in ipairs(M.surfaces(theme, placements, exclude)) do
    if surface.parentId == parentId then
      if math.abs(surface.y - (y or 0)) < 0.01 then return surface.s end
      only = only == nil and surface or false
    end
  end
  if only and only.parent.zone == "wall" then return only.s end
end

-- Where a rider sits on a surface: x from its o along the edge (centre if it is wider than the edge),
-- y on the edge. Returns { x, y, on, s, o }.
function M.riderPos(surface, rider, theme)
  local spec = specOf(theme or SPEC, rider)
  if not spec or not surface then return nil end
  local k = (rider and rider.size) or 1
  local hw = spec.width * k * surface.ds / 2
  local span = surface.maxX - surface.minX
  local o = rider and rider.o
  if o == nil then
    if rider and rider.x and span > 2 * hw then
      o = clamp((rider.x - (surface.minX + hw)) / (span - 2 * hw), 0, 1)
    else
      o = 0.5
    end
  end
  local x
  if span <= 2 * hw then x = (surface.minX + surface.maxX) / 2
  else x = surface.minX + hw + o * (span - 2 * hw) end
  return { x = tidy(x), y = surface.y, on = surface.parentId, s = surface.s, o = o }
end

-- The collision class: wall, ceiling, rug (floorCovering), floor, surface:<parent>:<s>, finish:<slot>, mess.
function M.classOf(theme, p, placements)
  if not p then return nil end
  if p.kind == "finish" then return "finish:" .. tostring(p.zone) end
  if p.kind == "mess" then return "mess" end
  if p.zone == "wall" then return "wall" end
  if p.zone == "ceiling" then return "ceiling" end
  if p.zone == "floor" then
    local spec = specOf(theme, p)
    return (spec and spec.floorCovering) and "rug" or "floor"
  end
  if p.zone == "top" then
    local s = p.s
    if s == nil and placements then s = M.surfaceIndex(theme, placements, p.on, p.y) end
    return "surface:" .. tostring(p.on) .. ":" .. tostring(s)
  end
  return tostring(p.zone)
end

-- The collision footprint: floor/rug has x0,x1,d0,d1; wall/ceiling/surface has x0,x1,y0,y1.
function M.footprint(theme, p, placements)
  local spec = specOf(theme, p)
  if not spec then return nil end
  local w, h, k, ds = M.dimensions(theme, p, placements)
  local class = M.classOf(theme, p, placements)
  if p.zone == "floor" then
    local d = M.effectiveDepth(theme, p)
    return { class = class, x0 = p.x - w / 2, x1 = p.x + w / 2,
      d0 = d - M.footDepth(theme, p) * k, d1 = d }
  elseif p.zone == "wall" then
    local bottom = p.y or (M.WALL_CENTER - h / 2)
    return { class = class, x0 = p.x - w / 2, x1 = p.x + w / 2, y0 = bottom, y1 = bottom + h }
  elseif p.zone == "ceiling" then
    local top = layoutOf(theme).ceilingY - (spec.hang or 0)
    return { class = class, x0 = p.x - w / 2, x1 = p.x + w / 2, y0 = top - h, y1 = top }
  elseif p.zone == "top" then
    local s = p.s
    if s == nil and placements then s = M.surfaceIndex(theme, placements, p.on, p.y) end
    local surface = M.surfaceFor(theme, placements, p.on, s)
    local pos = surface and M.riderPos(surface, p, theme) or { x = p.x, y = p.y or floorYOf(theme) }
    local hw = spec.width * k * ((surface and surface.ds) or 1) / 2
    return { class = class, x0 = pos.x - hw, x1 = pos.x + hw, y0 = pos.y, y1 = pos.y + h,
      parent = p.on, s = s }
  end
  return { class = class }
end

-- The footprint plus the drawn rectangle (floor adds its drawn y0/y1).
function M.rects(theme, p, placements)
  local rect = M.footprint(theme, p, placements)
  if not rect then return nil end
  if p.zone == "floor" then
    local _, h = M.dimensions(theme, p, placements)
    rect.y0 = M.baseOf(theme, p, placements)
    rect.y1 = rect.y0 + h
  end
  return rect
end

local function overlapSpan(a0, a1, b0, b1)
  return math.min(a1, b1) - math.max(a0, b0) > EPS
end

-- Two placements collide only if they are the same class and their footprints overlap by > 1e-6.
function M.overlaps(theme, a, b, placements)
  if not a or not b then return false end
  if a.id ~= nil and b.id ~= nil and a.id == b.id then return false end
  local ca, cb = M.classOf(theme, a, placements), M.classOf(theme, b, placements)
  if ca ~= cb then return false end
  if ca == "mess" or ca:sub(1, 7) == "finish:" then return false end
  local fa, fb = M.footprint(theme, a, placements), M.footprint(theme, b, placements)
  if not fa or not fb then return false end
  if ca == "floor" or ca == "rug" then
    return overlapSpan(fa.x0, fa.x1, fb.x0, fb.x1) and overlapSpan(fa.d0, fa.d1, fb.d0, fb.d1)
  elseif ca == "wall" then
    return overlapSpan(fa.x0, fa.x1, fb.x0, fb.x1) and overlapSpan(fa.y0, fa.y1, fb.y0, fb.y1)
  end
  return overlapSpan(fa.x0, fa.x1, fb.x0, fb.x1)
end

-- The ids of the placements p overlaps (for the red ghost and the blinking blocker).
function M.blockersAt(theme, placements, p)
  local out = {}
  for _, q in ipairs(placements or {}) do
    if q.id ~= p.id and M.overlaps(theme, p, q, placements) then out[#out + 1] = q.id end
  end
  return out
end

local function depthCandidates(start, lo, hi, step)
  start = clamp(start, lo, hi)
  local out, seen = {}, {}
  local function add(v)
    v = clamp(tidy(v), lo, hi)
    local key = string.format("%.6f", v)
    if not seen[key] then seen[key] = true; out[#out + 1] = v end
  end
  add(start)
  if step and step > 0 then
    for i = 1, math.ceil((hi - lo) / step) + 1 do
      add(start - i * step)
      add(start + i * step)
    end
  end
  return out
end

local function xCandidates(start, minX, maxX, step)
  if minX > maxX then
    local mid = tidy((minX + maxX) / 2)
    return { mid }
  end
  start = clamp(start, minX, maxX)
  local out, seen = {}, {}
  local function add(v)
    v = clamp(tidy(v), minX, maxX)
    local key = string.format("%.6f", v)
    if not seen[key] then seen[key] = true; out[#out + 1] = v end
  end
  add(start)
  if step and step > 0 then
    for i = 1, math.ceil((maxX - minX) / step) + 2 do
      add(start + i * step)
      add(start - i * step)
    end
  end
  return out
end

local function xRange(theme, p, zone, d, placements)
  local spec = specOf(theme, p)
  local band = zonesOf(theme)[zone]
  if not spec or not band then return p.x, p.x end
  local k, ds = M.scaleOf(theme, p, placements)
  if zone == "floor" then ds = (d ~= nil) and M.depthScale(d) or ds end
  local hw = spec.width * k * ds / 2
  return band.minX + hw, band.maxX - hw
end

-- Wall gaps can be narrower than the placement grid. Test the actual edges of the frames and
-- the wall, keeping the intended position when it already fits.
function M.wallLanding(theme, placements, p, maxNudge)
  local spec = specOf(theme, p)
  if not spec then return nil end
  local wall = zonesOf(theme).wall or M.WALL
  local k = p.size or 1
  local h, half = spec.height * k, spec.width * k / 2
  local minX, maxX = wall.minX + half, wall.maxX - half
  local minY, maxY = wall.minY, wall.maxY - h
  if minX > maxX + EPS or minY > maxY + EPS then return nil end

  local trial = copy(p)
  trial.x = clamp(p.x, minX, maxX)
  trial.y = clamp(p.y or (M.WALL_CENTER - h / 2), minY, maxY)
  trial.d, trial.on, trial.s, trial.o = nil, nil, nil, nil
  if #M.blockersAt(theme, placements, trial) == 0 then return trial end

  local x, y = trial.x, trial.y
  local xs, ys, obstacles = { x }, { y }, {}
  local function add(list, value, at, lo, hi)
    if value >= lo - EPS and value <= hi + EPS and math.abs(value - at) <= maxNudge + EPS then
      list[#list + 1] = clamp(value, lo, hi)
    end
  end
  for _, entry in ipairs(placements) do
    if entry.id ~= p.id and M.classOf(theme, entry, placements) == "wall" then
      local f = M.footprint(theme, entry, placements)
      if f then
        obstacles[#obstacles + 1] = f
        add(xs, f.x0 - half, x, minX, maxX)
        add(xs, f.x1 + half, x, minX, maxX)
        add(ys, f.y0 - h, y, minY, maxY)
        add(ys, f.y1, y, minY, maxY)
      end
    end
  end

  local best, distance = nil, maxNudge ^ 2 + EPS ^ 2
  for _, tx in ipairs(xs) do
    for _, ty in ipairs(ys) do
      local d = (tx - x) ^ 2 + (ty - y) ^ 2
      if d < distance then
        local free = true
        for _, f in ipairs(obstacles) do
          if overlapSpan(tx - half, tx + half, f.x0, f.x1) and overlapSpan(ty, ty + h, f.y0, f.y1) then
            free = false
            break
          end
        end
        if free then
          best, distance = copy(trial), d
          best.x, best.y = tx, ty
        end
      end
    end
  end
  return best
end

-- The closest free spot to p: x first at its drop depth, then the next depth (nearest first) and x
-- again; walls try x then y; ceilings x only; a surface slides along its edge only. A copy or nil.
function M.nearestFree(theme, placements, p)
  theme = theme or SPEC
  if not p then return nil end
  local L = layoutOf(theme)
  if p.zone == "floor" then
    local start = M.effectiveDepth(theme, p) or 0
    for _, d in ipairs(depthCandidates(start, 0, L.depthMax, L.slideStepD)) do
      local minX, maxX = xRange(theme, p, "floor", d, placements)
      for _, x in ipairs(xCandidates(p.x, minX, maxX, L.slideStepX)) do
        local trial = copy(p)
        trial.zone, trial.x, trial.d = "floor", x, d
        trial.y, trial.on, trial.s, trial.o = nil, nil, nil, nil
        if #M.blockersAt(theme, placements, trial) == 0 then return trial end
      end
    end
    return nil
  elseif p.zone == "wall" then
    local spec = specOf(theme, p)
    if not spec then return nil end
    local wall = zonesOf(theme).wall or M.WALL
    local k = p.size or 1
    local h = spec.height * k
    local startY = p.y or (M.WALL_CENTER - h / 2)
    local minX, maxX = xRange(theme, p, "wall", nil, placements)
    for _, y in ipairs(depthCandidates(startY, wall.minY, wall.maxY - h, L.slideStepY)) do
      for _, x in ipairs(xCandidates(p.x, minX, maxX, L.slideStepX)) do
        local trial = copy(p)
        trial.zone, trial.x, trial.y = "wall", x, y
        trial.d, trial.on, trial.s, trial.o = nil, nil, nil, nil
        if #M.blockersAt(theme, placements, trial) == 0 then return trial end
      end
    end
    return nil
  elseif p.zone == "ceiling" then
    local minX, maxX = xRange(theme, p, "ceiling", nil, placements)
    for _, x in ipairs(xCandidates(p.x, minX, maxX, L.slideStepX)) do
      local trial = copy(p)
      trial.zone, trial.x = "ceiling", x
      trial.y, trial.d, trial.on, trial.s, trial.o = nil, nil, nil, nil, nil
      if #M.blockersAt(theme, placements, trial) == 0 then return trial end
    end
    return nil
  elseif p.zone == "top" then
    local parent = findById(placements, p.on)
    if not parent then return nil end
    local s = p.s
    if s == nil then s = M.surfaceIndex(theme, placements, p.on, p.y) end
    local surface = M.surfaceFor(theme, placements, p.on, s)
    if not surface then return nil end
    local spec = specOf(theme, p)
    if not spec then return nil end
    local k = p.size or 1
    local hw = spec.width * k * surface.ds / 2
    local span = surface.maxX - surface.minX
    local minX, maxX
    if span <= 2 * hw then minX, maxX = (surface.minX + surface.maxX) / 2, (surface.minX + surface.maxX) / 2
    else minX, maxX = surface.minX + hw, surface.maxX - hw end
    local startX
    if p.s ~= nil and p.o ~= nil then startX = M.riderPos(surface, p, theme).x else startX = p.x end
    for _, x in ipairs(xCandidates(startX, minX, maxX, L.slideStepX)) do
      local trial = copy(p)
      local o = (span <= 2 * hw) and 0.5 or clamp((x - (surface.minX + hw)) / (span - 2 * hw), 0, 1)
      trial.zone, trial.on, trial.s, trial.o = "top", p.on, s, tidy(o)
      trial.d = nil
      local pos = M.riderPos(surface, trial, theme)
      trial.x, trial.y = pos.x, pos.y
      if #M.blockersAt(theme, placements, trial) == 0 then return trial end
    end
    return nil
  end
  return nil
end

-- The next size step (nil at either end of the layout's sizes).
function M.sizeStep(size, dir)
  local sizes = layoutOf(SPEC).sizes
  local current = size or 1
  local index
  for i, value in ipairs(sizes) do
    if math.abs(value - current) < 1e-9 then index = i end
  end
  if not index then return nil end
  return sizes[index + (dir or 0)]
end

function M.sizeStepUp(size) return M.sizeStep(size, 1) end
function M.sizeStepDown(size) return M.sizeStep(size, -1) end

-- Whether the next size step still fits: floor/ceiling bounds, a wall re-centred in its band, a rider
-- inside its edge span and clearance.
function M.canGrow(theme, placements, p, dir)
  theme = theme or SPEC
  if not p then return false end
  local nextSize = M.sizeStep(p.size, dir or 1)
  if not nextSize then return false end
  local trial = copy(p)
  trial.size = nextSize
  local L = layoutOf(theme)
  local _, h = M.dimensions(theme, trial, placements)
  if p.zone == "floor" then
    return M.baseOf(theme, trial, placements) + h <= L.ceilingY + EPS
  elseif p.zone == "top" then
    local s = p.s
    if s == nil then s = M.surfaceIndex(theme, placements, p.on, p.y) end
    local surface = M.surfaceFor(theme, placements, p.on, s)
    if not surface then return false end
    local spec = specOf(theme, p)
    local k = trial.size or 1
    local riderW = spec.width * k * surface.ds
    local riderH = spec.height * k * surface.ds
    if riderW > (surface.maxX - surface.minX) + EPS then return false end
    if surface.clearance and riderH > surface.clearance + EPS then return false end
    return surface.y + riderH <= L.ceilingY + EPS
  elseif p.zone == "wall" then
    local _, oldH = M.dimensions(theme, p, placements)
    local wall = zonesOf(theme).wall or M.WALL
    local center = M.baseOf(theme, p, placements) + oldH / 2
    local bottom = center - h / 2
    return bottom >= wall.minY - EPS and bottom + h <= wall.maxY + EPS
  elseif p.zone == "ceiling" then
    local spec = specOf(theme, p)
    local hang = (spec and spec.hang) or 0
    return L.ceilingY - hang - h >= M.WALL_MIN_Y - EPS
  end
  return false
end

return M

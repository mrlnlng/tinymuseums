-- Lua mirror of packages/core/src/paint/strokes.ts.
-- Integer-only; produces and accepts the same bytes as the TypeScript reference.
--
-- Stroke: { well = 0..119 or ERASER_WELL, brush = 0..80, opacity = nil or 1..99 (percent), t = 0..65535, points = { {x,y}, ... } }.
-- Bytes: well(1, +128 when an opacity follows) brush(1) t_lo(1) t_hi(1) [opacity(1)] varint(n) then n * (zigzag(dx) varint, zigzag(dy) varint).
-- A painting is varint(stroke count) followed by the strokes, with nothing after them.
--
-- Error convention: encode/decode functions never throw for bad input; they return
-- `nil, code` with the same codes as the TS module: too_many_points, too_many_strokes,
-- too_large, bad_varint, truncated, out_of_bounds, bad_stroke, trailing.
-- Byte strings are plain Lua strings (one char per byte).
local M = {}

M.MAX_POINTS = 512
M.MAX_STROKES = 3000
M.MAX_BYTES = 256 * 1024
M.T_MAX = 65535
M.WELL_COUNT = 120
M.ERASER_WELL = 127 -- an eraser stroke: bare canvas, no recipe
M.BRUSH_WIDTHS = { 3, 6, 12, 24 } -- brush 0..3; from 4 on the brush is its own width in px
M.MAX_BRUSH = 80

-- Bounds when no canvas is given: the whole u16 range.
M.U16_BOUNDS = { w = 65536, h = 65536 }

local U16 = M.U16_BOUNDS

local function is_int(v, lo, hi)
  return type(v) == 'number' and v == math.floor(v) and v >= lo and v <= hi
end

local function put_varint(out, n)
  while n >= 128 do
    out[#out + 1] = (n % 128) + 128
    n = math.floor(n / 128)
  end
  out[#out + 1] = n
end

-- Returns value, next_position (1-based) or nil, 'bad_varint'.
local function read_varint(bytes, pos)
  local value, mul = 0, 1
  for i = 0, 2 do
    if pos > #bytes then return nil, 'bad_varint' end
    local b = string.byte(bytes, pos)
    pos = pos + 1
    value = value + (b % 128) * mul
    if b < 128 then
      if i > 0 and b == 0 then return nil, 'bad_varint' end
      return value, pos
    end
    mul = mul * 128
  end
  return nil, 'bad_varint'
end

local function zigzag(d)
  if d >= 0 then return 2 * d end
  return -2 * d - 1
end

local function unzigzag(z)
  if z % 2 == 0 then return z / 2 end
  return -(z + 1) / 2
end

function M.brush_width(brush)
  return M.BRUSH_WIDTHS[brush + 1] or brush
end

local function valid_well(well)
  return well < M.WELL_COUNT or well == M.ERASER_WELL
end

-- Returns true, or nil, code.
local function write_stroke(out, s, bounds)
  local bw = bounds and bounds.w or U16.w
  local bh = bounds and bounds.h or U16.h
  if not is_int(s.well, 0, M.ERASER_WELL) or not valid_well(s.well)
    or not is_int(s.brush, 0, M.MAX_BRUSH)
    or not is_int(s.t, 0, M.T_MAX)
    or (s.opacity ~= nil and (s.well == M.ERASER_WELL or not is_int(s.opacity, 1, 99))) then
    return nil, 'bad_stroke'
  end
  local points = s.points
  if type(points) ~= 'table' or #points == 0 then return nil, 'bad_stroke' end
  if #points > M.MAX_POINTS then return nil, 'too_many_points' end
  out[#out + 1] = s.well + (s.opacity and 128 or 0)
  out[#out + 1] = s.brush
  out[#out + 1] = s.t % 256
  out[#out + 1] = math.floor(s.t / 256)
  if s.opacity then out[#out + 1] = s.opacity end
  put_varint(out, #points)
  local px, py = 0, 0
  for i = 1, #points do
    local p = points[i]
    local x, y = nil, nil
    if type(p) == 'table' then x, y = p[1], p[2] end
    if not is_int(x, 0, bw - 1) or not is_int(y, 0, bh - 1) then
      return nil, 'out_of_bounds'
    end
    put_varint(out, zigzag(x - px))
    put_varint(out, zigzag(y - py))
    px, py = x, y
  end
  return true
end

-- Returns stroke, next_position or nil, code.
local function read_stroke(bytes, start, bounds)
  local bw = bounds and bounds.w or U16.w
  local bh = bounds and bounds.h or U16.h
  if start + 3 > #bytes then return nil, 'truncated' end
  local well = string.byte(bytes, start)
  local brush = string.byte(bytes, start + 1)
  local t = string.byte(bytes, start + 2) + 256 * string.byte(bytes, start + 3)
  local opacity
  if well >= 128 then well, opacity = well - 128, string.byte(bytes, start + 4) or 0 end
  if not valid_well(well) or brush > M.MAX_BRUSH then return nil, 'bad_stroke' end
  if opacity and (well == M.ERASER_WELL or opacity < 1 or opacity > 99) then return nil, 'bad_stroke' end
  local n, pos = read_varint(bytes, start + (opacity and 5 or 4))
  if n == nil then return nil, pos end
  if n == 0 then return nil, 'bad_stroke' end
  if n > M.MAX_POINTS then return nil, 'too_many_points' end
  local points = {}
  local x, y = 0, 0
  for i = 1, n do
    local z
    z, pos = read_varint(bytes, pos)
    if z == nil then return nil, pos end
    x = x + unzigzag(z)
    z, pos = read_varint(bytes, pos)
    if z == nil then return nil, pos end
    y = y + unzigzag(z)
    if x < 0 or x >= bw or y < 0 or y >= bh then return nil, 'out_of_bounds' end
    points[i] = { x, y }
  end
  return { well = well, brush = brush, opacity = opacity, t = t, points = points }, pos
end

-- table.concat of byte values in bounded chunks so large encodings do not hit the
-- unpack/stack limit.
local function bytes_to_string(out)
  local parts = {}
  local i, n = 1, #out
  while i <= n do
    local j = math.min(i + 4095, n)
    local chunk = {}
    for k = i, j do chunk[#chunk + 1] = string.char(out[k]) end
    parts[#parts + 1] = table.concat(chunk)
    i = j + 1
  end
  return table.concat(parts)
end

function M.to_hex(bytes)
  local out = {}
  for i = 1, #bytes do out[i] = string.format('%02x', string.byte(bytes, i)) end
  return table.concat(out)
end

function M.from_hex(hex)
  local out = {}
  local n = math.floor(#hex / 2)
  for i = 0, n - 1 do
    out[i + 1] = tonumber(string.sub(hex, i * 2 + 1, i * 2 + 2), 16) or 0
  end
  return bytes_to_string(out)
end

function M.encode_stroke(s, bounds)
  local out = {}
  local ok, code = write_stroke(out, s, bounds)
  if not ok then return nil, code end
  return bytes_to_string(out)
end

function M.decode_stroke(bytes, bounds)
  local s, pos = read_stroke(bytes, 1, bounds)
  if s == nil then return nil, pos end
  if pos ~= #bytes + 1 then return nil, 'trailing' end
  return s
end

function M.encode_strokes(strokes, bounds)
  if #strokes > M.MAX_STROKES then return nil, 'too_many_strokes' end
  local out = {}
  put_varint(out, #strokes)
  for i = 1, #strokes do
    local ok, code = write_stroke(out, strokes[i], bounds)
    if not ok then return nil, code end
    if #out > M.MAX_BYTES then return nil, 'too_large' end
  end
  return bytes_to_string(out)
end

function M.decode_strokes(bytes, bounds)
  if #bytes > M.MAX_BYTES then return nil, 'too_large' end
  local count, pos = read_varint(bytes, 1)
  if count == nil then return nil, pos end
  if count > M.MAX_STROKES then return nil, 'too_many_strokes' end
  local strokes = {}
  for i = 1, count do
    local s
    s, pos = read_stroke(bytes, pos, bounds)
    if s == nil then return nil, pos end
    strokes[i] = s
  end
  if pos ~= #bytes + 1 then return nil, 'trailing' end
  return strokes
end

-- Tiny 32-bit LCG (Numerical Recipes constants). The product stays below 2^53, so
-- the double arithmetic is exact and the modulo reproduces JS Math.imul + >>> 0.
function M.lcg(seed)
  local state = seed % 4294967296
  if state < 0 then state = state + 4294967296 end
  return function()
    state = (state * 1664525 + 1013904223) % 4294967296
    return state
  end
end

function M.isqrt(n)
  local r = math.floor(math.sqrt(n))
  while r * r > n do r = r - 1 end
  while (r + 1) * (r + 1) <= n do r = r + 1 end
  return r
end

return M

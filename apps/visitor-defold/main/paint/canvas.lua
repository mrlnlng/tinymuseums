-- A canvas-sized texture with sub-rectangle writes. The easel GUI maps the atlas to its canvas node.
local Raster = require "lua.paint_raster"
local Strokes = require "lua.paint_strokes"
local Paint = require "lua.paint_state"

local M = {}
local mt = { __index = M }
local RGBA = hash("rgba")
local STEP_SECONDS = 0.006 -- how long one frame may spend painting
local MARKS = 6 -- pictures kept from before the latest strokes, so taking one back is instant
local function allocate(n)
  return buffer.create(n, { { name = RGBA, type = buffer.VALUE_TYPE_UINT8, count = 4 } })
end

function M.new(w, h)
  local buf = allocate(w * h)
  local self = setmetatable({ w = w, h = h, buf = buf, pixels = buffer.get_stream(buf, RGBA) }, mt)
  for i = 1, w * h * 4 do self.pixels[i] = 255 end
  self.path = "/paint/easel-canvas.texturec"
  self.texture = resource.create_texture(self.path, {
    width = w, height = h, type = graphics.TEXTURE_TYPE_2D, format = graphics.TEXTURE_FORMAT_RGBA,
  }, buf)
  self.atlas = resource.create_atlas("/paint/easel-canvas.texturesetc", {
    texture = self.texture,
    animations = { { id = "canvas", width = w, height = h, frames = { 1 } } },
    geometries = { { id = "canvas", width = w, height = h, pivot_x = 0.5, pivot_y = 0.5,
      vertices = { 0, 0, 0, h, w, h, w, 0 }, uvs = { 0, 0, 0, h, w, h, w, 0 }, indices = { 0, 1, 2, 0, 2, 3 } } },
  })
  self.marks, self.spare = {}, {}
  self.raster = Raster.new(w, h, function(x, y, rgb, alpha, base, k)
    local i = (y * w + x) * 4
    local pixels = self.pixels
    if alpha == 1 then
      pixels[i + 1], pixels[i + 2], pixels[i + 3] = rgb[1], rgb[2], rgb[3]
      return
    end
    local r, g, b
    local under = base and base[k]
    if under then
      r, g, b = math.floor(under / 65536), math.floor(under / 256) % 256, under % 256
    else
      r, g, b = pixels[i + 1], pixels[i + 2], pixels[i + 3]
      if base then base[k] = r * 65536 + g * 256 + b end
    end
    pixels[i + 1] = math.floor(r + (rgb[1] - r) * alpha + 0.5)
    pixels[i + 2] = math.floor(g + (rgb[2] - g) * alpha + 0.5)
    pixels[i + 3] = math.floor(b + (rgb[3] - b) * alpha + 0.5)
  end)
  return self
end

function M:upload(x, y, w, h)
  local buf = self.buf
  if w ~= self.w or h ~= self.h then
    local n = w * h
    if n ~= self.scratch_size then self.scratch, self.scratch_size = allocate(n), n end
    buf = self.scratch
    local dst = buffer.get_stream(buf, RGBA)
    for row = 0, h - 1 do
      buffer.copy_stream(dst, row * w * 4, self.pixels, ((y + row) * self.w + x) * 4, w * 4)
    end
  end
  resource.set_texture(self.path, { width = w, height = h, type = graphics.TEXTURE_TYPE_2D,
    format = graphics.TEXTURE_FORMAT_RGBA, x = x, y = y }, buf)
end

function M:step()
  local start = socket.gettime()
  local x0, y0, x1, y1
  repeat
    local x, y, w, h = self.raster:step()
    if not x then break end
    x0, y0 = math.min(x0 or x, x), math.min(y0 or y, y)
    x1, y1 = math.max(x1 or 0, x + w), math.max(y1 or 0, y + h)
  until socket.gettime() - start > STEP_SECONDS
  if x0 then self:upload(x0, y0, x1 - x0, y1 - y0) end
end

-- Keep the picture as it is with `count` strokes on it. Not while older strokes are still being drawn.
function M:mark(count)
  while #self.marks > 0 and self.marks[#self.marks].count >= count do
    self.spare[#self.spare + 1] = table.remove(self.marks)
  end
  if not self.raster:idle() then return end
  if #self.marks == MARKS then self.spare[#self.spare + 1] = table.remove(self.marks, 1) end
  local mark = table.remove(self.spare)
  if not mark then
    mark = { buf = allocate(self.w * self.h) }
    mark.pixels = buffer.get_stream(mark.buf, RGBA)
  end
  mark.count = count
  buffer.copy_stream(mark.pixels, 0, self.pixels, 0, self.w * self.h * 4)
  self.marks[#self.marks + 1] = mark
end

-- Back to the picture of these entries, which are the ones drawn so far less the last few.
function M:rewind(entries)
  for _, mark in ipairs(self.marks) do
    if mark.count == #entries then
      self.raster:clear()
      buffer.copy_stream(self.pixels, 0, mark.pixels, 0, self.w * self.h * 4)
      self:upload(0, 0, self.w, self.h)
      return
    end
  end
  self:reset(entries)
end

function M:reset(entries)
  self.raster:clear()
  while #self.marks > 0 do self.spare[#self.spare + 1] = table.remove(self.marks) end
  for i = 1, self.w * self.h * 4 do self.pixels[i] = 255 end
  self:upload(0, 0, self.w, self.h)
  for _, entry in ipairs(entries) do
    local stroke = entry.stroke
    self.raster:push({
      points = stroke.points, width = Strokes.brush_width(stroke.brush), rgb = Paint.color(entry),
      smooth = stroke.brush >= #Strokes.BRUSH_WIDTHS, opacity = stroke.opacity and stroke.opacity / 100, finished = true,
    })
  end
end

function M:release()
  resource.release(self.atlas)
  resource.release(self.texture)
end

return M

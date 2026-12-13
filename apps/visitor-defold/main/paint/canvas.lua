-- A canvas-sized texture with sub-rectangle writes. The easel GUI maps the atlas to its canvas node.
local Raster = require "lua.paint_raster"
local Strokes = require "lua.paint_strokes"
local Paint = require "lua.paint_state"

local M = {}
local mt = { __index = M }
local RGBA = hash("rgba")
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
  self.raster = Raster.new(w, h, function(x, y, rgb, alpha)
    local i = (y * w + x) * 4
    local pixels = self.pixels
    for c = 1, 3 do pixels[i + c] = math.floor(pixels[i + c] + (rgb[c] - pixels[i + c]) * alpha + 0.5) end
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
  local x, y, w, h = self.raster:step()
  if x then self:upload(x, y, w, h) end
end

function M:reset(entries)
  self.raster:clear()
  for i = 1, self.w * self.h * 4 do self.pixels[i] = 255 end
  self:upload(0, 0, self.w, self.h)
  for _, entry in ipairs(entries) do
    local stroke = entry.stroke
    self.raster:push({
      points = stroke.points, width = Strokes.BRUSH_WIDTHS[stroke.brush + 1], rgb = Paint.color(entry), finished = true,
    })
  end
end

function M:release()
  resource.release(self.atlas)
  resource.release(self.texture)
end

return M

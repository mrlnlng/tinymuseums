-- A small picture of a painting drawn from its strokes, for a painting the server has not drawn yet: one still on an
-- easel, or signed a moment ago. Pure Lua; main/paint/thumbs.lua turns it into a texture.
local Strokes = require "lua.paint_strokes"
local Raster = require "lua.paint_raster"
local Paint = require "lua.paint_state"
local Photo = require "lua.pondphoto"

local M = {}
local mt = { __index = M }
M.W = 240

-- reply: GET /api/paint/paintings/<id>. Nil when it holds no painting this version can draw.
function M.new(reply)
  local painting = type(reply) == "table" and reply.painting
  local canvas = type(painting) == "table" and Paint.CANVASES[painting.canvasId]
  if not canvas then return nil end
  local entries = {}
  for _, batch in ipairs(reply.batches or {}) do
    local recipes = batch.recipes or {}
    for _, stroke in ipairs(Strokes.decode_strokes(Photo.base64_decode(batch.data) or "", canvas) or {}) do
      local recipe = recipes[tostring(stroke.well)] or recipes[stroke.well]
      if recipe or stroke.well == Strokes.ERASER_WELL then entries[#entries + 1] = { stroke = stroke, recipe = recipe } end
    end
  end
  return M.of(canvas, entries)
end

-- entries: the strokes as lua/paint_state.lua keeps them.
function M.of(canvas, entries)
  local k = math.min(1, M.W / canvas.w)
  local w, h = math.floor(canvas.w * k + 0.5), math.floor(canvas.h * k + 0.5)
  local px = {}
  for i = 1, w * h * 3 do px[i] = 255 end
  local self = setmetatable({ w = w, h = h, px = px }, mt)
  self.raster = Raster.new(w, h, function(x, y, rgb, alpha, base, key)
    local i = (y * w + x) * 3
    local under = base and base[key]
    if base and not under then
      under = { px[i + 1], px[i + 2], px[i + 3] }
      base[key] = under
    end
    for c = 1, 3 do
      local from = under and under[c] or px[i + c]
      px[i + c] = math.floor(from + (rgb[c] - from) * alpha + 0.5)
    end
  end)
  for _, entry in ipairs(entries) do
    local stroke, points = entry.stroke, {}
    for i, p in ipairs(stroke.points) do points[i] = { p[1] * k, p[2] * k } end
    self.raster:push({ points = points, width = math.max(1, Strokes.brush_width(stroke.brush) * k),
      rgb = Paint.color(entry), smooth = true, opacity = stroke.opacity and stroke.opacity / 100, finished = true })
  end
  return self
end

-- Draws until spent() says the frame is used up. True once the picture is whole.
function M:step(spent)
  while not self.raster:idle() do
    self.raster:step()
    if spent() then break end
  end
  return self.raster:idle()
end

-- The pixels as an RGB string, top row first (gui.new_texture's flip argument takes care of the rest).
function M:bytes()
  local parts, px, char = {}, self.px, string.char
  for i = 1, #px, 96 do parts[#parts + 1] = char(unpack(px, i, math.min(i + 95, #px))) end
  return table.concat(parts)
end

return M

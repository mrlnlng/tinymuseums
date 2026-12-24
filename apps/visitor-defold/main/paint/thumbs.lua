-- Pictures of paintings as gui textures, by painting id: the server's small picture of a finished one, or one drawn here
-- from the strokes while there is none. Only what a screen asks for is fetched, one painting at a time.
local Sketch = require "lua.paint_thumbs"

local M = {}
local mt = { __index = M }
local STEP_SECONDS = 0.006
local KEEP = 48

-- json(path, done(status, body)); image(path, done(status, bytes)) or nil without a server; changed() asks for a redraw.
-- prefix: set when one gui holds two of these, so their texture names differ.
function M.new(json, image, changed, prefix)
  return setmetatable({ json = json, image = image, changed = changed, prefix = prefix or "painting", pictures = {}, queue = {}, count = 0, life = 0 }, mt)
end

-- The texture's name once it is there. version: another one means the painting has changed since. finished: the
-- server may have a picture of it.
function M:texture(id, version, finished)
  local p = self.pictures[id]
  if not p or p.version ~= version then
    local old = p and (p.name and p or p.old)
    p = { id = id, version = version, finished = finished, old = old }
    self.pictures[id] = p
    self.queue[#self.queue + 1] = p
  end
  self.count = self.count + 1
  p.used = self.count
  return p.name or p.old and p.old.name
end

local function drop(p)
  if p.name then gui.delete_texture(p.name); p.name = nil end
  if p.old then drop(p.old); p.old = nil end
end

function M:settle(p, w, h, kind, pixels, flip)
  self.serial = (self.serial or 0) + 1
  local name = self.prefix .. "-" .. p.id .. "-" .. self.serial
  if self.pictures[p.id] == p and gui.new_texture(name, w, h, kind, pixels, flip) then
    if p.old then drop(p.old); p.old = nil end
    p.name = name
    local n, oldest = 0, nil
    for _, q in pairs(self.pictures) do
      if q.name then
        n = n + 1
        if q ~= p and (not oldest or q.used < oldest.used) then oldest = q end
      end
    end
    if n > KEEP and oldest then drop(oldest); self.pictures[oldest.id] = nil end
    self.changed()
  end
end

local function strokes(self, p)
  local life = self.life
  self.json("/api/paint/paintings/" .. p.id, function(status, body)
    if life ~= self.life then return end
    self.asking = nil
    self.drawing = status == 200 and Sketch.new(body) or nil
    self.drawing_for = p
  end)
end

local function start(self, p)
  self.asking = p
  if not (p.finished and self.image) then return strokes(self, p) end
  local life = self.life
  self.image("/api/art/" .. p.id .. "/image?thumb", function(status, bytes)
    if life ~= self.life then return end
    local ok, img
    if status == 200 then ok, img = pcall(image.load, bytes or "", { premultiply_alpha = true }) end
    if not (ok and img) then return strokes(self, p) end
    self.asking = nil
    self:settle(p, img.width, img.height, img.type, img.buffer, false)
  end)
end

function M:update()
  if self.drawing then
    local from = socket.gettime()
    if not self.drawing:step(function() return socket.gettime() - from > STEP_SECONDS end) then return end
    local d = self.drawing
    self.drawing = nil
    self:settle(self.drawing_for, d.w, d.h, "rgb", d:bytes(), false)
  elseif not self.asking then
    local p = table.remove(self.queue, 1)
    if p and self.pictures[p.id] == p then start(self, p) end
  end
end

function M:clear()
  self.life = self.life + 1
  for _, p in pairs(self.pictures) do drop(p) end
  self.pictures, self.queue, self.asking, self.drawing = {}, {}, nil, nil
end

return M

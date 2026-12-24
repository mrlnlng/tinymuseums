-- The room's easel and its hung canvases. Wall coordinates are in world units.
local Camera = require "lua.camera"
local Screen = require "lua.screen"
local Art = require "lua.art"
local Session = require "main.session"
local Demo = require "lua.demo_room"
local Room = require "lua.room"
local Layout = require "lua.room_layout"
local Overlays = require "lua.overlays"
local M = {}
local EASEL = "bootstrap:/easel#easel"
local W, H = 1.2, 0.9
local ART_Z = 0.06

local function color(r, g, b)
  return vmath.vector4(r / 255, g / 255, b / 255, 1)
end

local function art_id(p)
  return p.kind == "painting" and p.ref:match("^art:(.+)$")
end

local function unlocked(self)
  if not self.can_edit or Session.in_demo then return false end
  if self.paint_hook then return true end
  for _, id in ipairs(Session.letters and Session.letters.opened or {}) do
    if id == 9 then return true end
  end
  return false
end

-- Everyone's one easel stands in its corner.
local function make_easel(self)
  local starter = Room.finish_in(self.arrangement, "wallpaper") == "wallpaper-starter-cream"
  local x = starter and 8.35 or 4.75
  local h = 1.95
  local w = h * 337 / 470
  local y = Layout.FLOOR_Y + h / 2
  local id = self.spawn("prop-easel", x, y, 0.30, w, h, false)
  if Session.hooks then print(("TM_EASEL_WORLD %.2f %.2f"):format(x, 1.1)) end
  return { x = x, y = y, w = w, h = h, id = id }
end

local function release_picture(v)
  if v.atlas then resource.release(v.atlas); resource.release(v.texture) end
  if v.paper and go.exists(v.paper) then go.delete(v.paper) end
  if v.frame and go.exists(v.frame) then go.delete(v.frame) end
end

local function fetch(self, v)
  local path = "api/art/" .. v.id .. "/image"
  local gen = Session.gen
  v.loading = true
  self.net:request({ path = path, retry = false, done = function(result)
    if gen ~= Session.gen or self.paintings[v.id] ~= v then return end
    v.loading = false
    if result.status ~= 200 then v.retry = 3; return end
    local im = image.load_buffer(result.body, { flip_vertically = true, premultiply_alpha = true })
    if not im then v.retry = 6; return end
    self.paint_tex_id = (self.paint_tex_id or 0) + 1
    local path = "/paint/room-" .. gen .. "-" .. self.paint_tex_id .. ".texturec"
    local fmt = im.type == image.TYPE_RGB and graphics.TEXTURE_FORMAT_RGB or graphics.TEXTURE_FORMAT_RGBA
    local id = resource.create_texture(path, {
      width = im.width, height = im.height, type = graphics.TEXTURE_TYPE_2D, format = fmt,
    }, im.buffer)
    local atlas = resource.create_atlas(path:gsub("texturec$", "texturesetc"), Art.atlas("art", id, im.width, im.height))
    v.texture, v.atlas = id, atlas
    local sprite_url = msg.url(nil, v.paper, "sprite")
    go.set(sprite_url, "image", atlas)
    sprite.play_flipbook(sprite_url, "art")
  end })
end

function M.sync(self)
  self.paintings = self.paintings or {}
  local seen = {}
  for _, p in ipairs(self.arrangement or {}) do
    local id = art_id(p)
    if id then
      seen[id] = true
      local cy = (p.y or 2) + H / 2
      local v = self.paintings[id]
      if not v then
        v = {
          id = id, x = p.x, y = cy, w = W, h = H, retry = 0, title = p.title, painter = p.painterName,
          frame = self.spawn("white", p.x, cy, ART_Z, W + 0.11, H + 0.11, false, color(143, 88, 46)),
          paper = self.spawn("white", p.x, cy, ART_Z + 0.001, W, H, false, color(247, 233, 203)),
        }
        self.paintings[id] = v
      else
        v.x, v.y = p.x, cy
        v.title, v.painter = p.title, p.painterName
        go.set_position(vmath.vector3(p.x, cy, ART_Z), v.frame)
        go.set_position(vmath.vector3(p.x, cy, ART_Z + 0.001), v.paper)
      end
    end
  end
  for id, v in pairs(self.paintings) do
    if not seen[id] then self.paintings[id] = nil; release_picture(v) end
  end
end

-- Walks the owner over to a painting on their wall.
function M.show(self, id)
  local v = self.paintings and self.paintings[id]
  if not v then return end
  local x = math.max(self.min_x or 0, math.min(self.max_x or self.width, v.x))
  self.t:hold(x, true)
  self.paint_walk_to = x
end

function M.update(self, dt)
  if not self.ready then return end
  local walk, t = self.paint_walk_to, self.t
  if walk and (t.held_at ~= walk or math.abs(t.x - walk) < 0.05 or t:key_input() ~= 0 or t.dragging) then
    if t.held_at == walk then t:hold(nil) end
    self.paint_walk_to = nil
  end
  local errand = Session.paint_errand
  if errand and self.can_edit and not Session.in_demo and not Overlays.any() then
    Session.paint_errand = nil
    if socket.gettime() - errand.at < 60 then
      if errand.hang then msg.post(EASEL, "hang_here", { id = errand.hang }) else M.show(self, errand.show) end
    end
  end
  if not self.paint_easel and (unlocked(self) or (self.can_edit and Session.in_demo and Demo.paint_ready)) then
    self.paint_easel = make_easel(self)
  end
  if Session.hooks and html5 and self.paint_easel and self.cam then
    local s = Screen.live()
    local ww, wh = window.get_size()
    local ppu = s.css_h / Camera.frustum_height(ww, wh)
    local x = s.css_w / 2 + (self.paint_easel.x - self.cam.cx) * ppu
    local y = s.css_h / 2 - (1.14 - self.cam.cy) * ppu
    local key = ("%.1f,%.1f"):format(x, y)
    if self.paint_easel_probe ~= key then
      self.paint_easel_probe = key
      html5.run(("window.__tmRoomEasel={x:%f,y:%f}"):format(x, y))
    end
  end
  for _, v in pairs(self.paintings or {}) do
    if not v.texture and not v.loading then
      v.retry = math.max(0, v.retry - dt)
      if v.retry == 0 then fetch(self, v) end
    end
  end
end

function M.refresh(self)
  self.net:request({ path = "api/bootstrap?room=" .. self.view.slug, done = function(r)
    if r.status ~= 200 or self.decor then return end
    local ok, body = pcall(json.decode, r.body or "")
    if ok and body.room and body.room.placements then
      self.view.placements = body.room.placements
      self.arrangement = Room.kept(body.room.placements)
      self.redraw()
    end
  end })
end

-- The painting's rect as fractions of the screen, so the card can place itself in any layout.
local function screen_rect(self, v)
  if not self.cam then return nil end
  local s = Screen.live()
  local ww, wh = window.get_size()
  local ppu = s.css_h / Camera.frustum_height(ww, wh)
  local cx = s.css_w / 2 + (v.x - self.cam.cx) * ppu
  local cy = s.css_h / 2 - (v.y - self.cam.cy) * ppu
  local w, h = v.w * ppu, v.h * ppu
  return { fx = (cx - w / 2) / s.css_w, fy = (cy - h / 2) / s.css_h, fw = w / s.css_w, fh = h / s.css_h }
end

local function inside(v, x, y)
  return math.abs(x - v.x) <= v.w / 2 and math.abs(y - v.y) <= v.h / 2
end

function M.open(self)
  if not self.can_edit or not (self.net.member or Session.in_demo) then return end
  msg.post(EASEL, "open", { memberId = self.net.member or "practice", practice = Session.in_demo })
end

function M.tap(self, x, y)
  if self.choose_paint_wall then
    if x > 0.9 and x < self.width - 0.9 and y >= 0.25 + H / 2 and y <= 3.8 - H / 2 then
      self.choose_paint_wall = nil
      msg.post(EASEL, "wall_chosen", { x = x, y = y - H / 2 })
    end
    return true
  end
  if self.paint_easel and inside(self.paint_easel, x, y) then M.open(self); return true end
  for _, v in pairs(self.paintings or {}) do
    if inside(v, x, y) then
      if self.can_edit then
        msg.post(EASEL, "open", { memberId = self.net.member, painting = v.id })
      elseif Session.art_report_ready then
        local r = screen_rect(self, v) or {}
        msg.post("bootstrap:/artcard#artcard", "open", {
          id = v.id, title = v.title, painter = v.painter, fx = r.fx, fy = r.fy, fw = r.fw, fh = r.fh,
        })
      end
      return true
    end
  end
  return false
end

function M.release(self)
  for _, v in pairs(self.paintings or {}) do release_picture(v) end
end

return M

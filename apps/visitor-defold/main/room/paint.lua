-- The room's easel and its hung canvases. Wall coordinates are in world units.
local Camera = require "lua.camera"
local Screen = require "lua.screen"
local Art = require "lua.art"
local Session = require "main.session"
local Demo = require "lua.demo_room"
local DemoPaint = require "lua.demo_paint"
local Decorate = require "lua.decorate"
local Room = require "lua.room"
local Layout = require "lua.room_layout"
local Overlays = require "lua.overlays"
local Sketch = require "lua.paint_thumbs"
local State = require "lua.paint_state"
local M = {}
local EASEL = "bootstrap:/easel#easel"
local AUDIO = "bootstrap:/audio#audio"
local W, H = 1.2, 0.9
-- The wooden frame My Studio and the close look draw (main/paint/my_studio.lua framed), in the same proportions.
local FRAME_W, FRAME_H = W + 0.11, (W + 0.11) * 204 / 236
local ART_W, ART_H = FRAME_W * 0.868, FRAME_H * 0.802
local ART_Z = 0.06
local GHOST_Z = Room.CHARACTER_Z + 0.02
local STEP_SECONDS = 0.004

local function color(r, g, b, a)
  return vmath.vector4(r / 255, g / 255, b / 255, a or 1)
end
local PAPER, EDGE = color(247, 233, 203), color(107, 32, 56)
local GOLD, ROSE = color(233, 196, 106), color(201, 127, 136)

local function probe(line)
  if html5 then html5.run("console.log(" .. string.format("%q", line) .. ")") else print(line) end
end

local function art_id(p)
  return p.kind == "painting" and p.ref:match("^art:(.+)$")
end

function M.has_easel(self)
  if not self.can_edit then return false end
  if Session.in_demo then return Demo.paint_ready end
  if self.paint_hook then return true end
  for _, id in ipairs(Session.letters and Session.letters.opened or {}) do
    if id == 9 then return true end
  end
  return false
end

-- Pictures of paintings, by painting id: the server's, or one drawn here from the strokes while there is none (still on
-- the easel, or signed a moment ago). Each is worn by a few sprites.
local function picture(self, id, finished, version)
  self.pics = self.pics or {}
  local pic = self.pics[id]
  if not pic then
    pic = { id = id, wearers = {}, wait = 0, tries = 0 }
    self.pics[id] = pic
  end
  if pic.finished ~= finished or pic.version ~= version then
    pic.finished, pic.version, pic.done, pic.wait, pic.tries = finished, version, false, 0, 0
  end
  return pic
end

local function dress(pic, sprite_id)
  if not pic.atlas or not go.exists(sprite_id) then return end
  local url = msg.url(nil, sprite_id, "sprite")
  go.set(url, "image", pic.atlas)
  sprite.play_flipbook(url, "white")
  local alpha = go.get(url, "tint.w")
  go.set(url, "tint", vmath.vector4(1, 1, 1, alpha))
end

local function wear(pic, sprite_id)
  pic.wearers[sprite_id] = true
  dress(pic, sprite_id)
end

local function free_texture(pic)
  if pic.atlas then resource.release(pic.atlas); resource.release(pic.texture) end
  pic.atlas, pic.texture = nil, nil
end

local function settle(self, pic, w, h, format, pixels)
  self.paint_tex_id = (self.paint_tex_id or 0) + 1
  local path = "/paint/room-" .. Session.gen .. "-" .. self.paint_tex_id .. ".texturec"
  local old = { atlas = pic.atlas, texture = pic.texture }
  pic.texture = resource.create_texture(path, { width = w, height = h, type = graphics.TEXTURE_TYPE_2D, format = format }, pixels)
  pic.atlas = resource.create_atlas(path:gsub("texturec$", "texturesetc"), Art.atlas("white", pic.texture, w, h)) -- setting the image replays the sprite's "white"
  for id in pairs(pic.wearers) do
    if go.exists(id) then dress(pic, id) else pic.wearers[id] = nil end
  end
  free_texture(old)
  if Session.hooks then probe(("TM_ROOM_ART %s %s %dx%d"):format(pic.id, pic.done and "picture" or "sketch", w, h)) end
end

local function ask(self, path, done)
  if Session.in_demo then
    local state = Session.demo_state
    if not state then return done(404) end
    return done(DemoPaint.handle(state.paint, "GET", path))
  end
  self.net:request({ path = path:sub(2), retry = false, done = function(r)
    local ok, body = pcall(json.decode, r.body or "")
    done(r.status, ok and body or nil)
  end })
end

local function sketch(self, pic)
  local mine = State.current
  if mine and mine.id == pic.id and mine.canvas then
    self.sketching = { pic = pic, version = pic.version, work = Sketch.of(mine.canvas, mine.entries) }
    return
  end
  local gen, version = Session.gen, pic.version
  pic.loading = true
  ask(self, "/api/paint/paintings/" .. pic.id, function(status, body)
    if gen ~= Session.gen then return end
    pic.loading = false
    local work = status == 200 and Sketch.new(body)
    if work and version == pic.version then self.sketching = { pic = pic, version = version, work = work } end
  end)
end

local function fetch(self, pic)
  pic.tries = pic.tries + 1
  pic.wait = math.min(60, 3 * 2 ^ (pic.tries - 1))
  if not pic.finished then return sketch(self, pic) end
  local gen = Session.gen
  pic.loading = true
  self.net:request({ path = "api/art/" .. pic.id .. "/image", retry = false, done = function(result)
    if gen ~= Session.gen then return end
    pic.loading = false
    if self.pics[pic.id] ~= pic then return end
    local im = result.status == 200 and image.load_buffer(result.body, { flip_vertically = true, premultiply_alpha = true })
    if im then
      pic.done = true
      settle(self, pic, im.width, im.height, im.type == image.TYPE_RGB and graphics.TEXTURE_FORMAT_RGB or graphics.TEXTURE_FORMAT_RGBA, im.buffer)
    elseif self.can_edit and not pic.atlas then
      sketch(self, pic)
    end
  end })
end

local function step_pictures(self, dt)
  local job = self.sketching
  if job then
    if self.pics[job.pic.id] ~= job.pic or job.version ~= job.pic.version or (job.pic.finished and job.pic.done) then
      self.sketching = nil
      return
    end
    local from = socket.gettime()
    if not job.work:step(function() return socket.gettime() - from > STEP_SECONDS end) then return end
    self.sketching = nil
    local w, h, px = job.work.w, job.work.h, job.work.px
    local buf = buffer.create(w * h, { { name = hash("rgb"), type = buffer.VALUE_TYPE_UINT8, count = 3 } })
    local out = buffer.get_stream(buf, hash("rgb"))
    for y = 0, h - 1 do
      local to, src = (h - 1 - y) * w * 3, y * w * 3
      for i = 1, w * 3 do out[to + i] = px[src + i] end
    end
    settle(self, job.pic, w, h, graphics.TEXTURE_FORMAT_RGB, buf)
    if not job.pic.finished then job.pic.done = true end
    return
  end
  for _, pic in pairs(self.pics or {}) do
    if not pic.done and not pic.loading then
      pic.wait = math.max(0, pic.wait - dt)
      if pic.wait == 0 then return fetch(self, pic) end
    end
  end
end

local function take_down(v)
  if v.paper and go.exists(v.paper) then go.delete(v.paper) end
  if v.frame and go.exists(v.frame) then go.delete(v.frame) end
end

-- The painting on the easel: the one last opened, or the newest one started.
local function easel_painting(self)
  local mine = State.current
  if mine and mine.id and mine.canvas then
    return mine.id, #mine.entries .. tostring(mine.entries[#mine.entries])
  end
  local view = mine and mine.view and mine.view.active and mine.view or self.easel_view
  if view then
    local p = view.active and view.active[1]
    return p and p.id, p and tostring(p.strokeCount)
  end
  if not self.asked_easel then
    self.asked_easel = true
    local gen = Session.gen
    ask(self, "/api/paint", function(status, body)
      if gen == Session.gen and status == 200 then self.easel_view = body end
    end)
  end
end

-- The canvas stands on the easel's ledge. it: the easel as drawn; z: in front of it.
local LEDGE, CANVAS_W, EDGE_W = 0.232, 0.84, 0.026
function M.pose_canvas(self, it, z)
  local v = self.easel_canvas
  if not v then return end
  local w = it.w * CANVAS_W
  local h = w * 0.75
  local y = it.y - it.h / 2 + it.h * LEDGE + h / 2 + EDGE_W
  for id, box in pairs({ [v.frame] = { z, EDGE_W * 2 }, [v.paper] = { z + 0.0001, 0 } }) do
    go.set_position(vmath.vector3(it.x, y, box[1]), id)
    go.set(msg.url(nil, id, "sprite"), "size", vmath.vector3(w + box[2], h + box[2], 0))
  end
end

function M.easel_home(self)
  local e = self.paint_easel
  if e then M.pose_canvas(self, e, e.z + 0.0001) end
end

local function sync_easel(self)
  self.paint_easel = nil
  if M.has_easel(self) then
    for _, it in ipairs(self.items or {}) do
      if it.placement and it.placement.ref == Decorate.EASEL then self.paint_easel = it end
    end
  end
  local id, version
  if self.paint_easel then id, version = easel_painting(self) end
  local v = self.easel_canvas
  if v and v.id ~= id then take_down(v); self.easel_canvas, v = nil, nil end
  if not id then return end
  if not v then
    v = { id = id, frame = self.spawn("white", 0, 0, 0, 1, 1, false, EDGE), paper = self.spawn("white", 0, 0, 0, 1, 1, false, color(255, 255, 255)) }
    self.easel_canvas = v
    wear(picture(self, id, false, version), v.paper)
  end
  picture(self, id, false, version)
  M.easel_home(self)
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
          id = id, w = W, h = H,
          paper = self.spawn("white", p.x, cy, ART_Z, ART_W, ART_H, false, PAPER),
          frame = self.spawn("wood-frame", p.x, cy, ART_Z + 0.001, FRAME_W, FRAME_H, false),
        }
        self.paintings[id] = v
        wear(picture(self, id, true), v.paper)
      end
      v.x, v.y, v.title, v.painter = p.x, cy, p.title, p.painterName
      go.set_position(vmath.vector3(p.x, cy, ART_Z + 0.001), v.frame)
      go.set_position(vmath.vector3(p.x, cy, ART_Z), v.paper)
    end
  end
  for id, v in pairs(self.paintings) do
    if not seen[id] then self.paintings[id] = nil; take_down(v) end
  end
  sync_easel(self)
  local chosen = self.choose_paint_wall
  for id, pic in pairs(self.pics or {}) do
    if not seen[id] and not (self.easel_canvas and self.easel_canvas.id == id) and not (chosen and chosen.id == id) then
      self.pics[id] = nil
      free_texture(pic)
    end
  end
end

-- Choosing where a painting goes: it hangs in the air under the pointer, gold where it can go, rose where it cannot.

-- Where the painting would hang for a pointer at x, y, and whether the server would take it there
-- (packages/core/src/domain/paint-wall.ts hangOnWall).
local function landing(self, x, y)
  local theme = Decorate.sizedTheme(Decorate.COZY, self.width)
  local wall = theme.zones.wall
  x = math.max(wall.minX + W / 2, math.min(wall.maxX - W / 2, x))
  y = math.max(wall.minY + H / 2, math.min(wall.maxY - H / 2, y))
  local own = "art:" .. self.choose_paint_wall.id
  for _, p in ipairs(self.arrangement) do
    if art_id(p) then
      if p.ref ~= own and math.abs(p.x - x) < W and math.abs((p.y or 2) + H / 2 - y) < H then return x, y, false end
    elseif Layout.classOf(theme, p, self.arrangement) ~= "rug" then
      local r = Layout.rects(theme, p, self.arrangement)
      if r and r.y0 and r.x0 < x + W / 2 and r.x1 > x - W / 2 and r.y0 < y + H / 2 and r.y1 > y - H / 2 then return x, y, false end
    end
  end
  return x, y, true
end

-- A finger resting at the side of the view walks that way, so the whole wall can be reached.
local function edge_walk(self, c, dt)
  local at = c.held and c.sx / window.get_size()
  local side = at and (at < 0.14 and "left" or at > 0.86 and "right") or nil
  c.rest = side and (c.rest or 0) + dt or 0
  if c.rest < 0.3 then side = nil end
  if side == c.side then return end
  if c.side then self.t:key(c.side, false) end
  if side then self.t:key(side, true) end
  c.side = side
end

function M.stop_choosing(self)
  local c = self.choose_paint_wall
  if not c then return end
  c.held = false
  edge_walk(self, c, 0)
  self.choose_paint_wall = nil
  take_down(c)
  go.delete(c.glow)
end

function M.aim(self, sx, sy)
  local c = self.choose_paint_wall
  if not c or not self.cam then return end
  local ww, wh = window.get_size()
  c.sx, c.sy = sx or c.sx or ww / 2, sy or c.sy or wh * 0.6
  local wx, wy = Camera.world_point(c.sx, c.sy, ww, wh, self.t.camera_x, self.camera_y)
  local x, y, free = landing(self, wx, wy)
  if x == c.x and y == c.y and free == c.free then return end
  c.x, c.y, c.free = x, y, free
  go.set_position(vmath.vector3(x, y, GHOST_Z - 0.002), c.glow)
  go.set_position(vmath.vector3(x, y, GHOST_Z), c.frame)
  go.set_position(vmath.vector3(x, y, GHOST_Z - 0.001), c.paper)
  local tone, alpha = free and GOLD or ROSE, free and 0.85 or 0.45
  go.set(msg.url(nil, c.glow, "sprite"), "tint", vmath.vector4(tone.x, tone.y, tone.z, 0.9))
  go.set(msg.url(nil, c.frame, "sprite"), "tint.w", alpha)
  go.set(msg.url(nil, c.paper, "sprite"), "tint.w", alpha)
  if Session.hooks then probe(("TM_WALL_GHOST %s %.3f %.3f"):format(free and "free" or "taken", x, y)) end
end

function M.choose(self, message)
  M.stop_choosing(self)
  local c = { id = message.id,
    glow = self.spawn("soft", 0, 0, GHOST_Z, W * 1.5, H * 1.6, false, GOLD),
    paper = self.spawn("white", 0, 0, GHOST_Z, ART_W, ART_H, false, PAPER),
    frame = self.spawn("wood-frame", 0, 0, GHOST_Z, FRAME_W, FRAME_H, false) }
  self.choose_paint_wall = c
  local mine = State.current
  wear(picture(self, message.id, message.finished == true, not message.finished and mine and (#mine.entries .. tostring(mine.entries[#mine.entries])) or nil), c.paper)
  M.aim(self)
end

function M.commit(self)
  local c = self.choose_paint_wall
  if not c or not c.x then return end
  if not c.free then
    msg.post(AUDIO, "play", { name = "error" })
    msg.post("controls#decor", "toast", { text = "Something is already there. Try a different spot.", tone = "warning" })
    return
  end
  M.stop_choosing(self)
  msg.post(EASEL, "wall_chosen", { x = c.x, y = c.y - H / 2 })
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
  -- Letter 9 can open while the room is showing: the easel arrives with the redraw.
  if not self.paint_easel and not self.decor and M.has_easel(self) then self.redraw() end
  if self.paint_easel and not self.decor and not Overlays.open.paint then
    local id, version = easel_painting(self)
    if version ~= self.easel_version or id ~= self.easel_id then
      self.easel_id, self.easel_version = id, version
      sync_easel(self)
    end
  end
  if self.choose_paint_wall then edge_walk(self, self.choose_paint_wall, dt) end
  M.aim(self)
  step_pictures(self, dt)
  if Session.hooks and html5 and self.paint_easel and self.cam then
    local s = Screen.live()
    local ww, wh = window.get_size()
    local ppu = s.css_h / Camera.frustum_height(ww, wh)
    local x = s.css_w / 2 + (self.paint_easel.x - self.cam.cx) * ppu
    local y = s.css_h / 2 - (self.paint_easel.y - self.cam.cy) * ppu
    local key = ("%.1f,%.1f"):format(x, y)
    if self.paint_easel_probe ~= key then
      self.paint_easel_probe = key
      html5.run(("window.__tmRoomEasel={x:%f,y:%f}"):format(x, y))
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
  if self.paint_easel and inside(self.paint_easel, x, y) then M.open(self); return true end
  for _, v in pairs(self.paintings or {}) do
    if inside(v, x, y) then
      if self.can_edit then
        msg.post(EASEL, "look", { memberId = self.net.member, id = v.id, title = v.title })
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
  for _, pic in pairs(self.pics or {}) do free_texture(pic) end
end

return M

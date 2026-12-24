-- Decorating the owner's room, for main/room/room.script (PersonalRoom.tsx and decorate/controller.ts):
-- Decorate loads the draft (GET /api/rooms/<slug>; the wallet is Session.wallet), the view lowers so the floor clears
-- the drawer, things are placed from the drawer, picked up and carried (a soft floor cue shows exactly
-- where they will land), resized, flipped, packed and put away; the draft saves itself (lua/decor_draft.lua) and
-- Done publishes it. The drawer and its buttons are main/room/decor.gui_script
-- ("controls#decor", its own game object, so a press it takes never reaches the room).
-- Messages from the GUI: decorate, tidy, place, carry, flip, size, pack, away, undo, redo, focus,
-- finish, preview, bought, seen, done, edge, drawer. To the GUI: draft, toolbar, catch, toast, show,
-- returned,
-- pack_applied.
local Decorate = require "lua.decorate"
local Letters = require "lua.letters"
local Draft = require "lua.decor_draft"
local Broom = require "main.room.broom"
local BuildSite = require "main.room.build_site"
local PaintRoom = require "main.room.paint"
local Room = require "lua.room"
local Layout = require "lua.room_layout"
local RoomPacks = require "lua.room_packs"
local RoomUI = require "lua.room_ui"
local Camera = require "lua.camera"
local Shared = require "main.room.shared"
local Session = require "main.session"
local Demo = require "lua.demo_room"
local Catalog = require "lua.catalog"
local Advent = require "lua.advent"
local Motion = require "lua.motion"
local Screen = require "lua.screen"

local M = {}
local GUI = "controls#decor"
local AUDIO = "bootstrap:/audio#audio"
local DRAG_PX = 6
local PREVIEW_Z = Room.CHARACTER_Z + 0.02
-- The floor/landing cue is light, not a shadow: warm cream-gold where a thing may stand, a muted
-- dusty rose where it may not (never red, never flashing).
local ROSE = vmath.vector4(0xc9 / 255, 0x7f / 255, 0x88 / 255, 1)
local CREAM = vmath.vector4(0xf7 / 255, 0xe2 / 255, 0xa8 / 255, 1)
local GOLD = vmath.vector4(0xe9 / 255, 0xc4 / 255, 0x6a / 255, 1)
local FLOOR_GLOW, WALL_GLOW, TAKEN_GLOW = 0.95, 0.24, 0.9

local function clamp(v, lo, hi) return math.max(lo, math.min(hi, v)) end

local function play(name) msg.post(AUDIO, "play", { name = name }) end
local function probe(line)
  if html5 then html5.run("console.log(" .. string.format("%q", line) .. ")") else print(line) end
end
local function decode(body)
  local ok, v = pcall(json.decode, body or "")
  return ok and v or nil
end

-- The stage's CSS size (the web's .screen): what the drawer, the toolbar and the web's boxes are
-- measured in. Not the 390x844 design: on a computer the stage is wider and shorter.
local function css_size()
  local S = Screen.live()
  return S.css_w, S.css_h
end

-- Screen pixels (origin bottom left) to CSS px from the stage's top left, and world to CSS px.
local function to_css(sx, sy)
  local S = Screen.live()
  return sx / S.w * S.css_w, (1 - sy / S.h) * S.css_h
end
local function world_to_css(self, x, y)
  local S = Screen.live()
  local fh = Camera.frustum_height(S.w, S.h)
  local per = S.css_h / fh
  return S.css_w / 2 + (x - self.t.camera_x) * per, S.css_h / 2 - (y - self.camera_y) * per
end

local owned_items
local function owned_count(ref) return RoomUI.counts(owned_items())["prop:" .. ref] or 0 end

local function theme(self) return Decorate.sizedTheme(Decorate.COZY, self.width) end

local function view_range(self)
  local ww, wh = window.get_size()
  local half = Camera.frustum_height(ww, wh) * ww / wh / 2
  return { left = self.t.camera_x - half, right = self.t.camera_x + half }
end

-- What the economy service last said the member owns (Session.wallet), read fresh each time.
-- A guest in the demo room owns the starter items and nothing else (lua/demo_room.lua).
owned_items = function()
  if Session.in_demo then return Demo.owned(Catalog.STARTER_PROPS) end
  local items = {}
  for _, id in ipairs(Session.wallet and Session.wallet.items or {}) do
    items[#items + 1] = id
  end
  -- The Christmas tree comes with starting the Advent Hunt; the server checks the same slot.
  if Session.advent and Session.advent.tree then items[#items + 1] = "prop:" .. Advent.TREE end
  return items
end

-- PersonalRoom.tsx newRefs: things owned that the drawer has not shown placed yet (tm:room:seen).
local function seen_path() return sys.get_save_file("TinyMuseums", "room-seen") end
local function load_seen(self)
  if self.seen then return end
  local ok, t = pcall(sys.load, seen_path())
  self.seen = ok and type(t) == "table" and t or {}
end
local function set_seen(self, ref, on)
  load_seen(self)
  if (self.seen[ref] == true) == on then return end
  self.seen[ref] = on or nil
  pcall(sys.save, seen_path(), self.seen)
end
local function new_refs(self)
  load_seen(self)
  local refs, changed = RoomUI.new_refs(Decorate.trayPropIds(owned_items(), {}), self.seen)
  if changed then pcall(sys.save, seen_path(), self.seen) end
  return refs
end

local function send_view(self)
  local s = self.decor
  if s.notice ~= self.notice_probe then
    self.notice_probe = s.notice
    if s.notice then probe("TM_NOTICE " .. s.notice) end
    -- Another tab's draft replaced ours; the old undo steps no longer describe this room.
    if s.notice == Draft.CHANGED_ELSEWHERE then Draft.clear(self.history) end
  end
  local w = Session.wallet or {}
  local view = { placements = s.draft, items = owned_items(), state = s.state,
    saving = s.publishing == true, notice = s.notice,
    notice_tone = s.notice and s.notice == self.work_notice and "warning" or nil,
    can_undo = self.history ~= nil and #self.history.undo > 0,
    can_redo = self.history ~= nil and #self.history.redo > 0,
    balance = w.balance or 0, is_member = w.is_member == true, width = self.width, new_refs = new_refs(self) }
  if self.selected then
    local p
    for _, q in ipairs(s.draft) do if q.id == self.selected then p = q break end end
    if p and p.kind == "prop" then
      view.can_flip = Decorate.canFlip(p.ref)
      view.size = p.size or 1
      view.can_grow = Decorate.canGrow(theme(self), s.draft, p, 1)
      view.can_shrink = Decorate.canGrow(theme(self), s.draft, p, -1)
    end
  end
  Shared.view = view
  msg.post(GUI, "draft")
end

-- The treats on the owner's tree: their own live hunt, or what the room came with for a visitor.
function M.hung(self)
  local hunt = self.can_edit and not Session.in_demo and Session.advent
  if hunt and hunt.doc then return Advent.hung_list(hunt.doc) end
  return self.view and type(self.view.tree) == "table" and self.view.tree or {}
end

-- Moves a tree's treats with it: dy up, sx and sy its squash about its base.
function M.pose_treats(it, dy, sx, sy)
  for _, t in ipairs(it.treats or {}) do
    if t.id then
      go.set_position(vmath.vector3(it.x + t.dx * sx, it.y - it.h / 2 + (it.h / 2 + t.dy) * sy + dy, t.z), t.id)
    end
  end
end

local function item_of(self, id)
  for _, it in ipairs(self.items or {}) do if it.id == id and not it.cover then return it end end
end

-- controller.screenBox: where a placement is drawn, CSS px from the top left; nil for a cover or none.
local function box_of(self, id)
  local it = item_of(self, id)
  if not it then return nil end
  local left, top = world_to_css(self, it.x, it.y + it.h / 2)
  local _, bottom = world_to_css(self, it.x, it.y - it.h / 2)
  local right = world_to_css(self, it.x + it.w / 2, 0)
  return { left = left, top = top, bottom = bottom, width = math.abs(right - left) * 2 }
end
M.box_of = box_of

-- Dust puffs (PersonalRoom.tsx puffAt): drawn by the GUI from Shared.puffs, a frame after the room
-- has drawn the thing where it landed.
function M.puff_at(self, id, big)
  self.puff_wait[#self.puff_wait + 1] = { id = id, big = big == true }
end
function M.puff_world(self, x, y, big)
  local left, top = world_to_css(self, x, y)
  Shared.puffs[#Shared.puffs + 1] = { x = left, y = top, big = big == true }
end

-- The dashed outline round the selected thing (cozy.ts drawOutline).
local function draw_outline(self)
  for _, id in ipairs(self.outline or {}) do go.delete(id) end
  self.outline = {}
  local it = self.selected and item_of(self, self.selected)
  if not it or self.carry then return end
  local spec = Decorate.COZY.props[it.placement.ref]
  if not spec then return end
  local hw, hh = it.w / 2 + 0.08, it.h / 2 + 0.08
  local t, white = 0.012, vmath.vector4(0.95, 0.95, 0.95, 0.95)
  local function dash(x0, y0, x1, y1)
    local len = math.sqrt((x1 - x0) ^ 2 + (y1 - y0) ^ 2)
    local d = 0
    while d < len do
      local e = math.min(len, d + 0.09)
      local ax, ay = x0 + (x1 - x0) * d / len, y0 + (y1 - y0) * d / len
      local bx, by = x0 + (x1 - x0) * e / len, y0 + (y1 - y0) * e / len
      local w, h = math.max(t, math.abs(bx - ax)), math.max(t, math.abs(by - ay))
      self.outline[#self.outline + 1] = self.spawn("white", (ax + bx) / 2, (ay + by) / 2, it.z + 0.01, w, h, false, white)
      d = d + 0.15
    end
  end
  local x, y = it.x, it.y
  dash(x - hw, y - hh, x + hw, y - hh); dash(x + hw, y - hh, x + hw, y + hh)
  dash(x + hw, y + hh, x - hw, y + hh); dash(x - hw, y + hh, x - hw, y - hh)
end

local show_band

local function select(self, id)
  self.selected = id
  draw_outline(self)
  -- PersonalRoom.tsx select: a floor thing shows the floor band it stands in.
  local chosen = id and item_of(self, id)
  show_band(self, chosen and chosen.placement.zone == "floor" and "floor" or nil, true)
  self.toolbar_at = nil
  if not id then msg.post(GUI, "toolbar", { hide = true }) end
  if self.decor then send_view(self) end
end

-- Every change goes through here, so the draft saves and the room redraws from one list.
local function apply(self, next, landed)
  local s = self.decor
  -- Every user change is one undo step (the mock A undo/redo buttons); undo/redo restore directly.
  if self.history then Draft.record(self.history, s.draft) end
  local before = {}
  for _, p in ipairs(s.draft) do if p.kind == "prop" then before[p.id] = true end end
  local hearts = Decorate.cozyLevel(next).hearts
  Draft.apply(s, next)
  for _, p in ipairs(next) do
    if p.kind == "prop" and not before[p.id] then
      msg.post("bootstrap:/quests#quests", "quest", { kind = "place-decoration" })
      -- Before letter 4 the demo never asks for an account: the decoration nudge waits for it.
      if Letters.account_invite_ready(Session.letters) then
        msg.post("bootstrap:/sheets#sheets", "guest_nudge", { after = 0.2 })
      end
      break
    end
  end
  if landed then
    self.bounces[landed] = 0
    M.puff_at(self, landed)
  end
  if hearts > self.best_hearts then
    self.best_hearts = hearts
    play("confirm-03")
    msg.post(GUI, "toast", { tone = "reward", text = ("Your room is a %d-star room now!"):format(Decorate.roomStars(Decorate.cozyLevel(next)).stars) })
    if landed then M.puff_at(self, landed, true) end
  end
end

local function find(list, id)
  for _, p in ipairs(list) do if p.id == id then return p end end
end

local function copy(p, extra)
  local out = {}
  for k, v in pairs(p) do out[k] = v end
  for k, v in pairs(extra or {}) do out[k] = v end
  return out
end

-- Where a carried thing goes with the pointer at a world point (PersonalRoom.tsx carriedTo): a floor
-- thing's feet line is the pointer (d), a resting thing looks for an edge, a wall thing keeps its y
-- rule and the ceiling is a zone of its own. Size and flip stay as carried.
local function carried_to(self, carry, wx, wy)
  wx, wy = wx + (carry.grab_x or 0), wy + (carry.grab_y or 0)
  local th = theme(self)
  local layout = th.layout or Layout.LAYOUT
  local plain = copy(carry.placement)
  plain.y, plain.on, plain.s, plain.o = nil, nil, nil, nil
  local ref = plain.ref
  local prop = th.props[ref]
  local exclude = { [plain.id] = true }
  for _, r in ipairs(Decorate.ridersOf(plain.id, self.decor.draft)) do exclude[r.id] = true end
  local floor_out = function()
    local d = clamp((th.floorY or Layout.FLOOR_Y) - wy, 0, layout.depthMax)
    local out = copy(plain, { zone = "floor", x = Decorate.clampX(th, ref, "floor", wx, plain.size, d), d = d })
    out.y, out.on, out.s, out.o = nil, nil, nil, nil
    return out
  end
  if prop and prop.rests then
    local rest = Decorate.restAt(ref, wx, wy, self.decor.draft, exclude, th, plain.size)
    if rest then
      local surface = Layout.surfaceFor(th, self.decor.draft, rest.on, rest.s, exclude)
      local trial = copy(plain, { zone = "top", x = rest.x, on = rest.on, s = rest.s })
      trial.o = nil
      local pos = surface and Layout.riderPos(surface, trial, th)
      if pos then
        local out = copy(plain, { zone = "top", x = pos.x, y = pos.y, on = pos.on, s = pos.s, o = pos.o })
        out.d = nil
        return out, surface
      end
    end
    return floor_out()
  end
  local zone = Decorate.zoneAt(th, ref, wy) or plain.zone
  if zone == "floor" then return floor_out() end
  local x = Decorate.clampX(th, ref, zone, wx, plain.size)
  if zone == "wall" then
    local h = Decorate.propHeight(ref) * (plain.size or 1)
    local out = copy(plain, { zone = "wall", x = x, y = Decorate.clampY(ref, wy - h / 2, plain.size, th) })
    out.d, out.on, out.s, out.o = nil, nil, nil, nil
    return out
  end
  local out = copy(plain, { zone = zone, x = x })
  out.d, out.on, out.s, out.o, out.y = nil, nil, nil, nil, nil
  return out
end

-- The surface edge a top thing lands on: soft feathery cream-gold, or dusty rose when no gap is
-- free. The faint pulse is the F9 cue the owner liked, not a warning flash.
show_band = function(self, zone, valid, surface)
  if self.band then go.delete(self.band.id); self.band = nil end
  local image, minX, maxX, bottom, top, z, tone
  if surface then
    image, tone = "soft", GOLD
    minX, maxX = surface.minX, math.min(surface.maxX, self.width - 0.3)
    bottom, top, z = surface.y - 0.09, surface.y + 0.13, 0.6
  else
    local band = zone and Decorate.COZY.zones[zone]
    if not band then return end
    image, tone = "white", CREAM
    minX, maxX = band.minX, math.min(band.maxX, self.width - 0.3)
    if zone == "wall" then bottom, top, z = band.minY or 0.25, band.maxY or 3.8, -0.05
    else bottom, top, z = Decorate.COZY.floorY - 0.35, Decorate.COZY.floorY + 0.85, 0.02 end
  end
  local c = valid and vmath.vector4(tone.x, tone.y, tone.z, 1)
    or vmath.vector4(ROSE.x, ROSE.y, ROSE.z, 1)
  c.w = Room.band_opacity(surface ~= nil, (self.clock or 0) * 1000)
  local id, url = self.spawn(image, (minX + maxX) / 2, (bottom + top) / 2, z, maxX - minX, top - bottom, false, c)
  self.band = { id = id, url = url, surface = surface ~= nil, pulse = valid }
end

-- The exact patch the carried thing would stand on: an ellipse the size of its floor footprint, in
-- the house's warm cream-gold, or dusty rose when that footprint is taken. Wall/ceiling things get
-- the same soft glow around where they would hang, never a shadow.
local function clear_spot(self)
  for _, id in ipairs(self.spot or {}) do go.delete(id) end
  self.spot = nil
end

local function show_spot(self, placement, it, valid)
  clear_spot(self)
  if not placement or not it then return end
  local tone = valid and GOLD or ROSE
  local th = theme(self)
  local id
  if placement.zone == "floor" then
    local f = Layout.footprint(th, placement, self.decor.draft)
    if not f then return end
    local half = math.max(0.09, ((f.d1 or 0) - (f.d0 or 0)) / 2)
    local floor = th.floorY or Layout.FLOOR_Y
    -- Centred on the drawn thing's feet; at the very back nudged forward so it stays on the floor.
    local y = math.min(it.y - it.h / 2, floor - half)
    id = self.spawn("spot-oval", (f.x0 + f.x1) / 2, y, PREVIEW_Z - 0.002,
      math.max(0.12, f.x1 - f.x0) * 1.12, math.max(0.12, half * 2) * 1.3, false,
      vmath.vector4(tone.x, tone.y, tone.z, valid and FLOOR_GLOW or TAKEN_GLOW))
  elseif placement.zone == "wall" or placement.zone == "ceiling" then
    id = self.spawn("soft", it.x, it.y, PREVIEW_Z - 0.002, it.w * 1.16, it.h * 1.16, false,
      vmath.vector4(tone.x, tone.y, tone.z, WALL_GLOW))
  end
  if id then
    self.spot = { id }
  end
end

local function drop_ghost(self)
  for _, id in ipairs(self.ghosts or {}) do go.delete(id) end
  self.ghosts = {}
  PaintRoom.easel_home(self)
  clear_spot(self)
  show_band(self, nil)
end

-- Use the exact landing pose, including the free gap shown when placing on a shelf.
local function show_ghost(self, placement, landing, surface, over)
  drop_ghost(self)
  placement = landing.placement or placement
  local all = { placement }
  for _, p in ipairs(self.decor.draft) do if p.id ~= placement.id then all[#all + 1] = p end end
  local items = Room.items(all, self.width, M.hung(self))
  local it
  for _, i in ipairs(items) do if i.id == placement.id then it = i end end
  if not it then return end
  local valid = landing.valid and not over
  local a = valid and 0.80 or 0.36
  -- The sprite material premultiplies the tint itself: colours go in straight, opacity in w.
  local tint = vmath.vector4(1, 1, 1, a)
  -- A window's frame alone has transparent glass; its carried picture is the composed static art
  -- (and the arch window follows the room's clock in the preview too).
  local image = (self.night and it.night_image) or it.preview_image or it.image
  local id = self.spawn(image, it.x, it.y, PREVIEW_Z, it.w, it.h, it.flip, tint)
  self.ghosts[#self.ghosts + 1] = id
  if placement.ref == Decorate.EASEL then PaintRoom.pose_canvas(self, it, PREVIEW_Z + 0.0001) end
  for i, t in ipairs(it.treats or {}) do
    self.ghosts[#self.ghosts + 1] = self.spawn(t.image, it.x + t.dx, it.y + t.dy, PREVIEW_Z + i * 0.00001, t.w, t.h, it.flip, tint, "#treats")
  end
  show_spot(self, placement, it, valid)
  if surface and placement.zone == "top" then show_band(self, "top", valid, surface) end
  if Session.hooks then
    local line = ("TM_DECOR spot %s %s %.3f %.3f"):format(valid and "free" or "taken", placement.zone, it.x, it.y)
    if line ~= self.spot_probe then self.spot_probe = line; probe(line) end
  end
end

local function set_hidden(self, ids)
  self.hidden = ids
  for _, it in ipairs(self.items or {}) do
    if it.go then
      local hide = ids and ids[it.id]
      for _, gid in ipairs(it.extras or { it.go }) do self.enable_part(gid, not hide) end
    end
  end
end

-- personal/room.ts clearColor is cream, and the room's floor stops at its normal 2.6-unit depth. While
-- the lowered view eases back after Done, the frame below the floor would be that clear colour; extend
-- the floor by whole tiles so the gap stays floor, then put it back once the view is home. The web
-- keeps its camera ease (controller.ts tick) and never shows the clear colour under the room.
local FLOOR_COVER_TILES = 2
local function cover_floor(self)
  for _, s in ipairs(self.strips or {}) do
    if s.floor then
      if not s.home_bottom then s.home_bottom, s.tile_h = s.bottom, (s.top - s.bottom) end
      local bottom = (self.rise or 0) < -0.001 and (s.home_bottom - FLOOR_COVER_TILES * s.tile_h) or s.home_bottom
      if s.bottom ~= bottom then s.bottom = bottom end
    end
  end
end

local function redraw(self)
  local p = self.preview
  self.arrangement = p and Decorate.withFinish(self.decor.draft, p.zone, p.ref) or self.decor.draft
  self.redraw()
  cover_floor(self)
  if self.hidden then set_hidden(self, self.hidden) end
  draw_outline(self)
end

local function over_drawer(self, sy)
  if not self.drawer_top then return false end
  local _, y = to_css(0, sy)
  return y >= self.drawer_top
end

-- Work: a new thing is put together and a mess is cleaned away over time (PersonalRoom.tsx startJob,
-- finishJob; cozy.ts work), a ring counting it down in the GUI.
local FIRST_CLEAN = sys.get_save_file("TinyMuseums", "room-first-clean")
local function first_clean_done(self)
  if self.first_clean == nil then
    local ok, t = pcall(sys.load, FIRST_CLEAN)
    self.first_clean = ok and type(t) == "table" and t.done == true
  end
  return self.first_clean
end

local function job_of(self, id)
  for i, j in ipairs(self.jobs) do if j.id == id then return j, i end end
end

local function start_job(self, id, kind, seconds, at, celebrate)
  local _, i = job_of(self, id)
  if i then table.remove(self.jobs, i) end
  local job = { id = id, kind = kind, seconds = seconds, at = at, celebrate = celebrate }
  if kind == "build" then
    self.pending_builds = self.pending_builds or {}
    self.pending_builds[id] = BuildSite.opacity(0)
  else
    job.started = self.clock
  end
  self.jobs[#self.jobs + 1] = job
  probe(("TM_DECOR job %s %s %ss"):format(kind, id, tostring(seconds)))
end

local function set_cover_alpha(self, id, a)
  for _, cover in ipairs(self.covers or {}) do
    if cover.id == id then
      for _, gid in pairs(cover.tiles) do go.set(msg.url(nil, gid, "sprite"), "tint", vmath.vector4(1, 1, 1, a)) end
    end
  end
end

-- Scrub a mess away without changing how its timer or placement is saved.
local function show_cleanup(self, job, t)
  local it
  for _, i in ipairs(self.items or {}) do if i.id == job.id then it = i end end
  if not it then return end
  if it.cover then return set_cover_alpha(self, job.id, 1 - t) end
  if not it.go then return end
  local url = msg.url(nil, it.go, "sprite")
  local base = it.y - it.h / 2
  for k = 2, #(it.extras or {}) do self.enable_part(it.extras[k], false) end
  local shrink = 1 - 0.18 * t
  go.set(url, "size", vmath.vector3(it.w * shrink, it.h * shrink, 0))
  go.set_position(vmath.vector3(it.x + math.sin(self.clock / 0.045) * 0.02 * (1 - t * 0.5), base + it.h * shrink / 2, it.z), it.go)
  go.set(url, "tint", vmath.vector4(1, 1, 1, 1 - 0.85 * t))
end

-- cozy.ts settle: a quick squash, a small overshoot, then rest; squashed from the base.
local BOUNCE = 0.42
local function show_bounces(self, dt)
  for id, t in pairs(self.bounces) do
    t = t + dt / BOUNCE
    local it
    for _, i in ipairs(self.items or {}) do if i.id == id and i.go then it = i end end
    if not it or t >= 1 then
      self.bounces[id] = nil
      if it then
        go.set(msg.url(nil, it.go, "sprite"), "size", vmath.vector3(it.w, it.h, 0))
        go.set_position(vmath.vector3(it.x, it.y, it.z), it.go)
        M.pose_treats(it, 0, 1, 1)
      end
    else
      self.bounces[id] = t
      local wave = math.sin(t * math.pi * 2.4) * (1 - t) * (1 - t)
      local sx, sy = 1 + wave * 0.16, 1 - wave * 0.2
      go.set(msg.url(nil, it.go, "sprite"), "size", vmath.vector3(it.w * sx, it.h * sy, 0))
      local lift = it.placement.zone == "top" and 0.10 * (1 - t) ^ 3 or 0
      go.set_position(vmath.vector3(it.x, it.y - it.h / 2 + it.h * sy / 2 + lift, it.z), it.go)
      M.pose_treats(it, lift, sx, sy)
    end
  end
end

local finish_job
local function tick_jobs(self)
  for i = #self.jobs, 1, -1 do
    local job = self.jobs[i]
    if job and job.kind ~= "build" then
      -- Put away, or swapped out by another tab: nothing left to work on.
      if not find(self.decor.draft, job.id) then finish_job(self, job, false)
      else
        local t = (self.clock - job.started) / job.seconds
        if t >= 1 then finish_job(self, job, true) else show_cleanup(self, job, t) end
      end
    end
  end
end

finish_job = function(self, job, completed)
  local _, i = job_of(self, job.id)
  if i then table.remove(self.jobs, i) end
  local s = self.decor
  if not completed then redraw(self) end
  if not completed then return end
  local box = box_of(self, job.id)
  local next = {}
  for _, p in ipairs(s.draft) do if p.id ~= job.id then next[#next + 1] = p end end
  local last = true
  for _, p in ipairs(next) do if p.kind == "mess" then last = false end end
  Draft.replace(s, next)
  if box then Shared.puffs[#Shared.puffs + 1] = { x = box.left, y = (box.top + box.bottom) / 2, big = last or job.celebrate == true } end
  probe(("TM_DECOR cleaned %s last=%s"):format(job.id, tostring(last)))
  if last then
    play(job.celebrate and "success" or "confirm-03")
    msg.post(GUI, "toast", { tone = "success", text = job.celebrate and "Your first tidy-up! It already feels more like home." or "All clean! The place looks brighter already." })
    if Room.is_spotless(next, self.broom_dust) then msg.post("bootstrap:/quests#quests", "quest", { kind = "room-clean" }) end
    -- Nothing left to tidy: save the clean room for visitors and put the broom away.
    if self.mode == "tidy" then self.close_after = 0.9 end
  elseif job.celebrate then
    play("success")
    msg.post(GUI, "toast", { tone = "success", text = "Lovely! One mess down, and the room is starting to shine." })
  else
    play("click")
  end
  if job.celebrate then
    self.first_clean = true
    pcall(sys.save, FIRST_CLEAN, { done = true })
  end
  -- Tidying keeps each clean as it finishes; leaving without Done loses nothing.
  if not last and self.mode == "tidy" then Draft.finish(s, true) end
end

local function clear_build_site(self)
  if self.active_build then self.draw_build_site({}) end
  self.active_build, Shared.builder = nil, nil
end

local function remove_build(self, job, index)
  table.remove(self.jobs, index)
  self.pending_builds[job.id] = nil
  if self.build_batch then
    if not job.revealed then
      self.build_batch.total = self.build_batch.total - 1
      self.build_batch.seconds = self.build_batch.seconds - job.seconds
    end
    if #self.jobs == 0 then self.build_batch = nil end
  end
  if self.active_build == job then clear_build_site(self) end
end

local function tick_builds(self)
  local job = self.jobs[1]
  if not job or job.kind ~= "build" then return end
  local it = item_of(self, job.id)
  if not it then
    remove_build(self, job, 1)
    return
  end
  if not job.plan then
    job.plan, job.started, job.beat = BuildSite.plan(it, self.width, job.seconds), self.clock, 0
    self.active_build = job
  end
  local frame = BuildSite.frame(job.plan, self.clock - job.started, Motion.still(self.motion))
  if not frame.revealed and self.pending_builds[job.id] ~= frame.opacity then
    self.pending_builds[job.id] = frame.opacity
    for _, part in ipairs(it.build_parts or {}) do
      go.set(part.url, "tint.w", part.alpha * frame.opacity)
    end
  end
  if not job.revealed and frame.revealed then
    job.revealed = true
    if self.build_batch then
      self.build_batch.done = self.build_batch.done + 1
      self.build_batch.worked = self.build_batch.worked + job.seconds
    end
    self.pending_builds[job.id] = nil
    self.redraw()
    cover_floor(self)
    msg.post(AUDIO, "play", { name = "confirm-03", gain = 0.55 })
    probe("TM_DECOR built " .. job.id)
  elseif frame.phase == "work" then
    local beat = math.floor(frame.progress * 5 + 0.6)
    if beat > job.beat then
      job.beat = beat
      msg.post(AUDIO, "play", { name = "tick", gain = 0.40 })
    end
  end
  if Session.hooks and (not job.frame or job.frame.phase ~= frame.phase) then
    probe(("TM_BUILD_SITE %s %s %s %.3f %.3f"):format(it.placement.zone,
      job.plan.lift and "lift" or "screen", frame.phase, frame.worker.x, frame.worker.floor_y))
  end
  if Session.hooks then
    local step = math.floor(frame.progress * 4)
    if step ~= job.opacity_step then
      job.opacity_step = step
      local drawn = item_of(self, job.id)
      if drawn and drawn.go then
        local opacity = go.get(msg.url(nil, drawn.go, "sprite"), "tint.w")
        probe(("TM_BUILD_OPACITY %s %s %d %.3f"):format(job.id, drawn.placement.ref, step, opacity))
      end
    end
  end
  job.frame = frame
  if frame.done then
    remove_build(self, job, 1)
  else
    Shared.builder = frame.worker
    self.draw_build_site(BuildSite.parts(job.plan, frame))
  end
end

-- The legacy tidy view still accepts a tap, using the same free, quick repair.
local function clean_now(self, id, at, celebrate)
  self.decor.notice = nil
  start_job(self, id, "clean", 0.35, at, celebrate)
end

-- messAt: the mess under the finger, the smallest first; its glow and a little more, so a faint
-- cobweb is easy to hit.
local function mess_at(self, x, y)
  local best, best_area
  for _, p in ipairs(self.decor.draft) do
    if p.kind == "mess" then
      local b = box_of(self, p.id)
      if b then
        local half = math.max(44, b.width + 16) / 2
        local h = math.max(44, b.bottom - b.top + 16)
        local top = (b.top + b.bottom) / 2 - h / 2
        if x >= b.left - half and x <= b.left + half and y >= top and y <= top + h and (not best or half * h < best_area) then
          best, best_area = p, half * h
        end
      end
    end
  end
  return best
end

-- offerWear: a tap on bare wall or floor while tidying fixes all of its wear at once.
local function offer_wear(self, wx, wy)
  if wx < 0 or wx > self.width or wy > Room.CEILING then return end
  local surface = wy >= 0 and "wall" or "floor"
  for _, p in ipairs(self.decor.draft) do
    if p.kind == "mess" and Decorate.WEAR[p.ref] == surface then
      if not job_of(self, p.id) then clean_now(self, p.id, { x = wx, y = wy }, not first_clean_done(self)) end
      return
    end
  end
end

-- The GUI's overlays, in CSS px (Shared.fx): edge counts, work rings, mess sparkles, repair badges.
local function update_fx(self)
  local fx = { dirty = 0, first_clean = first_clean_done(self), rings = {}, sparkles = {}, badges = {} }
  local placements = self.decor and self.decor.draft or self.arrangement or {}
  for _, p in ipairs(placements) do if p.kind == "mess" then fx.dirty = fx.dirty + 1 end end
  -- Test builds: every mess's drawn box in CSS px while tidying, for scripts/lab-quest.mjs.
  if Session.hooks and self.decor then
    local parts = {}
    for _, p in ipairs(self.decor.draft) do
      if p.kind == "mess" then
        local b = box_of(self, p.id)
        if b then parts[#parts + 1] = ("%s@%.1f,%.1f,%.1f,%.1f"):format(p.id, b.left, b.top, b.width, b.bottom - b.top) end
      end
    end
    local sig = table.concat(parts, " ")
    if sig ~= self.mess_probe then self.mess_probe = sig; probe("TM_MESS " .. sig) end
  end
  if not self.decor then
    fx.badges = Broom.repair_targets(self)
    if Session.hooks then
      local marks = {}
      for _, target in ipairs(fx.badges) do
        marks[#marks + 1] = ("%s@%.1f,%.1f"):format(target.id, target.cx, target.cy)
      end
      local line = "TM_REPAIR_TARGETS " .. table.concat(marks, " ")
      if line ~= self.repair_probe then self.repair_probe = line; probe(line) end
    end
  else
    local view = view_range(self)
    if self.mode == "decorate" then
      local l, r = Decorate.offscreen(self.decor.draft, view.left, view.right)
      fx.edges = { left = l, right = r }
      -- For the lab: where each thing in view is drawn.
      local seen = {}
      for _, p in ipairs(self.decor.draft) do
        local b = p.kind == "prop" and box_of(self, p.id)
        local W, H = css_size()
        if b and b.left > 0 and b.left < W and b.top < (self.drawer_top or H) then
          seen[#seen + 1] = ("%s:%s@%.0f,%.0f"):format(p.id, p.ref, b.left, (b.top + b.bottom) / 2)
        end
      end
      local line = "TM_PROPS " .. table.concat(seen, " ")
      if line ~= self.props_probe then self.props_probe = line; probe(line) end
    else
      for _, p in ipairs(self.decor.draft) do
        if p.kind == "mess" and Decorate.isRepair(p.ref) and not job_of(self, p.id) then
          local surface, x, y = Decorate.WEAR[p.ref]
          if surface then
            -- Off to the side of the middle, high on the wall or low on the floor, clear of the furniture.
            local wx = surface == "wall" and view.left + (view.right - view.left) * 0.72 or view.left + (view.right - view.left) * 0.3
            x, y = world_to_css(self, wx, surface == "wall" and Room.CEILING - 0.6 or -0.8)
          else
            local b = box_of(self, p.id)
            if b then x, y = b.left, (b.top + b.bottom) / 2 end
          end
          if x then fx.badges[#fx.badges + 1] = { x = x, y = y } end
        end
      end
    end
    for _, job in ipairs(self.jobs) do
      local t = (self.clock - job.started) / job.seconds
      local x, y
      if job.at then x, y = world_to_css(self, job.at.x, job.at.y)
      else
        local b = box_of(self, job.id)
        if b then x, y = b.left, b.top - 6 end
      end
      if x then fx.rings[#fx.rings + 1] = { x = x, y = y, kind = job.kind, p = math.min(1, t), left = math.ceil(job.seconds * (1 - t)) } end
    end
  end
  local job = self.active_build
  local it = job and item_of(self, job.id)
  local frame = job and job.frame
  local batch = self.build_batch
  if batch then
    local progress = BuildSite.batch_progress(batch, job)
    fx.build = { batch = true, done = batch.done, total = batch.total, p = progress }
    if Session.hooks then
      local sig = ("%d/%d"):format(batch.done, batch.total)
      if sig ~= self.batch_probe then
        self.batch_probe = sig
        probe(("TM_BUILD_BATCH %s %.3f"):format(sig, progress))
      end
    end
  elseif it and frame then
    local x, y = world_to_css(self, it.x, it.y + it.h / 2 + 0.10)
    local label = frame.revealed and "All set!" or (frame.phase == "arrive" and "Juno is on her way" or "Juno is building")
    fx.build = { x = x, y = math.max(54, y), label = label,
      p = frame.progress, left = not frame.revealed and frame.remaining or nil }
  end
  Shared.fx = fx
  if self.mode == "tidy" then
    -- For the lab: where each mess is drawn, once the view has settled.
    local seen = {}
    for _, p in ipairs(self.decor.draft) do
      local b = p.kind == "mess" and box_of(self, p.id)
      if b then seen[#seen + 1] = ("%s@%.0f,%.0f"):format(p.id, b.left, (b.top + b.bottom) / 2) end
    end
    local wx, wy = world_to_css(self, (view_range(self).left + view_range(self).right) / 2, 2.0)
    seen[#seen + 1] = ("wall@%.0f,%.0f"):format(wx, wy)
    local line = "TM_TIDY " .. table.concat(seen, " ")
    if line ~= self.tidy_probe then self.tidy_probe = line; probe(line) end
  end
  for i = #self.puff_wait, 1, -1 do
    local w = self.puff_wait[i]
    table.remove(self.puff_wait, i)
    local b = box_of(self, w.id)
    if b then Shared.puffs[#Shared.puffs + 1] = { x = b.left, y = b.bottom, big = w.big } end
  end
end

-- panToward: the nearest thing out of view on that side.
local function pan_toward(self, side)
  local view = view_range(self)
  local x = Decorate.panTarget(self.decor.draft, side, view.left, view.right)
  if x then self.glide = x end
end

-- controller.setCharacterOpacity: the character and its shadow are hidden while decorating or tidying.
local function dim(self, a)
  -- The character is hidden while the owner sets the room up (the web only faded it, and a per-mesh
  -- alpha made the rig's overlapping parts show through each other, so it is all or nothing): room.script
  -- tints the rig, its pins and the sprite clear each frame while self.dimmed is set, and walker.lua
  -- hides the floor shadow with it.
  -- (The sprites blend premultiplied, so "gone" is all four channels zero, not just alpha.)
  local tint = a < 1 and vmath.vector4(0, 0, 0, 0) or vmath.vector4(1, 1, 1, 1)
  if self.rig_model then pcall(go.set, self.rig_model, "tint", tint) end
  for _, pin in ipairs(self.pins or {}) do pcall(go.set, pin.url, "tint", tint) end
  pcall(go.set, "bunny#sprite", "tint", tint)
  self.dimmed = a < 1 and 0 or nil
end
M.dim = dim

-- Changes sent on the way out (PersonalRoom.tsx flush on pagehide or a hidden tab): on html5 the page
-- keeps the request to send, kept current here, and sends it with keepalive.
-- shortcut: html5 only; the installed apps send nothing on pause (window.set_listener has one owner, the
-- audio service), add it when a shared pause hook exists.
local FLUSH_JS = [[if(!window.__tmRoomFlushOn){window.__tmRoomFlushOn=1;var f=function(){var r=window.__tmRoomFlush;if(!r)return;try{fetch(r.url,{method:'PUT',headers:r.headers,body:r.body,keepalive:true,credentials:'include'}).catch(function(){})}catch(e){}};addEventListener('pagehide',f);document.addEventListener('visibilitychange',function(){if(document.visibilityState==='hidden')f()})}]]
local function keep_flush(self)
  local s = self.decor
  local dirty = s and Draft.dirty(s)
  local key = dirty and tostring(s.draft) .. tostring(s.version) .. tostring(s.inflight) or nil
  if key == self.flush_key then return end
  self.flush_key = key
  if not html5 or Session.in_demo then return end -- the demo room is saved on the device, not the server
  if not dirty then return html5.run("window.__tmRoomFlush=null") end
  html5.run(FLUSH_JS)
  local headers = { '"Content-Type":"application/json"' }
  if self.net.member then headers[#headers + 1] = '"X-TM-Member":' .. string.format("%q", self.net.member) end
  if self.net.token then headers[#headers + 1] = '"Authorization":' .. string.format("%q", "Bearer " .. self.net.token) end
  -- An earlier save may still be on its way; then our version is stale, so send none.
  local body = Draft.encode(s.draft, not s.inflight and s.version or nil)
  html5.run(("window.__tmRoomFlush={url:%q,headers:{%s},body:%q}"):format(self.api_base .. "api/rooms/" .. self.view.slug .. "/draft", table.concat(headers, ","), body))
end

-- PersonalRoom.tsx onOnline: html5 counts the page's `online` events; while offline the room looks
-- twice a second and saves at once when the count moves.
local function watch_online(self, dt)
  if not html5 or self.decor.state ~= "offline" then return end
  self.online_wait = (self.online_wait or 0) - dt
  if self.online_wait > 0 then return end
  self.online_wait = 0.5
  local n = html5.run("if(!window.__tmOnlineOn){window.__tmOnlineOn=1;window.__tmOnline=0;addEventListener('online',function(){window.__tmOnline++})}window.__tmOnline")
  if self.online_seen and n ~= self.online_seen then
    probe("TM_DECOR online")
    Draft.online(self.decor)
  end
  self.online_seen = n
end

-- Messages -------------------------------------------------------------------------------------

local function enter(self, mode, tab)
  if self.decor or self.entering then return end
  if next(self.repairs_pending or {}) then
    self.decorate_after_repairs = { mode = mode or "decorate", tab = tab }
    return
  end
  self.entering = true
  mode = mode or "decorate"
  local slug = self.view.slug
  if Session.hooks then probe("TM_DECOR enter " .. mode .. " " .. tostring(slug)) end
  -- One fetch, as the web's enterEdit does: a failure says so at once rather than after four
  -- attempts and 8.5 s of backoff (R2-19).
  self.net:request({ path = "api/rooms/" .. slug, retry = false, done = function(r)
    local body = r.outcome == "ok" and decode(r.body) or nil
    if type(body) ~= "table" then
      self.entering = false
      play("error")
      msg.post(GUI, "toast", { text = mode == "tidy" and "Your room could not be opened for tidying just now." or "Your room could not be opened for decorating just now.", error = true })
      return probe("TM_DECOR fail " .. tostring(r.status))
    end
    local draft = type(body.draft) == "table" and body.draft or self.arrangement
    local kept = {}
    for _, p in ipairs(draft) do if not Decorate.isRemovedProceduralFish(p.ref) then kept[#kept + 1] = p end end
    self.entering = false
    if PaintRoom.has_easel(self) then
      local with, fits = Decorate.withEasel(theme(self), kept)
      if fits then kept = with end -- the server refuses a new thing on top of another
    end
    self.decor = Draft.new(kept, type(body.draftVersion) == "number" and body.draftVersion or nil)
    self.decor.published = type(body.published) == "table" and body.published or self.arrangement
    M.release(self)
    self.history = Draft.history(40)
    self.mode, self.jobs, self.close_after = mode, {}, nil
    if mode == "tidy" then self.drawer_top, self.drawer_view_top = nil, nil end
    self.best_hearts = Decorate.cozyLevel(kept).hearts
    self.peek, self.edit_x = 0, self.t.camera_x
    redraw(self)
    msg.post(GUI, "show", { mode = mode == "tidy" and "tidy" or "edit", tab = tab })
    send_view(self)
    dim(self, 0.3)
    play("open")
    probe(("TM_DECOR edit things=%d items=%d version=%s"):format(Decorate.thingsIn(kept), #owned_items(), tostring(self.decor.version)))
  end })
end

function M.release(self)
  clear_build_site(self)
  self.pending_builds, self.build_batch, self.batch_probe = nil, nil, nil
end

local function leave(self)
  self.flush_key = nil
  if html5 then html5.run("window.__tmRoomFlush=null") end
  M.release(self)
  self.preview, self.jobs, self.mode, self.close_after = nil, {}, nil, nil
  self.armed, self.armed_press = nil, nil
  dim(self, 1)
  drop_ghost(self)
  set_hidden(self, nil)
  self.carry, self.pan = nil, nil
  self.decor, self.history = nil, nil
  select(self, nil)
  self.drawer_top, self.drawer_view_top = nil, nil
  -- The drawer and its lowered view go together. The camera keeps easing back to the floor
  -- (controller.ts tick returns the rise the same way), while cover_floor keeps the gap below the
  -- room's floor filled until it is home (R2-9): no cream, and no jump.
  msg.post(GUI, "show", { mode = "idle" })
end

local function place_new(self, ref)
  local s = self.decor
  local have = owned_count(ref)
  if not Decorate.canPlaceNew(ref, s.draft, have) then
    if Decorate.thingsIn(s.draft) >= Decorate.THING_LIMIT then
      s.notice = ("Your room holds %d things at most. Put something away to make space."):format(Decorate.THING_LIMIT)
      send_view(self)
    end
    return
  end
  local next = Decorate.placeNew(ref, s.draft, self.t.camera_x, view_range(self), nil, theme(self), have)
  if not next then
    s.notice = "There is no space for that right now. Move something or put it away."
    send_view(self)
    probe("TM_DECOR returned " .. ref)
    msg.post(GUI, "returned", { ref = ref })
    return
  end
  local list = {}
  for i, p in ipairs(s.draft) do list[i] = p end
  list[#list + 1] = next
  apply(self, list)
  set_seen(self, ref, true)
  select(self, nil)
  play("click")
  probe("TM_DECOR place " .. ref .. " " .. next.zone .. " " .. next.x)
end

-- The owner's room follows their wallet: a knock-through grows it at once (PersonalRoom.tsx roomSize).
local function wallet_changed(self)
  local items = owned_items()
  local owns = false
  for _, item in ipairs(items) do if item:sub(1, 5) == "room:" then owns = true end end
  if not owns or not self.width then return end
  local size = Decorate.roomSizeFor(items)
  local before = self.width
  if size.width == before then return end
  self.width = size.width
  self.max_x = self.width - Room.WALK_GAP
  self.redraw()
  if size.width < before then return end
  play("confirm-03")
  msg.post(GUI, "toast", { tone = "reward", text = ("You knocked through! Welcome to your %s."):format(size.label:lower()) })
  self.glide = before + 1
  probe(("TM_DECOR knock %s width=%s"):format(size.id, tostring(size.width)))
  if M.puff_world then M.puff_world(self, before, 1.5, true) end
end

local function easel_chosen(self)
  local p = find(self.decor.draft, self.selected)
  return p and p.ref == Decorate.EASEL
end

local function easel_stays()
  play("error")
  msg.post(GUI, "toast", { tone = "info", text = "Your easel stays in your room. Drag it anywhere you like." })
end

local function frame_placement_zone(self, zone)
  if zone == "floor" then self.peek = 0 end
  if zone == "wall" or zone == "ceiling" then self.peek = -(self.lowered or 0) end
end

function M.on_message(self, message_id, message)
  if message_id == hash("decorate") then enter(self, nil, message.tab); return true end
  if message_id == hash("tidy") then enter(self, "tidy"); return true end
  if message_id == hash("repair_spot") then
    for _, target in ipairs(Broom.repair_targets(self)) do
      if target.id == message.id then Broom.repair(self, target); break end
    end
    return true
  end
  if message_id == hash("wallet") then
    if self.can_edit then wallet_changed(self) end
    if self.decor then send_view(self) end
    return true
  end
  if message_id == hash("drawer") then
    self.drawer_top, self.drawer_view_top = message.top, message.view_top or message.top
    return true
  end
  local s = self.decor
  if not s then return false end
  if s.publishing and not s.stay then return true end
  if message_id == hash("undo") then
    if Draft.undo(s, self.history) then
      if self.selected and not find(s.draft, self.selected) then select(self, nil) end
      play("click")
      probe(("TM_DECOR undo %d/%d"):format(#self.history.undo, #self.history.redo))
      send_view(self)
    else
      play("error")
    end
    return true
  elseif message_id == hash("redo") then
    if Draft.redo(s, self.history) then
      if self.selected and not find(s.draft, self.selected) then select(self, nil) end
      play("click")
      probe(("TM_DECOR redo %d/%d"):format(#self.history.undo, #self.history.redo))
      send_view(self)
    else
      play("error")
    end
    return true
  elseif message_id == hash("edge") then pan_toward(self, message.side)
  elseif message_id == hash("arm") then
    if self.armed_press then drop_ghost(self) end
    self.armed, self.armed_press = message.ref, nil
    if self.armed then frame_placement_zone(self, Decorate.zoneFor(theme(self), self.armed)) end
    if self.armed and self.selected then select(self, nil) end
    return true
  elseif message_id == hash("place") then place_new(self, message.ref)
  elseif message_id == hash("carry") then
    self.armed, self.armed_press = nil, nil
    local zone = Decorate.zoneFor(theme(self), message.ref)
    if zone and Decorate.canPlaceNew(message.ref, s.draft, owned_count(message.ref)) then
      frame_placement_zone(self, zone)
      self.glide = nil
      self.carry = { kind = "new", placement = { id = Decorate.newPlacementId(), kind = "prop", ref = message.ref, zone = zone, x = self.t.camera_x },
        moved = true }
      play("click")
    end
  elseif message_id == hash("flip") then
    local p = self.selected and find(s.draft, self.selected)
    if p and Decorate.canFlip(p.ref) then
      apply(self, Decorate.moveWithRiders(s.draft, copy(p, { flip = not p.flip }), theme(self)), p.id)
      play("click")
      probe("TM_DECOR flip " .. p.id)
    else
      play("error")
    end
  elseif message_id == hash("size") then
    local p = self.selected and find(s.draft, self.selected)
    local dir = tonumber(message.dir)
    local next = p and (dir == 1 or dir == -1) and Decorate.withSize(s.draft, p.id, dir, theme(self)) or nil
    if next then
      apply(self, next)
      play("click")
      probe(("TM_DECOR size %s %s"):format(p.id, tostring(dir)))
    else
      play("error")
    end
  elseif message_id == hash("pack") then
    local next, skipped = RoomPacks.apply(s.draft, message.id, owned_items(), theme(self))
    local changed = not Decorate.samePlacements(next, s.draft)
    local previewing = self.preview ~= nil
    self.preview = nil
    if changed then
      apply(self, next)
      select(self, nil)
      play("success")
    elseif previewing then
      redraw(self)
    end
    probe(("TM_DECOR pack %s things=%d skipped=%d"):format(tostring(message.id), Decorate.thingsIn(next), #skipped))
    msg.post(GUI, "pack_applied", { id = message.id, skipped = #skipped, changed = changed })
  elseif message_id == hash("away") and self.selected and easel_chosen(self) then
    easel_stays()
  elseif message_id == hash("away") and self.selected then
    probe("TM_DECOR away " .. self.selected)
    apply(self, Decorate.putAwayWithRiders(s.draft, self.selected, theme(self)))
    select(self, nil)
    play("click")
  elseif message_id == hash("focus") then
    local p = find(s.draft, message.id)
    if p then self.glide = p.x; select(self, p.id); play("click") end
  elseif message_id == hash("finish") then
    self.preview = nil
    apply(self, Decorate.withFinish(s.draft, message.zone, message.ref))
    play("select")
    probe("TM_DECOR finish " .. message.zone .. " " .. message.ref)
  elseif message_id == hash("preview") then
    self.preview = message.ref and { zone = message.zone, ref = message.ref } or nil
    redraw(self)
    probe("TM_DECOR preview " .. tostring(message.ref))
  elseif message_id == hash("bought") then
    set_seen(self, message.ref, false)
  elseif message_id == hash("seen") then
    for _, ref in ipairs(message.refs or {}) do set_seen(self, ref, true) end
    return true
  elseif message_id == hash("cancel") then
    -- Cancel: put the draft back to the room visitors see and close without publishing. The draft is kept
    -- on the server as it is edited, so the revert is saved like any change before the editor closes.
    if s.publishing or s.cancelling then return true end
    if #self.jobs > 0 then
      s.notice = "Hold on, still working. Cancel again in a moment."
      self.work_notice = s.notice
    else
      s.notice = nil
      s.cancelling = true
      Draft.apply(s, s.published or self.arrangement or s.draft)
      s.cancel_wait = 0
      probe("TM_DECOR cancel")
    end
  elseif message_id == hash("done") then
    if #self.jobs > 0 then
      local cleanup = 0
      for _, job in ipairs(self.jobs) do
        cleanup = math.max(cleanup, job.started + job.seconds - self.clock)
      end
      s.notice = ("Hold on, still working: about %ds to go."):format(math.max(1, math.ceil(cleanup)))
      self.work_notice = s.notice
      probe("TM_DECOR hold " .. s.notice)
    else
      s.notice = nil
      self.quiet = message.quiet or self.mode == "tidy"
      Draft.finish(s)
    end
  else
    return false
  end
  send_view(self)
  return true
end

-- Frames ---------------------------------------------------------------------------------------

-- How far the view lowers so the floor's front clears the drawer (controller.ts targetRise).
local function target_rise(self, fh, center_y)
  if not self.decor or not self.drawer_view_top then return 0 end
  local _, H = css_size()
  return Camera.editor_rise(fh, center_y, H, self.drawer_view_top, Layout.FLOOR_Y - Layout.LAYOUT.depthMax)
end

-- Returns the camera's rise; while decorating the camera is the owner's to pan.
function M.update(self, dt, fh, center_y)
  local s = self.decor
  local lowered = target_rise(self, fh, center_y)
  self.lowered = lowered
  self.peek = math.min(self.peek or 0, -lowered)
  local target = lowered + (self.decor and self.peek or 0)
  -- controller.ts's tick assumes stage.ts's frame loop, which clamps the elapsed time to 0.05 s
  -- before room.update. Defold's raw dt can spike on a late frame (Done's save, the lab's screencast),
  -- and min(1, dt * 7) then jumps straight to the target: the lab saw the eased rise snap -1.49 -> 0.
  local step = math.min(dt, 0.05)
  self.rise = (self.rise or 0) + (target - (self.rise or 0)) * math.min(1, step * 7)
  if math.abs(target - self.rise) < 0.001 then self.rise = target end
  cover_floor(self)
  if Session.hooks then
    local shown = self.rise_shown
    if not shown or math.abs(self.rise - shown) > 0.0015 then
      self.rise_shown = self.rise
      probe(("TM_RISE %.4f"):format(self.rise))
    end
  end
  self.clock = (self.clock or 0) + dt
  self.bounces, self.puff_wait, self.jobs = self.bounces or {}, self.puff_wait or {}, self.jobs or {}
  Shared.puffs = Shared.puffs or {}
  show_bounces(self, dt)
  if self.band then
    go.set(self.band.url, "tint.w", self.band.pulse and Room.band_opacity(self.band.surface, self.clock * 1000) or 0.42)
  end
  if not s then
    tick_builds(self)
    if self.can_edit and self.camera_y then update_fx(self) end
    return self.rise
  end
  tick_jobs(self)
  if #self.jobs == 0 and self.work_notice then
    if s.notice == self.work_notice then s.notice = nil; send_view(self) end
    self.work_notice = nil
  end
  if self.can_edit and self.camera_y then update_fx(self) end
  if self.close_after then
    self.close_after = self.close_after - dt
    if self.close_after <= 0 and not s.publishing then
      self.close_after = nil
      M.on_message(self, hash("done"), { quiet = true })
    end
  end
  if self.glide then
    -- R2-2: the room clamps the camera to its walls every frame, so glide to the clamped target or
    -- the toolbar (and the whole room) shakes against the clamp while the camera is still.
    local ww, wh = window.get_size()
    local vw = Camera.frustum_height(ww, wh) * ww / wh
    local target = Camera.bounded_x(self.glide, vw, 0, self.width or 20)
    local gap = target - self.t.camera_x
    if math.abs(gap) < 0.02 then self.t.camera_x, self.glide = target, nil
    else self.t.camera_x = self.t.camera_x + gap * math.min(1, dt * 6); self.glide = target end
  end
  local slug = self.view.slug
  Draft.update(s, dt, function(placements, version, reply)
    self.net:request({ method = "PUT", path = "api/rooms/" .. slug .. "/draft", headers = { ["Content-Type"] = "application/json" },
      body = Draft.encode(placements, version), done = function(r)
        probe("TM_DECOR draft " .. tostring(r.status))
        reply(r.outcome == "ok" and r.status or (r.status or 0), decode(r.body))
      end })
  end, function(version, reply)
    self.net:request({ method = "POST", path = "api/rooms/" .. slug .. "/publish", headers = { ["Content-Type"] = "application/json" },
      body = version and ('{"version":' .. version .. "}") or "{}", done = function(r)
        probe("TM_DECOR publish " .. tostring(r.status))
        reply(r.status or 0, decode(r.body))
      end })
  end)
  if s.changed then
    s.changed = false
    redraw(self)
  end
  keep_flush(self)
  watch_online(self, dt)
  if s.cancelling then
    -- Wait for the revert to reach the server (Draft.update does the saving), then close as it was.
    s.cancel_wait = (s.cancel_wait or 0) + dt
    local saved = not s.inflight and not s.timer and not Draft.dirty(s)
    if saved or s.cancel_wait > 12 then
      s.cancelling, s.cancel_wait = nil, nil
      if saved then
        local placements = s.published or s.draft
        leave(self)
        self.arrangement = placements
        self.redraw()
        cover_floor(self)
        play("close")
        msg.post(GUI, "toast", { tone = "info", text = "Changes cancelled. Your room is as it was." })
        probe("TM_DECOR cancelled")
        return self.rise
      end
      s.notice = "Your changes could not be cancelled just now. Try again, or press Done to keep them."
      send_view(self)
    end
  end
  if s.finished then
    local f = s.finished
    s.finished = nil
    if f.ok and not f.stay then
      local placements = s.draft
      local quiet = self.quiet
      local builds = not quiet and Decorate.buildChanges(s.published, placements, theme(self)) or {}
      leave(self)
      self.arrangement = placements
      for _, p in ipairs(builds) do
        start_job(self, p.id, "build", Decorate.buildSecondsFor(p.ref))
      end
      if #self.jobs > 1 then
        local seconds = 0
        for _, job in ipairs(self.jobs) do seconds = seconds + job.seconds end
        self.build_batch = { done = 0, total = #self.jobs, worked = 0, seconds = seconds }
      end
      self.redraw()
      cover_floor(self)
      if not quiet then
        play("confirm-03")
        msg.post(GUI, "toast", { tone = "success", text = Session.in_demo and "Saved on this device. Create an account to keep it for good."
          or "Saved! Visitors will see your room like this." })
      end
      return self.rise
    end
    if not f.ok and f.why == "conflict" and not f.stay then
      -- Another tab (or account) moved the draft on. Done would only fail the same way again and the
      -- notice says to reopen Decorate, which needs a way out: close it, keeping the room visitors see.
      -- Nothing is lost: Done publishes only once every change here has been saved.
      local notice = s.notice
      leave(self)
      self.redraw()
      cover_floor(self)
      play("error")
      msg.post(GUI, "toast", { text = notice, error = true })
      return self.rise
    end
  end
  -- Replies land between frames, so compare with what the drawer was last told.
  if self.decor then
    local hist = self.history and ((#self.history.undo) .. ":" .. (#self.history.redo)) or "0:0"
    local sig = s.state .. tostring(s.notice) .. tostring(s.publishing) .. #self.jobs .. hist
    if sig ~= self.view_sig then self.view_sig = sig; send_view(self) end
  end
  -- The toolbar rides above the selected thing.
  if self.selected and not self.carry then
    local it = item_of(self, self.selected)
    if it then
      local x, y = world_to_css(self, it.x, it.y + it.h / 2)
      local key = math.floor(x) .. ":" .. math.floor(y)
      if key ~= self.toolbar_at then
        self.toolbar_at = key
        msg.post(GUI, "toolbar", { x = x, y = y })
        probe(("TM_TOOLBAR %s %.0f,%.0f"):format(self.selected, x, y))
      end
    end
  end
  return self.rise
end

-- Input ----------------------------------------------------------------------------------------

local function pick(self, wx, wy)
  local best
  for _, it in ipairs(self.items or {}) do
    if not it.cover and it.go and it.placement.kind == "prop" and not job_of(self, it.id) and find(self.decor.draft, it.id)
      and math.abs(wx - it.x) <= it.w / 2 and math.abs(wy - it.y) <= it.h / 2
      and (not best or it.z > best.z) then best = it end
  end
  return best
end

local function world_at(self, sx, sy)
  local ww, wh = window.get_size()
  return Camera.world_point(sx, sy, ww, wh, self.t.camera_x, self.camera_y)
end

local function carry_move(self, c, sx, sy)
  c.pointer_x, c.pointer_y = sx, sy
  c.camera_x, c.camera_y, c.drawer_top = self.t.camera_x, self.camera_y, self.drawer_top
  local over = over_drawer(self, sy)
  local wx, wy = world_at(self, sx, sy)
  local th = theme(self)
  local placement, surface = carried_to(self, c, wx, wy)
  c.placement = placement
  local landing = Decorate.landing(th, self.decor.draft, placement)
  if c.kind == "move" and c.over ~= over then msg.post(GUI, "catch", { state = over and "over" or "on" }) end
  c.over = over
  show_ghost(self, placement, landing, surface, over)
end

-- A held pointer still needs a fresh preview when the viewport moves underneath it.
function M.refresh_placement(self)
  local c = self.carry or self.armed_press
  if not c or not c.pointer_x or (self.pan and self.pan.moved) then return end
  if c.camera_x ~= self.t.camera_x or c.camera_y ~= self.camera_y or c.drawer_top ~= self.drawer_top then
    carry_move(self, c, c.pointer_x, c.pointer_y)
  end
end

local function carry_end(self, c, sx, sy)
  self.carry = nil
  if c.kind == "move" and c.moved then msg.post(GUI, "catch", {}) end
  drop_ghost(self)
  set_hidden(self, nil)
  local s = self.decor
  local placement = c.placement
  if not c.moved then
    select(self, self.selected ~= placement.id and placement.id or nil)
    return
  end
  if over_drawer(self, sy) then
    if c.kind == "move" and placement.ref == Decorate.EASEL then
      return easel_stays()
    elseif c.kind == "move" then
      probe("TM_DECOR away " .. placement.id .. " drawer")
      apply(self, Decorate.putAwayWithRiders(s.draft, placement.id, theme(self)))
      select(self, nil)
      play("click")
    end
    return
  end
  -- The release can arrive without a final motion event, or after the camera has eased.
  placement = carried_to(self, c, world_at(self, sx, sy))
  local th = theme(self)
  local outcome = Decorate.drop(th, s.draft, placement, c.kind)
  local spot = outcome.placement
  local blocked = outcome.blocked or {}
  if outcome.action ~= "place" then
    -- Keep a new item selected for another try. Existing things return to their original spot.
    if outcome.action == "drawer" then
      self.armed = placement.ref
      probe("TM_DECOR returned " .. placement.ref)
      msg.post(GUI, "returned", { ref = placement.ref, retry = true })
      play("close")
    else
      probe("TM_DECOR stay " .. placement.id)
      select(self, placement.id)
      play("blip")
    end
    return
  end
  local size = ("%.2f"):format(spot.size or 1)
  local d = ("%.2f"):format(spot.d or 0)
  if #blocked > 0 then probe(("TM_DECOR blocked %s %s"):format(spot.id, table.concat(blocked, " "))) end
  local slid = (placement.zone == "top" or placement.zone == "wall") and spot.zone == placement.zone
    and (math.abs((spot.x or 0) - (placement.x or 0)) > 1e-6
      or math.abs((spot.y or 0) - (placement.y or 0)) > 1e-6)
  local function slide_probe()
    probe(("TM_DECOR slid %s %.3f %.2f"):format(spot.id, spot.x, spot.d or 0))
    play("blip")
  end
  if c.kind == "new" then
    if not Decorate.canPlaceNew(placement.ref, s.draft, owned_count(placement.ref)) then
      probe("TM_DECOR returned " .. placement.ref)
      msg.post(GUI, "returned", { ref = placement.ref })
      play("close")
      return
    end
    local list = {}
    for i, p in ipairs(s.draft) do list[i] = p end
    list[#list + 1] = spot
    self.armed = nil
    msg.post(GUI, "prop_placed")
    apply(self, list, spot.zone == "top" and spot.id or nil)
    set_seen(self, placement.ref, true)
    select(self, nil)
    if slid then slide_probe() else play("click") end
    probe(("TM_DECOR drop %s %s %.3f d=%s size=%s"):format(spot.ref, spot.zone, spot.x, d, size))
    return
  end
  apply(self, Decorate.moveWithRiders(s.draft, spot, th), spot.id)
  select(self, spot.id)
  if slid then slide_probe() else play("jump") end
  probe(("TM_DECOR move %s %s %.3f d=%s size=%s"):format(spot.ref, spot.zone, spot.x, d, size))
end

local KEYS = { [hash("left")] = { "x", -0.1 }, [hash("right")] = { "x", 0.1 }, [hash("up")] = { "y", 0.1 }, [hash("down")] = { "y", -0.1 } }

-- PersonalRoom.tsx onKey: with a thing selected, Escape lets go, Delete or Backspace puts it away,
-- F flips it and the arrows nudge it (up/down also move a floor thing back and forward in depth).
local function on_key(self, action_id, action)
  if action_id == hash("ctrl") then self.ctrl = action.pressed; return end
  if not action.pressed then return end
  if self.mode ~= "decorate" then return end
  -- Ctrl/Cmd+Z undoes, Ctrl/Cmd+Shift+Z redoes (the page publishes Shift); the tab-line buttons post
  -- the same two messages.
  if action_id == hash("undo_key") then
    if self.ctrl then
      local shift = html5 and html5.run("window.__tmShift?'1':''") == "1"
      M.on_message(self, hash(shift and "redo" or "undo"), {})
    end
    return
  end
  if not self.selected then return end
  if action_id == hash("back") then return select(self, nil) end
  if action_id == hash("delete") or action_id == hash("backspace") then return M.on_message(self, hash("away"), {}) end
  if action_id == hash("flip") then return M.on_message(self, hash("flip"), {}) end
  local k = KEYS[action_id]
  local p = k and find(self.decor.draft, self.selected)
  local th = theme(self)
  -- Up is further back (smaller d), down is nearer the front.
  local depth = p and p.zone == "floor" and k[1] == "y"
  local next = p and (depth and Decorate.nudgedDepth(th, self.decor.draft, p, -k[2])
    or Decorate.nudged(th, self.decor.draft, p, k[1], k[2]))
  if next then
    apply(self, Decorate.moveWithRiders(self.decor.draft, next, th))
    send_view(self)
    local axis = depth and "d" or k[1]
    probe(("TM_DECOR nudge %s %s=%.3f"):format(next.id, axis, next[axis] or 0))
  end
end

-- Returns true when decorating takes the input.
function M.on_input(self, action_id, action)
  if not self.decor then return false end
  if self.decor.publishing and not self.decor.stay then return true end
  local PRESS = hash("press")
  if action_id ~= nil and action_id ~= PRESS then
    on_key(self, action_id, action)
    return true
  end
  local sx, sy = action.screen_x, action.screen_y
  if action_id == PRESS or self.carry or (self.armed_press and not self.armed_press.panned) then
    sx, sy = Screen.placement_point(action)
  end
  local c = self.carry
  if c then
    if action_id == nil or (action_id == PRESS and not action.released) then
      if not c.moved and math.abs(sx - c.sx) + math.abs(sy - c.sy) >= DRAG_PX * Screen.display_scale() then
        c.moved = true
        self.glide = nil
        local hide = { [c.placement.id] = true }
        for _, r in ipairs(Decorate.ridersOf(c.placement.id, self.decor.draft)) do hide[r.id] = true end
        set_hidden(self, hide)
        draw_outline(self)
        msg.post(GUI, "toolbar", { hide = true })
        play("click")
      end
      if c.moved then carry_move(self, c, sx, sy) end
    elseif action_id == PRESS and action.released then
      carry_end(self, c, sx, sy)
    end
    return true
  end
  if self.armed and action_id == PRESS and action.released and self.armed_press then
    local gesture = self.armed_press
    self.armed_press, self.pan = nil, nil
    if not gesture.panned and not over_drawer(self, sy) then
      if Decorate.canPlaceNew(self.armed, self.decor.draft, owned_count(self.armed)) then
        carry_end(self, gesture, sx, sy)
      else
        drop_ghost(self)
      end
    else
      drop_ghost(self)
    end
    return true
  end
  if action_id == PRESS and action.pressed then
    if self.armed then
      local zone = Decorate.zoneFor(theme(self), self.armed)
      if not zone then return true end
      local c = { kind = "new", moved = true, sx = sx, sy = sy,
        placement = { id = Decorate.newPlacementId(), kind = "prop", ref = self.armed, zone = zone, x = self.t.camera_x } }
      self.armed_press = c
      self.pan = { lx = c.sx, ly = c.sy, moved = false }
      carry_move(self, c, c.sx, c.sy)
      return true
    end
    if self.decor.notice then self.decor.notice = nil; send_view(self) end
    local wx, wy = world_at(self, sx, sy)
    -- Tidying only cleans; decorating never touches messes. Anything else under the finger pans.
    if self.mode == "tidy" then
      local cx, cy = to_css(sx, sy)
      local mess = mess_at(self, cx, cy)
      if mess then
        select(self, nil)
        if not job_of(self, mess.id) then clean_now(self, mess.id, nil, not first_clean_done(self)) end
        send_view(self)
        return true
      end
      self.pan = { lx = sx, ly = sy, moved = false, dismissing = self.selected ~= nil }
      return true
    end
    local hit = pick(self, wx, wy)
    if hit then
      local zone, anchor_y = hit.placement.zone, hit.y
      if zone == "floor" then anchor_y = hit.y - hit.h / 2 end
      if zone == "ceiling" then anchor_y = Layout.CEILING_Y end
      self.carry = { kind = "move", placement = hit.placement, sx = sx, sy = sy,
        grab_x = hit.x - wx, grab_y = anchor_y - wy, moved = false }
    else
      self.pan = { lx = sx, ly = sy, moved = false }
    end
    return true
  end
  local p = self.pan
  if p and action_id == nil then
    local gesture = self.armed_press
    if gesture and not p.moved then
      local travel = math.abs(sx - gesture.sx) + math.abs(sy - gesture.sy)
      if travel < DRAG_PX * Screen.display_scale() then
        carry_move(self, gesture, sx, sy)
        return true
      end
      gesture.panned = true
      drop_ghost(self)
    end
    local dx, dy = sx - p.lx, sy - p.ly
    p.lx, p.ly = sx, sy
    if math.abs(dx) > 1 or math.abs(dy) > 1 then p.moved = true end
    local ww, wh = window.get_size()
    local per = Camera.frustum_height(ww, wh) / wh
    local vw = Camera.frustum_height(ww, wh) * ww / wh
    -- A downward drag looks back up the wall, as far as the room's normal view.
    self.peek = math.max(0, math.min(-(self.lowered or 0), (self.peek or 0) - dy * per))
    self.glide = nil
    self.t.camera_x = Camera.bounded_x(self.t.camera_x - dx * per, vw, 0, self.width)
    return true
  end
  if p and action_id == PRESS and action.released then
    self.pan = nil
    if not p.moved then
      select(self, nil)
      if not p.dismissing and self.mode == "tidy" then
        offer_wear(self, world_at(self, sx, sy))
        send_view(self)
      end
    end
    return true
  end
  return action_id == PRESS
end

return M

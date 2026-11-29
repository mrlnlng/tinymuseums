-- Decorating the owner's room, for main/room/room.script (PersonalRoom.tsx and decorate/controller.ts):
-- Decorate loads the draft (GET /api/rooms/<slug>; the wallet is Session.wallet), the view lowers so the floor clears
-- the drawer, things are placed from the drawer, picked up and carried (a ghost shows where they land,
-- the drawer takes them back), flipped and put away; the draft saves itself (lua/decor_draft.lua) and
-- Done publishes it. The drawer and its buttons are main/room/decor.gui_script ("#decor").
local Decorate = require "lua.decorate"
local Draft = require "lua.decor_draft"
local Room = require "lua.room"
local Camera = require "lua.camera"
local Shared = require "main.room.shared"
local Session = require "main.session"

local M = {}
local GUI = "#decor"
local AUDIO = "bootstrap:/audio#audio"
local FLOOR_FRONT_Y, GAP_ABOVE_DRAWER = -0.95, 0.05
local DRAG_PX, MAX_TILT, LIFT = 6, 0.2, 0.16
local SHADOW = vmath.vector4(0x3a / 255, 0x1d / 255, 0x12 / 255, 1)

local function play(name) msg.post(AUDIO, "play", { name = name }) end
local function probe(line)
  if html5 then html5.run("console.log(" .. string.format("%q", line) .. ")") else print(line) end
end
local function decode(body)
  local ok, v = pcall(json.decode, body or "")
  return ok and v or nil
end

local function css_size()
  return sys.get_config_int("display.width", 390), sys.get_config_int("display.height", 844)
end

-- Screen pixels (origin bottom left) to CSS px from the top left, and world to CSS px.
local function to_css(sx, sy)
  local ww, wh = window.get_size()
  local W, H = css_size()
  return sx / ww * W, (1 - sy / wh) * H
end
local function world_to_css(self, x, y)
  local W, H = css_size()
  local ww, wh = window.get_size()
  local fh = Camera.frustum_height(ww, wh)
  local per = H / fh
  return W / 2 + (x - self.t.camera_x) * per, H / 2 - (y - self.camera_y) * per
end

local function theme(self) return Decorate.sizedTheme(Decorate.COZY, self.width) end

local function view_range(self)
  local ww, wh = window.get_size()
  local half = Camera.frustum_height(ww, wh) * ww / wh / 2
  return { left = self.t.camera_x - half, right = self.t.camera_x + half }
end

-- What the economy service last said the member owns (Session.wallet), read fresh each time.
local function owned_items() return Session.wallet and Session.wallet.items or {} end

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
  local out = {}
  for _, ref in ipairs(Decorate.trayPropIds(owned_items(), {})) do if not self.seen[ref] then out[ref] = true end end
  return out
end

local function send_view(self)
  local s = self.decor
  local w = Session.wallet or {}
  Shared.view = { placements = s.draft, items = owned_items(), state = s.state,
    can_undo = #s.history > 0, saving = s.publishing == true, notice = s.notice,
    balance = w.balance or 0, is_member = w.is_member == true, width = self.width, new_refs = new_refs(self) }
  msg.post(GUI, "draft")
end

local function item_of(self, id)
  for _, it in ipairs(self.items or {}) do if it.id == id and not it.cover then return it end end
end

-- The dashed outline round the selected thing (cozy.ts drawOutline).
local function draw_outline(self)
  for _, id in ipairs(self.outline or {}) do go.delete(id) end
  self.outline = {}
  local it = self.selected and item_of(self, self.selected)
  if not it or self.carry then return end
  local spec = Decorate.COZY.props[it.placement.ref]
  if not spec then return end
  local hw, hh = spec.width / 2 + 0.08, it.h / 2 + 0.08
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

local function select(self, id)
  self.selected = id
  draw_outline(self)
  self.toolbar_at = nil
  if not id then msg.post(GUI, "toolbar", { hide = true }) end
end

-- Every change goes through here, so it can be undone; a new thing out counts for the letters.
local function apply(self, next, landed)
  local s = self.decor
  local before = {}
  for _, p in ipairs(s.draft) do if p.kind == "prop" then before[p.id] = true end end
  local hearts = Decorate.cozyLevel(next).hearts
  Draft.apply(s, next)
  for _, p in ipairs(next) do
    if p.kind == "prop" and not before[p.id] then msg.post("bootstrap:/quests#quests", "quest", { kind = "place-decoration" }); break end
  end
  if hearts > self.best_hearts then
    self.best_hearts = hearts
    play("harp")
    msg.post(GUI, "toast", { text = ("Your room is a %d-star room now!"):format(Decorate.roomStars(Decorate.cozyLevel(next)).stars) })
  end
  if landed then self.bounce = { id = landed, t = 0 } end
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

-- Where a carried thing lands with the pointer at a world point (PersonalRoom.tsx carriedTo).
local function carried_to(self, carry, wx, wy)
  local plain = copy(carry.placement)
  plain.y, plain.on = nil, nil
  local ref = plain.ref
  local prop = Decorate.COZY.props[ref]
  local exclude = { [plain.id] = true }
  for _, r in ipairs(Decorate.ridersOf(plain.id, self.decor.draft)) do exclude[r.id] = true end
  if prop and prop.rests then
    local rest = Decorate.restAt(ref, wx, wy, self.decor.draft, exclude)
    if rest then
      local surface
      for _, s in ipairs(Decorate.surfacesIn(self.decor.draft, exclude)) do
        if s.parentId == rest.on and s.y == rest.y then surface = s end
      end
      return copy(plain, { zone = "top", x = rest.x, y = rest.y, on = rest.on }), surface
    end
    return copy(plain, { zone = "floor", x = Decorate.clampX(theme(self), ref, "floor", wx) })
  end
  local zone = Decorate.zoneAt(Decorate.COZY, ref, wy) or plain.zone
  local x = Decorate.clampX(theme(self), ref, zone, wx)
  if zone == "wall" then return copy(plain, { zone = zone, x = x, y = Decorate.clampY(ref, wy - Decorate.propHeight(ref) / 2) }) end
  return copy(plain, { zone = zone, x = x })
end

local function drop_ghost(self)
  for _, id in ipairs(self.ghosts or {}) do go.delete(id) end
  self.ghosts = {}
end

-- The carried thing, lifted and tilting, its landing shadow and the band it lands in (cozy.ts ghost, highlight).
local function show_ghost(self, placement, valid, tilt, surface)
  drop_ghost(self)
  local all = { placement }
  for _, p in ipairs(self.decor.draft) do if p.id ~= placement.id then all[#all + 1] = p end end
  local items = Room.items(all, self.width)
  local it
  for _, i in ipairs(items) do if i.id == placement.id then it = i end end
  if not it then return end
  local a = valid and 0.96 or 0.42
  local id = self.spawn(it.image, it.x, it.y + LIFT, 1.5, it.w * 1.06, it.h * 1.06, it.flip, vmath.vector4(a, a, a, a))
  go.set_rotation(vmath.quat_rotation_z(tilt), id)
  self.ghosts[#self.ghosts + 1] = id
  local base = it.y - it.h / 2
  local on_wall = placement.zone == "wall"
  local sa = valid and 0.22 or 0.08
  self.ghosts[#self.ghosts + 1] = self.spawn("soft", placement.x + (on_wall and 0.06 or 0), on_wall and it.y - 0.06 or base + 0.02, 1.48,
    it.w * 0.9 * 1.6, (on_wall and it.h * 0.9 or 0.22) * 1.6, false, vmath.vector4(SHADOW.x * sa, SHADOW.y * sa, SHADOW.z * sa, sa))
  local zones = Decorate.COZY.zones
  local band = zones[placement.zone]
  if surface or band then
    local minX = surface and surface.minX or band.minX
    local maxX = surface and surface.maxX or math.min(band.maxX, self.width - 0.3)
    local bottom, top, z
    if surface then bottom, top, z = surface.y - 0.03, surface.y + 0.09, 0.6
    elseif placement.zone == "wall" then bottom, top, z = band.minY or 0.25, band.maxY or 3.8, -0.05
    else bottom, top, z = Decorate.COZY.floorY - 0.35, Decorate.COZY.floorY + 0.85, 0.02 end
    local c = valid and vmath.vector4(0x7f / 255, 0xcf / 255, 0x93 / 255, 1) or vmath.vector4(0xe0 / 255, 0x70 / 255, 0x5b / 255, 1)
    self.ghosts[#self.ghosts + 1] = self.spawn("white", (minX + maxX) / 2, (bottom + top) / 2, z, maxX - minX, top - bottom, false, c * 0.18)
  end
end

local function set_hidden(self, ids)
  self.hidden = ids
  for _, it in ipairs(self.items or {}) do
    if it.go then
      local hide = ids and ids[it.id]
      for _, gid in ipairs(it.extras or { it.go }) do msg.post(gid, hide and "disable" or "enable") end
    end
  end
end

local function redraw(self)
  local p = self.preview
  self.arrangement = p and Decorate.withFinish(self.decor.draft, p.zone, p.ref) or self.decor.draft
  self.redraw()
  if self.hidden then set_hidden(self, self.hidden) end
  draw_outline(self)
end

local function over_drawer(self, sy)
  if not self.drawer_top then return false end
  local _, y = to_css(0, sy)
  return y >= self.drawer_top
end

-- Messages -------------------------------------------------------------------------------------

local function enter(self)
  if self.decor or self.entering then return end
  self.entering = true
  local slug = self.view.slug
  self.net:request({ path = "api/rooms/" .. slug, done = function(r)
    local body = r.outcome == "ok" and decode(r.body) or nil
    if type(body) ~= "table" then
      self.entering = false
      play("error")
      msg.post(GUI, "toast", { text = "Your room could not be opened for decorating just now.", error = true })
      return probe("TM_DECOR fail " .. tostring(r.status))
    end
    local draft = type(body.draft) == "table" and body.draft or self.arrangement
    local kept = {}
    for _, p in ipairs(draft) do if not Decorate.isRemovedProceduralFish(p.ref) then kept[#kept + 1] = p end end
    self.entering = false
    self.decor = Draft.new(kept, type(body.draftVersion) == "number" and body.draftVersion or nil)
    self.best_hearts = Decorate.cozyLevel(kept).hearts
    self.peek, self.edit_x = 0, self.t.camera_x
    redraw(self)
    msg.post(GUI, "show", { mode = "edit" })
    send_view(self)
    play("open")
    probe(("TM_DECOR edit things=%d items=%d version=%s"):format(Decorate.thingsIn(kept), #owned_items(), tostring(self.decor.version)))
  end })
end

local function leave(self)
  self.preview = nil
  drop_ghost(self)
  set_hidden(self, nil)
  self.carry, self.pan = nil, nil
  select(self, nil)
  self.decor = nil
  self.drawer_top = nil
  msg.post(GUI, "show", { mode = "idle" })
end

local function place_new(self, ref)
  local s = self.decor
  if not Decorate.canPlaceNew(ref, s.draft) then
    if Decorate.thingsIn(s.draft) >= Decorate.THING_LIMIT then
      s.notice = ("Your room holds %d things at most. Put something away to make space."):format(Decorate.THING_LIMIT)
      send_view(self)
    end
    return
  end
  local next = Decorate.placeNew(ref, s.draft, self.t.camera_x, view_range(self), nil, theme(self))
  if not next then return end
  local list = {}
  for i, p in ipairs(s.draft) do list[i] = p end
  list[#list + 1] = next
  apply(self, list, next.id)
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
  play("harp")
  msg.post(GUI, "toast", { text = ("You knocked through! Welcome to your %s."):format(size.label:lower()) })
  self.glide = before + 1
  probe(("TM_DECOR knock %s width=%s"):format(size.id, tostring(size.width)))
  if M.puff_world then M.puff_world(self, before, 1.5, true) end
end

function M.on_message(self, message_id, message)
  if message_id == hash("decorate") then enter(self); return true end
  if message_id == hash("wallet") then
    if self.can_edit then wallet_changed(self) end
    if self.decor then send_view(self) end
    return true
  end
  if message_id == hash("drawer") then self.drawer_top, self.drawer_h = message.top, message.height - message.top; return true end
  local s = self.decor
  if not s then return false end
  if message_id == hash("place") then place_new(self, message.ref)
  elseif message_id == hash("carry") then
    local zone = Decorate.zoneFor(Decorate.COZY, message.ref)
    if zone and Decorate.canPlaceNew(message.ref, s.draft) then
      self.carry = { kind = "new", placement = { id = Decorate.newPlacementId(), kind = "prop", ref = message.ref, zone = zone, x = self.t.camera_x },
        sx = message.x, sy = message.y, lx = message.x, moved = true, tilt = 0 }
      play("click")
    end
  elseif message_id == hash("undo") then
    if Draft.undo(s) then select(self, nil); play("click") end
  elseif message_id == hash("flip") and self.selected then
    local p = find(s.draft, self.selected)
    if p then apply(self, Decorate.moveWithRiders(s.draft, copy(p, { flip = not p.flip })), p.id); play("click") end
  elseif message_id == hash("away") and self.selected then
    apply(self, Decorate.putAwayWithRiders(s.draft, self.selected))
    select(self, nil)
    play("click")
  elseif message_id == hash("focus") then
    local p = find(s.draft, message.id)
    if p then self.glide = p.x; select(self, p.id); play("click") end
  elseif message_id == hash("finish") then
    self.preview = nil
    apply(self, Decorate.withFinish(s.draft, message.zone, message.ref))
    play("select")
  elseif message_id == hash("preview") then
    self.preview = message.ref and { zone = message.zone, ref = message.ref } or nil
    redraw(self)
    probe("TM_DECOR preview " .. tostring(message.ref))
  elseif message_id == hash("bought") then
    set_seen(self, message.ref, false)
  elseif message_id == hash("done") then
    s.notice = nil
    Draft.finish(s)
  else
    return false
  end
  send_view(self)
  return true
end

-- Frames ---------------------------------------------------------------------------------------

-- How far the view lowers so the floor's front clears the drawer (controller.ts targetRise).
local function target_rise(self, fh, center_y)
  if not self.decor or not self.drawer_h then return 0 end
  local _, H = css_size()
  local share = 1 - math.min(0.6, self.drawer_h / H) - GAP_ABOVE_DRAWER
  return math.min(0, FLOOR_FRONT_Y + share * fh - fh / 2 - center_y)
end

-- Returns the camera's rise; while decorating the camera is the owner's to pan.
function M.update(self, dt, fh, center_y)
  local s = self.decor
  local lowered = target_rise(self, fh, center_y)
  self.lowered = lowered
  self.peek = math.min(self.peek or 0, -lowered)
  local target = lowered + (self.decor and self.peek or 0)
  self.rise = (self.rise or 0) + (target - (self.rise or 0)) * math.min(1, dt * 7)
  if math.abs(target - self.rise) < 0.001 then self.rise = target end
  if not s then return self.rise end
  if self.glide then
    local gap = self.glide - self.t.camera_x
    if math.abs(gap) < 0.02 then self.t.camera_x, self.glide = self.glide, nil
    else self.t.camera_x = self.t.camera_x + gap * math.min(1, dt * 6) end
  end
  local before = s.state .. tostring(s.notice) .. tostring(s.publishing) .. #s.history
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
  if s.finished then
    local f = s.finished
    s.finished = nil
    if f.ok then
      local placements = s.draft
      leave(self)
      self.arrangement = placements
      self.redraw()
      play("harp")
      msg.post(GUI, "toast", { text = "Saved! Visitors will see your room like this." })
      return self.rise
    end
  end
  if self.decor and before ~= s.state .. tostring(s.notice) .. tostring(s.publishing) .. #s.history then send_view(self) end
  -- The toolbar rides above the selected thing.
  if self.selected and not self.carry then
    local it = item_of(self, self.selected)
    if it then
      local x, y = world_to_css(self, it.x, it.y + it.h / 2)
      local key = math.floor(x) .. ":" .. math.floor(y)
      if key ~= self.toolbar_at then self.toolbar_at = key; msg.post(GUI, "toolbar", { x = x, y = y }) end
    end
  end
  return self.rise
end

-- Input ----------------------------------------------------------------------------------------

local function pick(self, wx, wy)
  local best
  for _, it in ipairs(self.items or {}) do
    if not it.cover and it.go and it.placement.kind == "prop"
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
  local dt = 1 / 60
  local velocity = (sx - c.lx) / window.get_display_scale() / (dt * 1000)
  c.tilt = c.tilt + (math.max(-MAX_TILT, math.min(MAX_TILT, -velocity * 0.12)) - c.tilt) * 0.35
  c.lx = sx
  local over = over_drawer(self, sy)
  local wx, wy = world_at(self, sx, sy)
  local placement, surface = carried_to(self, c, wx, wy)
  c.placement = placement
  c.over = over
  show_ghost(self, placement, not over, c.tilt, surface)
end

local function carry_end(self, c, sy)
  self.carry = nil
  drop_ghost(self)
  set_hidden(self, nil)
  local s = self.decor
  local placement = c.placement
  if not c.moved then
    select(self, self.selected ~= placement.id and placement.id or nil)
    return
  end
  if over_drawer(self, sy) then
    if c.kind == "move" then
      apply(self, Decorate.putAwayWithRiders(s.draft, placement.id))
      select(self, nil)
      play("click")
    end
    return
  end
  if c.kind == "new" then
    if not Decorate.canPlaceNew(placement.ref, s.draft) then return end
    local list = {}
    for i, p in ipairs(s.draft) do list[i] = p end
    list[#list + 1] = placement
    apply(self, list, placement.id)
    set_seen(self, placement.ref, true)
    select(self, nil)
    play("click")
    probe("TM_DECOR drop " .. placement.ref .. " " .. placement.zone .. " " .. placement.x)
    return
  end
  apply(self, Decorate.moveWithRiders(s.draft, placement), placement.id)
  select(self, placement.id)
  play("jump")
  probe("TM_DECOR move " .. placement.ref .. " " .. placement.zone .. " " .. placement.x)
end

-- Returns true when decorating takes the input.
function M.on_input(self, action_id, action)
  if not self.decor then return false end
  local PRESS = hash("press")
  local c = self.carry
  if c then
    if action_id == nil or (action_id == PRESS and not action.released) then
      if not c.moved and math.abs(action.screen_x - c.sx) + math.abs(action.screen_y - c.sy) >= DRAG_PX * window.get_display_scale() then
        c.moved = true
        local hide = { [c.placement.id] = true }
        for _, r in ipairs(Decorate.ridersOf(c.placement.id, self.decor.draft)) do hide[r.id] = true end
        set_hidden(self, hide)
        draw_outline(self)
        msg.post(GUI, "toolbar", { hide = true })
        play("click")
      end
      if c.moved then carry_move(self, c, action.screen_x, action.screen_y) end
    elseif action_id == PRESS and action.released then
      carry_end(self, c, action.screen_y)
    end
    return true
  end
  if action_id == PRESS and action.pressed then
    self.decor.notice = nil
    local wx, wy = world_at(self, action.screen_x, action.screen_y)
    local hit = pick(self, wx, wy)
    if hit then
      self.carry = { kind = "move", placement = hit.placement, sx = action.screen_x, sy = action.screen_y, lx = action.screen_x, moved = false, tilt = 0 }
    else
      self.pan = { lx = action.screen_x, ly = action.screen_y, moved = false }
    end
    return true
  end
  local p = self.pan
  if p and action_id == nil then
    local dx, dy = action.screen_x - p.lx, action.screen_y - p.ly
    p.lx, p.ly = action.screen_x, action.screen_y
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
    if not p.moved then select(self, nil) end
    return true
  end
  return action_id == PRESS
end

return M

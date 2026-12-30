-- The game Studio's Doors screen (SA-09/10/11): the web /studio/doors wall, fields, table and
-- publish flow (apps/web/src/features/studio/components/DoorEditor.tsx), as a pure layout plus the
-- editor's own state. No Defold calls and no HTTP, so test/studio_doors_test.lua runs it under LuaJIT;
-- main/studio/studio.gui_script paints the ops with main/pond/ops.lua and sends the requests.
local Model = require "lua.studio_doors_model"
local HallDoors = require "lua.hall_doors"
local NpcCast = require "lua.npc_cast"

local M = {}

M.SECTION = "doors"
M.PATH = "api/studio/doors"
M.GROUP = "tm-studio-doors"

-- The two page fields the game overlays on HTML5: the sign and, for a hall door with a guide, the
-- guide's lines. Both save when the field is left (the game commits them on Enter or on the next
-- action), never on every keystroke.
M.FIELDS = {
  { id = "label", tag = "input", max = 40, placeholder = "No sign", label = "Sign above it" },
  { id = "lines", tag = "textarea", max = 1440, placeholder = "One line each", label = "What they say" },
}

M.C = {
  wall = { 1, 0.945, 0.824, 1 },
  card = { 1, 0.98, 0.941, 1 },
  border = { 0.925, 0.843, 0.698, 1 },
  ink = { 0.427, 0.251, 0.180, 1 },
  soft = { 0.604, 0.451, 0.380, 1 },
  script = { 0.761, 0.133, 0.322, 1 },
  pill = { 1, 0.937, 0.514, 1 },
  pill_edge = { 0.847, 0.643, 0.109, 1 },
  bad = { 0.753, 0.325, 0.227, 1 },
  warn = { 1, 0.851, 0.780, 1 },
  warn_ink = { 0.541, 0.227, 0.133, 1 },
  live = { 0.831, 0.918, 0.851, 1 },
  live_ink = { 0.184, 0.353, 0.239, 1 },
  white = { 1, 1, 1, 1 },
  hall_wall = { 0.455, 0.086, 0.2, 1 },
  hall_ink = { 0.992, 0.922, 0.784, 1 },
  atelier = { 0.227, 0.059, 0.071, 1 },
  pond = { 0.749, 0.89, 0.949, 1 },
  pond_ink = { 0.141, 0.251, 0.173, 1 },
}

local DOOR_COLORS = {
  gallery = { body = { 0.78, 0.22, 0.34, 1 }, trim = { 0.95, 0.78, 0.33, 1 }, panel = { 0.56, 0.12, 0.24, 1 } },
  forest = { body = { 0.30, 0.47, 0.27, 1 }, trim = { 0.68, 0.55, 0.29, 1 }, panel = { 0.19, 0.33, 0.19, 1 } },
  front = { body = { 0.86, 0.56, 0.62, 1 }, trim = { 0.99, 0.88, 0.72, 1 }, panel = { 0.68, 0.37, 0.45, 1 } },
}

local function text_op(ops, x, y, s, font, px, color, pivot)
  if s == nil or s == "" then return end
  ops[#ops + 1] = { k = "text", x = x, y = y, s = s, font = font, px = px, color = color, pivot = pivot or "nw" }
end

local function box_op(ops, r, color, radius, layer)
  ops[#ops + 1] = { k = "box", r = r, color = color, radius = radius or 0, layer = layer }
end

local function hit(hits, h) hits[#hits + 1] = h end

local function button_width(measure, label, h)
  return measure("ui", label, math.max(14, h * 0.36)) + h * 1.1
end

-- `kind`: primary (pink), normal (yellow), quiet (card), danger (warm red), dark.
local function button(measure, ops, hits, x, y, w, h, label, kind, action, data, enabled, C)
  local bg, fg = C.pill, C.ink
  if kind == "primary" then bg, fg = C.script, C.white end
  if kind == "quiet" then bg, fg = C.card, C.ink end
  if kind == "danger" then bg, fg = C.warn, C.warn_ink end
  if kind == "dark" then bg, fg = C.ink, C.card end
  box_op(ops, { x = x, y = y, w = w, h = h }, { bg[1], bg[2], bg[3], enabled == false and 0.45 or 1 }, h / 2)
  if kind == "quiet" then
    box_op(ops, { x = x + 1, y = y + 1, w = w - 2, h = h - 2 }, { C.border[1], C.border[2], C.border[3], 0.8 }, h / 2)
    box_op(ops, { x = x + 3, y = y + 3, w = w - 6, h = h - 6 }, { bg[1], bg[2], bg[3], 1 }, h / 2)
  end
  text_op(ops, x + w / 2, y + h / 2 + 1, label, "ui", math.max(13, h * 0.36),
    { fg[1], fg[2], fg[3], enabled == false and 0.6 or 1 }, "c")
  hit(hits, { id = action, data = data, enabled = enabled ~= false, r = { x = x, y = y, w = w, h = h } })
end

local function card(ops, r, C, layer)
  box_op(ops, { x = r.x - 2, y = r.y - 2, w = r.w + 4, h = r.h + 4 }, C.border, 26, layer)
  box_op(ops, r, C.card, 24, layer)
end

local function heading(ops, x, y, s, px, C)
  text_op(ops, x, y, s, "title", px, C.script)
end

local function tag(measure, ops, x, y, label, fg, bg, C)
  local w = math.max(44, measure("ui", label, 12) + 20)
  box_op(ops, { x = x, y = y, w = w, h = 20 }, bg, 10)
  text_op(ops, x + w / 2, y + 10, label, "ui", 12, fg, "c")
  return w
end

local function wrap(measure, font, text, px, maxw)
  local lines = {}
  for para in (tostring(text or "") .. "\n"):gmatch("(.-)\n") do
    if para == "" then
      lines[#lines + 1] = ""
    else
      local line = ""
      for word in para:gmatch("%S+") do
        local try = line == "" and word or (line .. " " .. word)
        if line ~= "" and measure(font, try, px) > maxw then
          lines[#lines + 1] = line
          line = word
        else
          line = try
        end
      end
      lines[#lines + 1] = line
    end
  end
  return lines
end

local function joined(lines) return table.concat(lines, "\n") end
local function line_count(lines) return math.max(1, #lines) end

local function crop(measure, font, text, px, maxw)
  text = tostring(text or "")
  if measure(font, text, px) <= maxw then return text end
  local cut = text
  while #cut > 1 and measure(font, cut .. "…", px) > maxw do cut = cut:sub(1, -2) end
  return cut .. "…"
end

local function index_of(list, id)
  for i, value in ipairs(list) do if value == id then return i end end
  return nil
end

-- State ----------------------------------------------------------------------------------------------

function M.new(body, start_room)
  local state = {
    status = body and "ready" or "loading",
    doors = {},
    published = {},
    paintings = {},
    rooms = Model.clone(Model.DOOR_ROOMS),
    styles = Model.clone(Model.DOOR_STYLES),
    limits = Model.clone(Model.LIMITS),
    room = start_room or "hall",
    selected = nil,
    new_to = nil,
    removing = false,
    problem = nil,
    notice = nil,
    saving = false,
    busy = false,
    slide = nil,
    slide_due = 0,
    drag = nil,
    scroll = 0,
    scroll_to = nil,
    plan_scroll = 0,
    wall = nil,
    -- Names the draft this editor read (nil from a server that knows nothing of anchors). A save sends it
    -- back, and is refused as stale when the draft has changed since.
    draft_revision = nil,
    stale = false,
    resave = false,
    error = nil,
    before = nil,
    after_save = nil,
    field_label = nil,
    field_lines = nil,
    field_label_dirty = false,
    field_lines_dirty = false,
  }
  if body then M.receive(state, "load", 200, body) end
  if not state.selected then
    state.selected = M.first_in_room(state, state.room)
  end
  return state
end

function M.first_in_room(state, room)
  for _, door in ipairs(state.doors or {}) do
    if door.room == room then return door.id end
  end
  return nil
end

function M.find(state, id)
  for _, door in ipairs(state.doors or {}) do if door.id == id then return door end end
  return nil
end

function M.live(state, id)
  for _, door in ipairs(state.published or {}) do if door.id == id then return door end end
  return nil
end

function M.here(state, room)
  local list = {}
  for _, door in ipairs(state.doors or {}) do
    if door.room == (room or state.room) then list[#list + 1] = M.placed(state, door) end
  end
  return list
end

function M.placed(state, door)
  if state.drag and state.drag.id == door.id then
    local moved = Model.clone(door)
    moved.x = state.drag.x
    return moved
  end
  if state.slide and state.slide.id == door.id then
    local moved = Model.clone(door)
    moved[state.slide.field] = state.slide.value
    return moved
  end
  return door
end

function M.changed(state)
  return Model.changed(state)
end

function M.room_changed(state, room)
  return Model.room_changed(state, room)
end

function M.status(state, door)
  local live = M.live(state, door.id)
  if not live then return "new" end
  if Model.same_door(live, door) then return "live" end
  return "changed"
end

function M.selected_door(state)
  return state.selected and M.find(state, state.selected) or nil
end

function M.pick(state, id, no_reveal)
  local target = M.find(state, id)
  if not target then return end
  state.room = target.room
  state.selected = id
  state.removing = false
  state.problem = nil
  if not no_reveal then state.scroll_to = id end
  state.fields_reset = true
  state.field_label_dirty, state.field_lines_dirty = false, false
  state.field_label, state.field_lines = nil, nil
end

function M.switch_room(state, room)
  if not Model.room(room, state.rooms) then return end
  state.room = room
  state.selected = M.first_in_room(state, room)
  state.removing = false
  state.problem = nil
  state.scroll = 0
  state.scroll_to = state.selected
  state.fields_reset = true
  local other
  for _, spec in ipairs(state.rooms) do if spec.id ~= room and not other then other = spec.id end end
  state.new_to = other
  state.field_label_dirty, state.field_lines_dirty = false, false
  state.field_label, state.field_lines = nil, nil
end

-- Requests and answers ------------------------------------------------------------------------------

local function save_request(state)
  return { kind = "save", method = "PUT", path = M.PATH, body = {
    doors = state.doors,
    doorFormat = state.draft_revision and 2 or nil,
    draftRevision = state.draft_revision,
  } }
end

local function send_save(state, next_doors, before)
  state.doors = state.draft_revision and Model.anchor_doors(next_doors) or next_doors
  if state.draft_revision and state.saving then
    -- Each save must name the draft the one before it left, so this one waits for that answer.
    state.resave = true
    return nil
  end
  state.before, state.sent = before, Model.clone(state.doors)
  state.saving = true
  return save_request(state)
end

function M.edit(state, id, change)
  local before = Model.clone(state.doors)
  local next_doors, _, reason = Model.edit_door(state, id, change)
  if not next_doors then
    state.problem = Model.reason_text(reason)
    return nil
  end
  state.problem = nil
  return send_save(state, next_doors, before)
end

function M.nudge(state, id, dir)
  local door = M.find(state, id)
  if not door or Model.is_fixed(door) then return nil end
  local x = Model.round2(door.x + (dir == "left" and -0.2 or 0.2))
  x = Model.clamp_x(state, door.room, x)
  if x == door.x then return nil end
  return M.edit(state, id, { x = x })
end

function M.slide_by(state, id, field, delta)
  local other = state.slide and (state.slide.id ~= id or state.slide.field ~= field)
  local earlier = other and M.commit_slide(state) or nil -- the step before this one, on another number
  local door = M.find(state, id)
  if not door or Model.is_fixed(door) then return earlier end
  local value
  local base = (state.slide and state.slide.id == id and state.slide.field == field) and state.slide.value or door[field]
  if field == "scale" then
    local limits = state.limits or Model.LIMITS
    value = Model.round05((base or 1) + delta)
    value = math.max(limits.minScale, math.min(limits.maxScale, value))
  else
    value = Model.round05(base + delta)
    value = Model.clamp_x(state, door.room, value)
  end
  if value == door[field] then state.slide = nil return earlier end -- stepped back to where it was
  state.slide = { id = id, field = field, value = value }
  state.slide_due = 0.7
  state.problem = nil
  return earlier
end

function M.commit_slide(state)
  local slide = state.slide
  state.slide, state.slide_due = nil, 0
  if not slide then return nil end
  local door = M.find(state, slide.id)
  if not door or door[slide.field] == slide.value then return nil end
  return M.edit(state, slide.id, { [slide.field] = slide.value })
end

function M.tick(state, dt)
  if not state.slide then return nil end
  state.slide_due = (state.slide_due or 0) - (dt or 0)
  if state.slide_due > 0 then return nil end
  return M.commit_slide(state)
end

function M.pointer_down(state, id)
  local door = M.find(state, id)
  if not door then return false end
  M.pick(state, id, true)
  if Model.is_fixed(door) then return false end
  state.drag = { id = id, x = door.x }
  return true
end

function M.pointer_move(state, css_x)
  if not state.drag or not state.wall then return false end
  local door = M.find(state, state.drag.id)
  if not door then return false end
  local wall = state.wall
  local spec = Model.room(door.room, state.rooms)
  local x = wall.min + (css_x - wall.x + (wall.scroll or 0)) / wall.ppu
  x = math.max(spec.minX, math.min(math.min(wall.max, spec.maxX), x))
  state.drag.x = Model.round05(x)
  state.problem = nil
  return true
end

function M.pointer_up(state)
  if not state.drag then return nil end
  local moved = state.drag
  state.drag = nil
  local door = M.find(state, moved.id)
  if not door or moved.x == door.x then return nil end
  return M.edit(state, moved.id, { x = moved.x })
end

function M.add(state)
  local wall = state.wall
  local wanted
  if wall then
    wanted = wall.min + ((wall.scroll or 0) + 300) / wall.ppu
  else
    wanted = Model.range(state, state.room).min + 300 / (Model.PIXELS[state.room] or 46)
  end
  local next_doors, made, reason = Model.add_passage(state, state.room, state.new_to or state.rooms[2].id, wanted)
  if not next_doors then
    state.problem = Model.reason_text(reason)
    return nil
  end
  state.problem = nil
  local before = Model.clone(state.doors)
  local made_here
  for _, door in ipairs(made or {}) do
    if door.room == state.room then made_here = door.id end
  end
  state.selected = made_here or state.selected
  state.removing = false
  return send_save(state, next_doors, before)
end

function M.remove(state)
  local door = M.selected_door(state)
  if not door or Model.is_fixed(door) then return nil end
  if not state.removing then
    state.removing = true
    return nil
  end
  state.removing = false
  local before = Model.clone(state.doors)
  local next_doors = Model.remove_door(state, door.id)
  if #next_doors == #state.doors then return nil end
  state.selected = M.first_in_room(state, state.room)
  state.problem = nil
  return send_save(state, next_doors, before)
end

function M.publish(state)
  state.busy = true
  state.notice = nil
  return { kind = "publish", method = "POST", path = M.PATH .. "/publish" }
end

function M.discard(state)
  state.busy = true
  state.notice = nil
  return { kind = "discard", method = "POST", path = M.PATH .. "/discard" }
end

-- The fields the page overlays for the chosen door.
function M.field_specs(state)
  local specs = { M.FIELDS[1] }
  local door = M.selected_door(state)
  if door and door.guide then specs[2] = M.FIELDS[2] end
  return specs
end

-- Keep the page fields' text in the module so a commit does not need the page.
function M.fields(state, values)
  if type(values) ~= "table" then return end
  local door = M.selected_door(state)
  if not door then return end
  if values.label ~= nil then
    state.field_label = values.label
    state.field_label_dirty = Model.trim(values.label) ~= door.label
  end
  if values.lines ~= nil and door.guide then
    state.field_lines = values.lines
    local lines = Model.lines_of(values.lines)
    state.field_lines_dirty = not Model.same_lines(door.guide.lines, lines)
  end
end

function M.commit_fields(state)
  local door = M.selected_door(state)
  if not door then return nil end
  local change = {}
  if state.field_label_dirty and state.field_label ~= nil and Model.trim(state.field_label) ~= door.label then
    change.label = state.field_label
  end
  if door.guide and state.field_lines_dirty and state.field_lines ~= nil then
    local lines = Model.lines_of(state.field_lines)
    if #lines == 0 then
      state.problem = Model.reason_text("bad_door")
      return nil
    end
    change.guide = { npc = door.guide.npc, lines = lines }
  end
  state.field_label_dirty, state.field_lines_dirty = false, false
  if next(change) == nil then return nil end
  return M.edit(state, door.id, change)
end

-- The guide choices: no guide, then every cast member in the web select's order.
function M.guides()
  local list = { false }
  for _, member in ipairs(NpcCast.CAST) do list[#list + 1] = member.id end
  return list
end

M.first_lines = Model.first_lines
M.clamp_x = Model.clamp_x

function M.guide_name(id)
  if not id then return "No guide" end
  local ok, member = pcall(NpcCast.member, id)
  return ok and (member.name .. ", " .. member.role:lower()) or id
end

function M.other_rooms(state)
  local list = {}
  for _, spec in ipairs(state.rooms) do
    if spec.id ~= state.room then list[#list + 1] = spec.id end
  end
  return list
end

-- Every hit the Doors screen raises. Returns a request to send, or nil.
function M.act(state, h)
  if type(state) ~= "table" or type(h) ~= "table" or h.enabled == false then return nil end
  local id = h.id
  if state.status ~= "ready" and id ~= "door_retry" then return nil end
  if id == "door_retry" then return { kind = "load", method = "GET", path = M.PATH } end

  -- Leaving a text field (by choosing anything else) is the web's onBlur save.
  local pending = M.commit_fields(state)

  if id == "door_tab" then
    M.switch_room(state, h.data)
    return pending
  elseif id == "door_pick" then
    M.pick(state, h.data)
    return pending
  elseif id == "door_plan_scroll" then
    state.plan_scroll = (state.plan_scroll or 0) + (h.data == "right" and 200 or -200)
    return pending
  elseif id == "door_scroll" then
    local wall = state.wall
    if wall then
      local max = math.max(0, (wall.max - wall.min) * wall.ppu - wall.w)
      state.scroll = math.max(0, math.min(max, (state.scroll or 0) + (h.data == "right" and wall.w * 0.7 or -wall.w * 0.7)))
    end
    return pending
  end

  local door = M.selected_door(state)
  if id == "door_style" then
    if door and not Model.is_fixed(door) then return M.edit(state, door.id, { style = h.data }) or pending end
    return pending
  elseif id == "door_scale_down" or id == "door_scale_up" then
    if door and not Model.is_fixed(door) then
      return M.slide_by(state, door.id, "scale", id == "door_scale_up" and 0.05 or -0.05) or pending
    end
    return pending
  elseif id == "door_x_down" or id == "door_x_up" then
    if door and not Model.is_fixed(door) then
      return M.slide_by(state, door.id, "x", id == "door_x_up" and 0.05 or -0.05) or pending
    end
    return pending
  elseif id == "door_guide_prev" or id == "door_guide_next" then
    if door and door.room == "hall" and not Model.is_fixed(door) then
      local list = M.guides()
      local current = 1
      if door.guide then current = index_of(list, door.guide.npc) or 1 end
      local step = id == "door_guide_next" and 1 or -1
      local next_index = ((current - 1 + step) % #list) + 1
      local npc = list[next_index]
      local guide = npc and { npc = npc, lines = door.guide and door.guide.lines or M.first_lines(state, door) } or false
      return M.edit(state, door.id, { guide = guide }) or pending
    end
    return pending
  elseif id == "door_under" then
    if door and door.room == "hall" and not Model.is_fixed(door) then
      return M.edit(state, door.id, { under = not door.under }) or pending
    end
    return pending
  elseif id == "door_spot" then
    for _, place in ipairs(Model.place_hall(state.doors)) do
      if place.anchor == h.data then
        M.pick(state, place.door.id)
        return pending
      end
    end
    if door and door.room == "hall" then return M.edit(state, door.id, { anchorId = h.data }) or pending end
    return pending
  elseif id == "door_to_prev" or id == "door_to_next" then
    local list = M.other_rooms(state)
    local current = index_of(list, state.new_to) or 1
    local step = id == "door_to_next" and 1 or -1
    state.new_to = list[((current - 1 + step) % #list) + 1]
    return pending
  elseif id == "door_add" then
    return M.add(state) or pending
  elseif id == "door_remove" then
    return M.remove(state) or pending
  elseif id == "door_publish" then
    pending = M.commit_slide(state) or pending
    if pending or state.resave then
      state.after_save = "publish"
      return pending
    end
    return M.publish(state)
  elseif id == "door_discard" then
    pending = M.commit_slide(state) or pending
    if pending or state.resave then
      state.after_save = "discard"
      return pending
    end
    return M.discard(state)
  end
  return pending
end

function M.take_revision(state, body)
  if type(body) == "table" and type(body.draftRevision) == "string" then state.draft_revision = body.draftRevision end
end

-- `receive` returns a follow-up request when a pending field had to be saved before publishing.
function M.receive(state, kind, status, body)
  local error_text = type(body) == "table" and type(body.error) == "string" and body.error or nil

  if kind == "load" then
    if status == 200 and type(body) == "table" and type(body.draft) == "table" then
      local selected = state.selected
      state.status = "ready"
      state.error = nil
      state.draft_revision = type(body.draftRevision) == "string" and body.draftRevision or nil
      if state.stale then state.stale, state.problem = false, nil end
      state.saving, state.resave = false, false
      state.doors = Model.clone(body.draft)
      state.published = Model.clone(body.published or {})
      state.paintings = Model.clone(body.paintings or {})
      if type(body.rooms) == "table" and #body.rooms > 0 then state.rooms = Model.clone(body.rooms) end
      if type(body.styles) == "table" and #body.styles > 0 then state.styles = Model.clone(body.styles) end
      if type(body.limits) == "table" then
        for k, v in pairs(body.limits) do state.limits[k] = v end
      end
      if not (selected and M.find(state, selected)) then
        state.selected = M.first_in_room(state, state.room)
      else
        state.selected = selected
      end
      state.field_label_dirty, state.field_lines_dirty = false, false
      state.field_label, state.field_lines = nil, nil
      state.fields_reset = true
      state.scroll_to = state.selected
    elseif status == 401 then
      state.status, state.error = "error", "Your Studio session has ended. Sign in again."
    elseif status == 403 then
      state.status, state.error = "error", "This account can't use the Studio."
    else
      state.status, state.error = "error", error_text or "Could not open the doors."
    end
  elseif kind == "save" then
    state.saving = false
    if status >= 200 and status < 300 then
      state.problem = nil
      M.take_revision(state, body)
      if state.resave then
        state.resave, state.saving = false, true
        state.before, state.sent = state.sent, Model.clone(state.doors) -- what the server holds, to go back to
        return save_request(state)
      end
      local after = state.after_save
      state.after_save = nil
      if after == "publish" then return M.publish(state) end
      if after == "discard" then return M.discard(state) end
    else
      state.after_save, state.resave = nil, false
      state.stale = status == 409
      state.doors = Model.clone(state.before or state.doors)
      state.problem = error_text or "That change could not be saved. Try again."
    end
  elseif kind == "publish" then
    state.busy = false
    if status >= 200 and status < 300 then
      M.take_revision(state, body)
      state.published = Model.clone(state.doors)
      state.notice, state.problem = "The doors are live", nil
    else
      state.problem = error_text or "That didn't work just now."
    end
  elseif kind == "discard" then
    state.busy = false
    if status >= 200 and status < 300 then
      M.take_revision(state, body)
      state.doors = Model.clone(state.published)
      if not (state.selected and M.find(state, state.selected)) then state.selected = M.first_in_room(state, state.room) end
      state.notice, state.problem = "Back to the doors that are live", nil
    else
      state.problem = error_text or "That didn't work just now."
    end
  end
  return nil
end

-- Position a newly picked door in view, as the web's scrollIntoView does.
local function ensure_visible(state, wall, ppu, range)
  local id = state.scroll_to
  if not id then return end
  state.scroll_to = nil
  local door = M.find(state, id)
  if not door or door.room ~= state.room then return end
  local center = (door.x - range.min) * ppu
  local want = center - wall.w / 2
  local max = math.max(0, (range.max - range.min) * ppu - wall.w)
  state.scroll = math.max(0, math.min(max, want))
end

-- Layout ---------------------------------------------------------------------------------------------

local function room_colors(state, C)
  if state.room == "hall" then return C.hall_wall, C.hall_ink end
  if state.room == "pond" then return C.pond, C.pond_ink end
  return C.atelier, C.hall_ink
end

-- The side-on hall: the chosen door moves to a free place, and a taken place chooses its door.
local ROOM_W, PLAN_SPOT = 184, 44
local ROOM_NAMES = { "Gift shop", "Photo booth", "Fun Zone", "Museum café", "Foyer", "Great hall",
  "Green gallery", "Pond bay", "West bay", "Blue west bay", "Blue gallery", "Blue east bay" }

local function plan_layout(state, x0, y, w, measure, C, ops, hits)
  local placed = Model.place_hall(state.doors)
  local anchors = Model.plan_anchors(placed)
  local door_at, offered = {}, {}
  for _, place in ipairs(placed) do door_at[place.anchor] = place.door end
  for i, anchor in ipairs(anchors) do offered[i] = { anchor = anchor } end
  local chosen = M.selected_door(state)
  local rooms, columns = {}, HallDoors.columns(offered)
  for c = columns - 1, 0, -1 do rooms[#rooms + 1] = HallDoors.annex_room(c) end
  for _, room in ipairs(HallDoors.PLAN) do rooms[#rooms + 1] = room end

  local pad, pan_w = 16, 44
  local note = chosen and ("Choose a free place (+) for “" .. Model.door_name(chosen, state) .. "”, or another door to move that one.")
    or "Choose a door, then a free place (+) for it."
  local at = ""
  for _, place in ipairs(placed) do
    if place.door == chosen then at = "Now: " .. Model.anchor_label(state, place.anchor) .. "." end
  end
  local note_lines = wrap(measure, "body", note .. " " .. at, 14, w - pad * 2)
  local map = { x = x0 + pad, y = y + 58 + #note_lines * 19 + 10, w = w - pad * 2, h = 86 }
  local r = { x = x0, y = y, w = w, h = map.y - y + map.h + pad }
  local over = math.max(0, #rooms * ROOM_W - map.w)
  state.plan_scroll = math.max(0, math.min(over, state.plan_scroll or 0))
  card(ops, r, C)
  heading(ops, x0 + pad, y + 12, crop(measure, "title", "Places in the hall", 24, w - pad * 2 - pan_w * 2 - 16), 24, C)
  text_op(ops, x0 + pad, y + 58, joined(note_lines), "body", 14, C.soft)
  if over > 0 then
    button(measure, ops, hits, x0 + w - pad - pan_w * 2 - 6, y + 10, pan_w, 44, "<", "dark", "door_plan_scroll", "left", true, C)
    button(measure, ops, hits, x0 + w - pad - pan_w, y + 10, pan_w, 44, ">", "dark", "door_plan_scroll", "right", true, C)
  end
  local function px(x)
    for i, room in ipairs(rooms) do
      if x >= room[1] and x <= room[3] then
        return map.x + (i - 1 + (x - room[1]) / (room[3] - room[1])) * ROOM_W - state.plan_scroll
      end
    end
  end
  for i, room in ipairs(rooms) do
    local l, rr = math.max(map.x, px(room[1])), math.min(map.x + map.w, px(room[3]) - 4)
    if rr - l > 2 then
      box_op(ops, { x = l, y = map.y, w = rr - l, h = map.h }, C.border, 2)
      box_op(ops, { x = l + 1, y = map.y + 1, w = rr - l - 2, h = map.h - 2 }, C.wall, 2)
      local name = ROOM_NAMES[i - columns] or "Annex " .. (columns - i + 1)
      if rr - l >= measure("ui", name, 14) + 8 then
        text_op(ops, (l + rr) / 2, map.y + 16, name, "ui", 14, C.ink, "c")
      end
    end
  end
  for _, anchor in ipairs(anchors) do
    local place, door = HallDoors.at(anchor), door_at[anchor]
    local box = { x = px(place.x) - PLAN_SPOT / 2, y = map.y + 32, w = PLAN_SPOT, h = PLAN_SPOT }
    if box.x >= map.x and box.x + box.w <= map.x + map.w then
      box_op(ops, box, C.ink, 8)
      box_op(ops, { x = box.x + 2, y = box.y + 2, w = box.w - 4, h = box.h - 4 }, door and door.id == state.selected and C.pill or C.card, 6)
      if door then
        local colors = DOOR_COLORS[door.style] or DOOR_COLORS.gallery
        box_op(ops, { x = box.x + 15, y = box.y + 11, w = 14, h = 22 }, colors.body, 4)
        box_op(ops, { x = box.x + 17, y = box.y + 14, w = 10, h = 3 }, colors.trim, 1)
      else
        text_op(ops, box.x + box.w / 2, box.y + box.h / 2 + 1, "+", "ui", 18, C.ink, "c")
      end
      hit(hits, { id = "door_spot", data = anchor, enabled = door ~= nil or (chosen ~= nil and not (state.saving or state.busy)), r = box })
    end
  end
  return r
end

-- One room's wall: its hint, pan controls, paintings, fixtures, was-ghosts, doors and guides.
local function wall_layout(state, x0, y, w, measure, C, ops, hits)
  local room = state.room
  local ppu = Model.PIXELS[room] or 46
  local wall_h = 4.6 * ppu
  local bg, fg = room_colors(state, C)
  local hint = room == "hall" and "The hall in older versions of the museum; paintings step aside for a door."
    or room == "pond" and "The bank of the pond, the forest gate at the left end."
    or "The fashion area, door end on the left."
  local hint_color = room == "pond" and C.pond_ink or C.hall_ink
  local pan_w, pan_h = 44, 40
  local hint_lines = wrap(measure, "ui", hint, 13, w - pan_w * 2 - 60)
  if #hint_lines > 2 then hint_lines = { hint_lines[1], hint_lines[2] } end
  local hint_h = #hint_lines * 17
  local wall_x, wall_y = x0 + 10, y + math.max(44, 16 + hint_h + 10)
  local r = { x = x0, y = y, w = w, h = (wall_y - y) + wall_h + 10 }
  box_op(ops, r, bg, 20)
  text_op(ops, x0 + 16, y + 12, joined(hint_lines), "ui", 13, hint_color)
  button(measure, ops, hits, x0 + w - pan_w * 2 - 18, y + 8, pan_w, pan_h, "<", "dark", "door_scroll", "left", true, C)
  button(measure, ops, hits, x0 + w - pan_w - 12, y + 8, pan_w, pan_h, ">", "dark", "door_scroll", "right", true, C)

  local range = Model.range(state, room, M.here(state, room))
  local wall_w = w - 20
  local max_scroll = math.max(0, (range.max - range.min) * ppu - wall_w)
  state.scroll = math.max(0, math.min(max_scroll, state.scroll or 0))
  local wall = { x = wall_x, y = wall_y, w = wall_w, h = wall_h, min = range.min, max = range.max, ppu = ppu, scroll = state.scroll }
  ensure_visible(state, wall, ppu, range)
  wall.scroll = state.scroll
  state.wall = wall
  box_op(ops, { x = wall_x, y = wall_y, w = wall_w, h = wall_h }, { 0, 0, 0, room == "pond" and 0.04 or 0.12 }, 12)
  -- The floor strip.
  box_op(ops, { x = wall_x, y = wall_y + wall_h - 8, w = wall_w, h = 8 },
    room == "pond" and { 0.498, 0.71, 0.435, 1 } or { 0.35, 0.16, 0.1, 0.55 }, 0)

  local function px(x) return wall_x + (x - range.min) * ppu - state.scroll end
  local bottom = wall_y + wall_h - 8

  -- The hall's paintings, at their laid-out places; a door under one lifts it.
  local ART = {
    { 0.62, 0.72, 0.80, 0.85 }, { 0.83, 0.70, 0.45, 0.85 }, { 0.57, 0.66, 0.50, 0.85 },
    { 0.78, 0.52, 0.40, 0.85 }, { 0.66, 0.56, 0.70, 0.85 }, { 0.45, 0.64, 0.65, 0.85 },
  }
  if room == "hall" then
    local hall = Model.compute_hall(state, M.here(state, "hall"), state.paintings)
    for i, painting in ipairs(state.paintings) do
      local cx = hall.center_x[i]
      if cx then
        local pw = (painting.w or 0) * Model.PIECE_SCALE * ppu
        local ph = (painting.h or 0) * Model.PIECE_SCALE * ppu
        local left = px(cx) - pw / 2
        local top = bottom - (Model.PAINTING_FOOT + (hall.lift[i] or 0)) * ppu - ph
        if left + pw >= wall_x and left <= wall_x + wall_w and pw > 0 and ph > 0 then
          local l, rr = math.max(left, wall_x), math.min(left + pw, wall_x + wall_w)
          box_op(ops, { x = l, y = top, w = rr - l, h = ph }, { 0.29, 0.18, 0.11, 0.8 }, 3)
          if rr - l > 8 and ph > 8 then
            box_op(ops, { x = l + 3, y = top + 3, w = rr - l - 6, h = ph - 6 }, ART[(i - 1) % #ART + 1], 2)
            if rr - l > 40 and ph > 24 then
              text_op(ops, l + 6, top + 6, crop(measure, "ui", painting.title or "", 10, rr - l - 12), "ui", 10, C.ink)
            end
          end
        end
      end
    end
    for _, fixture in ipairs(Model.ENTRANCE) do
      local fx = px(fixture.x)
      if fx > wall_x - 60 and fx < wall_x + wall_w + 60 then
        local fh = fixture.height * ppu * 0.55
        box_op(ops, { x = fx - 20, y = bottom - 18 - fh, w = 40, h = fh }, { 0.99, 0.92, 0.78, 0.10 }, 4)
        text_op(ops, fx, bottom - 8, fixture.label, "ui", 10, { 0.99, 0.92, 0.78, 0.65 }, "c")
      end
    end
    local landmarks = {
      { x = hall.odyssey_x, label = "Odyssey Dash" },
      { x = hall.odyssey_painting_x, label = "sailing painting" },
      { x = hall.cafe_x, label = "café" },
      { x = hall.guest_board_x, label = "guest board" },
      { x = hall.gift_shop_x, label = "gift shop" },
    }
    for _, landmark in ipairs(landmarks) do
      if landmark.x then
        local fx = px(landmark.x)
        if fx > wall_x - 80 and fx < wall_x + wall_w + 80 then
          box_op(ops, { x = fx - 40, y = bottom - 58, w = 80, h = 36 }, { 0.99, 0.92, 0.78, 0.10 }, 6)
          text_op(ops, fx, bottom - 8, landmark.label, "ui", 10, { 0.99, 0.92, 0.78, 0.65 }, "c")
        end
      end
    end
  end

  -- The live place of the chosen door, as a ghost when it has moved.
  local selected = M.selected_door(state)
  local shown = selected and M.placed(state, selected) or nil
  local was = selected and M.live(state, selected.id) or nil
  if was and was.room == room and shown and was.x ~= shown.x then
    local gw = Model.door_width(was) * ppu
    local gx = px(was.x) - gw / 2
    box_op(ops, { x = gx, y = bottom - Model.DOOR_HEIGHT * was.scale * ppu * 0.9, w = gw, h = Model.DOOR_HEIGHT * was.scale * ppu * 0.9 },
      { 0.99, 0.92, 0.78, 0.16 }, 8)
  end

  -- Doors: the signed art, the selected glow, and a sign over it.
  local doors = M.here(state, room)
  for _, door in ipairs(doors) do
    local dw = Model.door_width(door) * ppu
    local dh = math.min(Model.DOOR_HEIGHT * door.scale * ppu, wall_h - 34)
    local cx = px(door.x)
    if cx + dw / 2 > wall_x and cx - dw / 2 < wall_x + wall_w then
      local l = math.max(cx - dw / 2, wall_x)
      local rr = math.min(cx + dw / 2, wall_x + wall_w)
      if rr - l < 4 then
        -- A door just at the edge: the next pan shows it.
      else
        local top = bottom - dh
        local is_selected = state.selected == door.id
        local colors = DOOR_COLORS[door.style] or DOOR_COLORS.gallery
        if is_selected then
          box_op(ops, { x = l - 6, y = top - 6, w = rr - l + 12, h = dh + 12 }, { C.pill[1], C.pill[2], C.pill[3], 0.45 }, math.min(30, (rr - l) / 2 + 6))
        end
        box_op(ops, { x = l, y = top, w = rr - l, h = dh }, colors.body, math.min(24, (rr - l) / 2))
        box_op(ops, { x = l + 3, y = top + 3, w = rr - l - 6, h = 5 }, colors.trim, 2)
        if rr - l > 22 then
          box_op(ops, { x = l + 7, y = top + dh * 0.42, w = rr - l - 14, h = math.max(2, dh * 0.48) }, colors.panel, 4)
        end
        if Model.is_fixed(door) then
          text_op(ops, cx, top + dh * 0.45, "fixed", "ui", 10, { 1, 1, 1, 0.8 }, "c")
        end
        if door.label and door.label ~= "" then
          local sign_w = math.min(rr - l + 24, math.max(40, measure("ui", door.label, 11) + 16))
          box_op(ops, { x = cx - sign_w / 2, y = top - 24, w = sign_w, h = 20 }, { 0.99, 0.97, 0.88, 0.96 }, 4)
          text_op(ops, cx, top - 14, crop(measure, "ui", door.label, 11, sign_w - 10), "ui", 11, C.ink, "c")
        end
        hit(hits, { id = "door_pick", data = door.id, enabled = true, r = { x = l, y = top - 26, w = rr - l, h = dh + 26 } })
      end
    end
  end

  -- Guides stand just past the door's right-hand post.
  for _, door in ipairs(doors) do
    if door.guide then
      local gx = px(Model.guide_x(door))
      if gx > wall_x - 20 and gx < wall_x + wall_w + 20 then
        local ok, member = pcall(NpcCast.member, door.guide.npc)
        local name = ok and member.name or door.guide.npc
        box_op(ops, { x = gx - 9, y = bottom - 56, w = 18, h = 18 }, { 0.99, 0.92, 0.78, 0.85 }, 9)
        box_op(ops, { x = gx - 11, y = bottom - 36, w = 22, h = 26 }, { 0.5, 0.3, 0.22, 0.9 }, 5)
        text_op(ops, gx, bottom - 8, name, "ui", 10, { 0.99, 0.92, 0.78, 0.8 }, "c")
      end
    end
  end

  return { x = x0, y = y, w = w, h = r.h, wall = wall }
end

local function field_box(ops, C, x, y, w, h, value, placeholder, px, multiline)
  box_op(ops, { x = x - 2, y = y - 2, w = w + 4, h = h + 4 }, C.border, 14)
  box_op(ops, { x = x, y = y, w = w, h = h }, C.white, 12)
  -- On HTML5 the page's own input sits over this box and shows the value; drawing it too made the
  -- text double. The placeholder still marks an empty field on native and in a screenshot.
  if value == nil or value == "" then
    text_op(ops, x + 12, multiline and (y + 10) or (y + h / 2), placeholder, "body", px, C.soft, multiline and "nw" or "w")
  end
end

local function stepper(measure, ops, hits, C, x, y, w, label, minus_id, plus_id, enabled)
  local bh = 40
  local bw = 44
  button(measure, ops, hits, x, y, bw, bh, "−", "normal", minus_id, nil, enabled, C)
  button(measure, ops, hits, x + w - bw, y, bw, bh, "+", "normal", plus_id, nil, enabled, C)
  box_op(ops, { x = x + bw + 8, y = y + 6, w = math.max(20, w - bw * 2 - 16), h = bh - 12 }, C.card, 8)
  text_op(ops, x + w / 2, y + bh / 2 + 1, label, "ui", 14, C.ink, "c")
end

local function form_card(state, x0, y, w, measure, C, ops, hits)
  local pad = 18
  local inner = w - pad * 2
  local door = M.selected_door(state)
  local fixed = door and Model.is_fixed(door) or false
  local partner = door and door.toDoor and M.find(state, door.toDoor) or nil
  local changed = M.changed(state)
  local busy = state.saving or state.busy

  local title = door and Model.door_name(door, state) or "No door chosen"
  local body = ""
  if door then
    local guide = door.guide and ("Kept by " .. M.guide_name(door.guide.npc):gsub(",.*$", "") .. ": visitors go through by talking to them. ") or ""
    if fixed then
      body = guide .. "The pond's forest gate is painted into the hedge, so it stays where it is. It leads back to the hall's front door."
    elseif partner then
      body = guide .. "Opens into " .. Model.lower_room(state, door.to) .. ", coming out at “" .. Model.door_name(partner, state) .. "”."
    else
      body = guide .. "Opens into " .. Model.lower_room(state, door.to) .. " at its front door."
    end
  else
    body = "Click a door on the wall, or add one below."
  end
  local body_lines = wrap(measure, "body", body, 14, inner)
  local body_h = #body_lines * 19
  local guide_note = wrap(measure, "body",
    "A guide stands beside the door. The door stays shut; visitors talk to them to go through.", 13, inner)
  local under_text = (door and door.under and "[x] " or "[ ] ")
    .. "Under a painting: the painting above it stays, raised only if the door would touch its frame."
  local under_lines = wrap(measure, "body", under_text, 13, inner - 24)
  if #under_lines > 3 then under_lines = { under_lines[1], under_lines[2], under_lines[3] } end
  local under_h = 20 + #under_lines * 17

  -- The fields' heights, exactly as they are drawn below.
  local h = pad + 56 + body_h + 14
  local show_style_size = door and not fixed
  local show_hall = door and door.room == "hall" and not fixed
  if door then
    h = h + 18 + 22 + 44 + 18 + 14 -- sign label, box, note
  end
  if show_style_size then
    h = h + 18 + 8 + 36 + 14 -- style pills
    h = h + 18 + 8 + 40 + 16 + 14 -- size stepper
  end
  if show_hall then
    h = h + 18 + 8 + 40 + #guide_note * 17 + 12 -- guide stepper and its note
    if door.guide then h = h + 18 + 8 + 88 + 18 + 14 end -- lines
    h = h + under_h + 18 + 14 -- under toggle
  end
  if show_style_size then
    h = h + 18 + 8 + 40 + 16 + 14 -- where on the wall
    h = h + 46 + 14 -- remove
  end
  h = h + 18 + 1 + 16 + 18 + 8 + 40 + pad -- add row
  -- On a phone the add button drops to its own row under the target.
  local add_w = button_width(measure, "+ Add door", 40)
  if inner <= add_w + 180 then h = h + 46 end
  local r = { x = x0, y = y, w = w, h = h }
  card(ops, r, C)

  local cy = y + pad
  heading(ops, x0 + pad, cy, title, 28, C)
  cy = cy + 56
  text_op(ops, x0 + pad, cy, joined(body_lines), "body", 14, C.soft)
  cy = cy + body_h + 14

  local fields = {}
  if door then
    text_op(ops, x0 + pad, cy, "Sign above it", "ui", 14, C.ink)
    local fw = inner
    field_box(ops, C, x0 + pad, cy + 22, fw, 44, door.label or "", "No sign", 15, false)
    fields.label = { x = x0 + pad, y = cy + 22, w = fw, h = 44, px = 15 }
    cy = cy + 66
    text_op(ops, x0 + pad, cy, "Leave it empty for a door with no sign.", "body", 13, C.soft)
    cy = cy + 32
  end

  if show_style_size then
    text_op(ops, x0 + pad, cy, "Door style", "ui", 14, C.ink)
    cy = cy + 26
    local sx = x0 + pad
    local SHORT = { gallery = "Gold arch", forest = "Forest gate", front = "Pink door" }
    for _, style in ipairs(state.styles) do
      local label = SHORT[style.id] or style.label
      local bw = math.max(90, measure("ui", label, 13) + 22)
      local active = (door.style == style.id)
      box_op(ops, { x = sx, y = cy, w = bw, h = 36 }, active and C.script or { C.card[1], C.card[2], C.card[3], 1 }, 18)
      if not active then box_op(ops, { x = sx + 1, y = cy + 1, w = bw - 2, h = 34 }, C.border, 17) end
      text_op(ops, sx + bw / 2, cy + 18 + 1, label, "ui", 13, active and C.white or C.ink, "c")
      hit(hits, { id = "door_style", data = style.id, enabled = not busy, r = { x = sx, y = cy, w = bw, h = 36 } })
      sx = sx + bw + 8
      if sx > x0 + w - pad - 80 then break end
    end
    cy = cy + 36 + 18

    text_op(ops, x0 + pad, cy, "Size", "ui", 14, C.ink)
    cy = cy + 26
    local scale = state.slide and state.slide.id == door.id and state.slide.field == "scale" and state.slide.value or door.scale
    local was = M.live(state, door.id)
    local label = math.floor(scale * 100 + 0.5) .. "%"
    if was and was.scale ~= door.scale then label = label .. " · was " .. math.floor(was.scale * 100 + 0.5) .. "%" end
    stepper(measure, ops, hits, C, x0 + pad, cy, inner, label, "door_scale_down", "door_scale_up", not busy)
    cy = cy + 40 + 16 + 14
  end

  if show_hall then
    text_op(ops, x0 + pad, cy, "Guide", "ui", 14, C.ink)
    cy = cy + 26
    stepper(measure, ops, hits, C, x0 + pad, cy, inner, M.guide_name(door.guide and door.guide.npc), "door_guide_prev", "door_guide_next", not busy)
    cy = cy + 40 + 12
    text_op(ops, x0 + pad, cy, joined(guide_note), "body", 13, C.soft)
    cy = cy + #guide_note * 17 + 12
    if door.guide then
      text_op(ops, x0 + pad, cy, "What they say", "ui", 14, C.ink)
      local text = joined(door.guide.lines)
      field_box(ops, C, x0 + pad, cy + 22, inner, 88, text, "One line each", 13, true)
      fields.lines = { x = x0 + pad, y = cy + 22, w = inner, h = 88, px = 13 }
      cy = cy + 22 + 88 + 18
      text_op(ops, x0 + pad, cy, "One line each, shown one at a time.", "body", 13, C.soft)
      cy = cy + 18 + 14
    end
    box_op(ops, { x = x0 + pad, y = cy, w = inner, h = under_h }, C.card, 12)
    box_op(ops, { x = x0 + pad, y = cy, w = inner, h = under_h }, C.border, 12)
    text_op(ops, x0 + pad + 12, cy + 10, joined(under_lines), "body", 13, C.ink)
    hit(hits, { id = "door_under", enabled = not busy, r = { x = x0 + pad, y = cy, w = inner, h = under_h } })
    cy = cy + under_h + 18 + 14
  end

  if show_style_size then
    text_op(ops, x0 + pad, cy, "Where on the wall", "ui", 14, C.ink)
    cy = cy + 26
    local x = state.slide and state.slide.id == door.id and state.slide.field == "x" and state.slide.value or door.x
    local spec = Model.room(door.room, state.rooms)
    local along = door.room == "hall" and (("%.1f m from the left end"):format(x - spec.minX))
      or (math.floor(((x - spec.minX) / (spec.maxX - spec.minX)) * 100 + 0.5) .. "% along")
    local was = M.live(state, door.id)
    if was and was.x ~= door.x then
      local was_along = door.room == "hall" and (("%.1f m from the left end"):format(was.x - spec.minX))
        or (math.floor(((was.x - spec.minX) / (spec.maxX - spec.minX)) * 100 + 0.5) .. "% along")
      along = along .. " · was " .. was_along
    end
    stepper(measure, ops, hits, C, x0 + pad, cy, inner, along, "door_x_down", "door_x_up", not busy)
    cy = cy + 40 + 16 + 14
    button(measure, ops, hits, x0 + pad, cy, inner, 46,
      state.removing and ("Tap again: removes this door" .. (partner and " and its way back" or "")) or "Remove door",
      "danger", "door_remove", nil, not busy, C)
    cy = cy + 46 + 14
  end

  -- Add a pair, in the room being looked at.
  box_op(ops, { x = x0 + pad, y = cy, w = inner, h = 1 }, C.border, 0)
  cy = cy + 1 + 16
  text_op(ops, x0 + pad, cy, "Add a door here to", "ui", 14, C.ink)
  cy = cy + 22
  local target = state.new_to
  if not target or not Model.room(target, state.rooms) or target == state.room then
    local others = M.other_rooms(state)
    target = others[1]
    state.new_to = target
  end
  local bw = button_width(measure, "+ Add door", 40)
  if inner > bw + 180 then
    local cw = inner - bw - 12
    box_op(ops, { x = x0 + pad, y = cy, w = cw, h = 40 }, C.card, 12)
    box_op(ops, { x = x0 + pad, y = cy, w = cw, h = 40 }, C.border, 12)
    text_op(ops, x0 + pad + 12, cy + 20, Model.room_label(state, target), "ui", 14, C.ink, "w")
    button(measure, ops, hits, x0 + pad, cy, 30, 40, "<", "normal", "door_to_prev", nil, true, C)
    button(measure, ops, hits, x0 + pad + cw - 30, cy, 30, 40, ">", "normal", "door_to_next", nil, true, C)
    button(measure, ops, hits, x0 + pad + cw + 12, cy, bw, 40, "+ Add door", "normal", "door_add", nil, not busy, C)
  else
    box_op(ops, { x = x0 + pad, y = cy, w = inner, h = 40 }, C.card, 12)
    box_op(ops, { x = x0 + pad, y = cy, w = inner, h = 40 }, C.border, 12)
    text_op(ops, x0 + pad + 30, cy + 20, Model.room_label(state, target), "ui", 14, C.ink, "w")
    button(measure, ops, hits, x0 + pad, cy, 28, 40, "<", "normal", "door_to_prev", nil, true, C)
    button(measure, ops, hits, x0 + pad + inner - 28, cy, 28, 40, ">", "normal", "door_to_next", nil, true, C)
    cy = cy + 46
    button(measure, ops, hits, x0 + pad, cy, inner, 40, "+ Add door", "normal", "door_add", nil, not busy, C)
  end
  return { r = r, fields = fields }
end

local function status_tag(state, door, measure, ops, x, y, C)
  local status = M.status(state, door)
  if status == "live" then
    tag(measure, ops, x, y, "live", C.live_ink, C.live, C)
  elseif status == "new" then
    tag(measure, ops, x, y, "new", C.ink, C.pill, C)
  else
    tag(measure, ops, x, y, "changed", C.ink, C.pill, C)
  end
end

local function table_card(state, x0, y, w, measure, C, ops, hits, wide)
  local pad = 18
  local inner = w - pad * 2
  local rows = {}
  local removed = {}
  for _, door in ipairs(state.doors) do rows[#rows + 1] = door end
  for _, door in ipairs(state.published) do
    if not M.find(state, door.id) then removed[#removed + 1] = door end
  end
  local row_h = wide and 48 or 66
  local removed_h = #removed * row_h
  local h = pad + 36 + (wide and 24 or 0) + (#rows * row_h) + removed_h + pad
  local r = { x = x0, y = y, w = w, h = h }
  card(ops, r, C)
  heading(ops, x0 + pad, y + pad - 4, "Every door", 26, C)

  local cy = y + pad + 36
  if wide then
    text_op(ops, x0 + pad, cy + 4, "Door", "ui", 12, C.soft)
    text_op(ops, x0 + pad + inner * 0.42, cy + 4, "In", "ui", 12, C.soft)
    text_op(ops, x0 + pad + inner * 0.60, cy + 4, "Opens into", "ui", 12, C.soft)
    text_op(ops, x0 + pad + inner * 0.79, cy + 4, "Size", "ui", 12, C.soft)
    text_op(ops, x0 + w - pad, cy + 4, "", "ui", 12, C.soft, "ne")
    box_op(ops, { x = x0 + pad, y = cy + 20, w = inner, h = 1 }, C.border, 0)
    cy = cy + 24
    for _, door in ipairs(rows) do
      if state.selected == door.id then box_op(ops, { x = x0 + pad, y = cy, w = inner, h = row_h }, { 1, 0.965, 0.77, 0.8 }, 6) end
      local colors = DOOR_COLORS[door.style] or DOOR_COLORS.gallery
      box_op(ops, { x = x0 + pad, y = cy + 8, w = 18, h = 32 }, colors.body, 4)
      box_op(ops, { x = x0 + pad + 4, y = cy + 12, w = 10, h = 3 }, colors.trim, 1)
      text_op(ops, x0 + pad + 28, cy + row_h / 2, crop(measure, "ui", Model.door_name(door, state), 14, inner * 0.36), "ui", 14, C.ink, "w")
      text_op(ops, x0 + pad + inner * 0.42, cy + row_h / 2, crop(measure, "body", Model.room_label(state, door.room), 13, inner * 0.16), "body", 13, C.soft, "w")
      text_op(ops, x0 + pad + inner * 0.60, cy + row_h / 2, crop(measure, "body", Model.room_label(state, door.to), 13, inner * 0.18), "body", 13, C.soft, "w")
      text_op(ops, x0 + pad + inner * 0.79, cy + row_h / 2, math.floor(door.scale * 100 + 0.5) .. "%", "ui", 13, C.ink, "w")
      status_tag(state, door, measure, ops, x0 + w - pad - 70, cy + row_h / 2 - 10, C)
      hit(hits, { id = "door_pick", data = door.id, enabled = true, r = { x = x0 + pad, y = cy, w = inner, h = row_h } })
      box_op(ops, { x = x0 + pad, y = cy + row_h - 1, w = inner, h = 1 }, C.border, 0)
      cy = cy + row_h
    end
    for _, door in ipairs(removed) do
      local colors = DOOR_COLORS[door.style] or DOOR_COLORS.gallery
      box_op(ops, { x = x0 + pad, y = cy + 8, w = 18, h = 32 }, { colors.body[1], colors.body[2], colors.body[3], 0.4 }, 4)
      text_op(ops, x0 + pad + 28, cy + row_h / 2, crop(measure, "ui", Model.door_name(door, state), 14, inner * 0.36), "ui", 14, C.soft, "w")
      text_op(ops, x0 + pad + inner * 0.42, cy + row_h / 2, Model.room_label(state, door.room), "body", 13, C.soft, "w")
      text_op(ops, x0 + pad + inner * 0.60, cy + row_h / 2, Model.room_label(state, door.to), "body", 13, C.soft, "w")
      text_op(ops, x0 + pad + inner * 0.79, cy + row_h / 2, math.floor(door.scale * 100 + 0.5) .. "%", "ui", 13, C.soft, "w")
      tag(measure, ops, x0 + w - pad - 70, cy + row_h / 2 - 10, "removed", C.warn_ink, C.warn, C)
      box_op(ops, { x = x0 + pad, y = cy + row_h - 1, w = inner, h = 1 }, C.border, 0)
      cy = cy + row_h
    end
  else
    for _, door in ipairs(rows) do
      local row = { x = x0 + pad, y = cy, w = inner, h = row_h }
      if state.selected == door.id then box_op(ops, row, { 1, 0.965, 0.77, 0.8 }, 10) end
      local colors = DOOR_COLORS[door.style] or DOOR_COLORS.gallery
      box_op(ops, { x = row.x + 8, y = cy + 12, w = 18, h = 32 }, colors.body, 4)
      text_op(ops, row.x + 34, cy + 12, crop(measure, "ui", Model.door_name(door, state), 15, inner - 100), "ui", 15, C.ink)
      text_op(ops, row.x + 34, cy + 34, crop(measure, "body", Model.room_label(state, door.room) .. " → " .. Model.room_label(state, door.to) .. " · " .. math.floor(door.scale * 100 + 0.5) .. "%", 12, inner - 120), "body", 12, C.soft)
      status_tag(state, door, measure, ops, row.x + inner - 74, cy + 14, C)
      hit(hits, { id = "door_pick", data = door.id, enabled = true, r = row })
      box_op(ops, { x = row.x, y = cy + row_h - 1, w = inner, h = 1 }, C.border, 0)
      cy = cy + row_h
    end
    for _, door in ipairs(removed) do
      local colors = DOOR_COLORS[door.style] or DOOR_COLORS.gallery
      box_op(ops, { x = x0 + pad + 8, y = cy + 12, w = 18, h = 32 }, { colors.body[1], colors.body[2], colors.body[3], 0.4 }, 4)
      text_op(ops, x0 + pad + 34, cy + 12, Model.door_name(door, state), "ui", 15, C.soft)
      text_op(ops, x0 + pad + 34, cy + 34, Model.room_label(state, door.room) .. " → " .. Model.room_label(state, door.to), "body", 12, C.soft)
      tag(measure, ops, x0 + pad + inner - 74, cy + 14, "removed", C.warn_ink, C.warn, C)
      box_op(ops, { x = x0 + pad, y = cy + row_h - 1, w = inner, h = 1 }, C.border, 0)
      cy = cy + row_h
    end
  end
  return { r = r, rows = rows, removed = removed }
end

-- Lay out the whole Doors screen. `view` carries the shell's `doors` state (see M.new); the returned
-- shape matches the other Studio sections: { ops, hits, clip, content, fields, wall }.
function M.layout(view, W, H, measure, clip, C)
  C = C or M.C
  local state = type(view) == "table" and type(view.doors) == "table" and view.doors or M.new()
  local ops, hits = {}, {}
  box_op(ops, { x = clip.x, y = clip.y, w = clip.w, h = clip.h }, C.wall, 0, "root")
  local wide = (W > 760 and H > 480)
  local x0 = wide and 280 or 16
  local content_w = wide and (W - x0 - 40) or (W - 32)
  local y = wide and 32 or (clip.y + 16)
  local heading_px = wide and 44 or 34

  heading(ops, x0, y, "Doors", heading_px, C)
  local sub = wrap(measure, "body",
    "Drag a door anywhere along the wall; paintings move aside to make room, or hang higher above a small door. Every door you add gets a way back.",
    16, wide and math.min(content_w, 700) or content_w)
  local sub_y = y + heading_px * 1.6 + 4
  text_op(ops, x0, sub_y, joined(sub), "body", 16, C.soft)
  local sub_h = #sub * 22
  y = sub_y + sub_h + 14

  -- Discard / Publish at the top, as the web has them.
  local busy = state.saving or state.busy
  local changed = M.changed(state)
  local discard_label = "Discard changes"
  local publish_label = "Publish doors"
  local dw = button_width(measure, discard_label, 42)
  local pw = button_width(measure, publish_label, 42)
  if wide then
    button(measure, ops, hits, x0 + content_w - dw - pw - 10, y, dw, 42, discard_label, "quiet", "door_discard", nil, changed and not busy, C)
    button(measure, ops, hits, x0 + content_w - pw, y, pw, 42, publish_label, "primary", "door_publish", nil, changed and not busy, C)
    y = y + 42 + 16
  else
    button(measure, ops, hits, x0, y, (content_w - 8) / 2, 40, discard_label, "quiet", "door_discard", nil, changed and not busy, C)
    button(measure, ops, hits, x0 + (content_w - 8) / 2 + 8, y, (content_w - 8) / 2, 40, publish_label, "primary", "door_publish", nil, changed and not busy, C)
    y = y + 40 + 12
  end

  -- Room tabs, with a dot when that room has changes waiting.
  local tx = x0
  local tab_h = 44
  for _, spec in ipairs(state.rooms) do
    local label = spec.label
    local tw = measure("ui", label, 14) + 34 + (M.room_changed(state, spec.id) and 14 or 0)
    local active = state.room == spec.id
    box_op(ops, { x = tx, y = y, w = tw, h = tab_h }, active and C.script or C.card, tab_h / 2)
    if not active then box_op(ops, { x = tx + 1, y = y + 1, w = tw - 2, h = tab_h - 2 }, C.border, tab_h / 2) end
    text_op(ops, tx + 13, y + tab_h / 2 + 1, label, "ui", 14, active and C.white or C.ink, "w")
    if M.room_changed(state, spec.id) then
      box_op(ops, { x = tx + tw - 14, y = y + tab_h / 2 - 3, w = 6, h = 6 }, active and C.pill or C.script, 3)
    end
    hit(hits, { id = "door_tab", data = spec.id, enabled = true, r = { x = tx, y = y, w = tw, h = tab_h } })
    tx = tx + tw + 8
  end
  y = y + tab_h + 12

  if state.notice and state.notice ~= "" then
    text_op(ops, x0, y, joined(wrap(measure, "body", state.notice, 14, content_w)), "body", 14, C.live_ink)
    y = y + #wrap(measure, "body", state.notice, 14, content_w) * 20 + 10
  end
  if state.problem and state.problem ~= "" then
    text_op(ops, x0, y, joined(wrap(measure, "body", state.problem, 14, content_w)), "body", 14, C.bad)
    y = y + #wrap(measure, "body", state.problem, 14, content_w) * 20 + 10
  end

  if state.stale then
    button(measure, ops, hits, x0, y, button_width(measure, "Reload", 40), 40, "Reload", "primary", "door_retry", nil, true, C)
    y = y + 40 + 12
  end

  if state.room == "hall" and state.draft_revision then
    y = y + plan_layout(state, x0, y, content_w, measure, C, ops, hits).h + 16
  end

  -- The wall.
  local wall_card = wall_layout(state, x0, y, content_w, measure, C, ops, hits)
  local wall = wall_card.wall
  y = wall_card.y + wall_card.h + 16

  local form
  if wide then
    local gap = 20
    local left_w = math.floor((content_w - gap) * (1 / 2.2))
    local right_w = content_w - gap - left_w
    form = form_card(state, x0, y, left_w, measure, C, ops, hits)
    local table = table_card(state, x0 + left_w + gap, y, right_w, measure, C, ops, hits, true)
    y = y + math.max(form.r.h, table.r.h) + 16
  else
    form = form_card(state, x0, y, content_w, measure, C, ops, hits)
    y = y + form.r.h + 14
    local table = table_card(state, x0, y, content_w, measure, C, ops, hits, false)
    y = y + table.r.h + 16
  end

  if state.status ~= "ready" then
    -- A loading or failed open: dim the screen behind a small card with a way to try again.
    box_op(ops, { x = clip.x, y = clip.y, w = clip.w, h = clip.h }, { C.wall[1], C.wall[2], C.wall[3], 0.55 }, 0)
    local cw = math.min(content_w - 32, 430)
    local cx = x0 + (content_w - cw) / 2
    local ch = 180
    local cy = clip.y + math.max(40, (clip.h - ch) / 2)
    card(ops, { x = cx, y = cy, w = cw, h = ch }, C)
    heading(ops, cx + 22, cy + 18, state.status == "loading" and "Opening the doors…" or "The doors can't open", 26, C)
    local body = state.status == "loading" and "One moment." or (state.error or "Check your connection and try again.")
    text_op(ops, cx + 22, cy + 70, joined(wrap(measure, "body", body, 14, cw - 44)), "body", 14, C.soft)
    if state.status ~= "loading" then
      button(measure, ops, hits, cx + 22, cy + 122, 150, 40, "Try again", "primary", "door_retry", nil, true, C)
    end
    return { ops = ops, hits = hits, clip = clip, content = clip.y + clip.h, fields = form and form.fields or {}, wall = wall }
  end

  return { ops = ops, hits = hits, clip = clip, content = y + 24, fields = form and form.fields or {}, wall = wall }
end

return M

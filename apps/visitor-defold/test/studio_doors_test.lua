-- The Doors screen (SA-09/10/11, lua/studio_doors.lua): the editor state, the save/publish/discard
-- requests, the wall's pointer drag and keyboard arrows, and the desktop/phone layout.
package.path = "./?.lua;" .. package.path
local D = require "lua.studio_doors"
local Model = require "lua.studio_doors_model"
local Studio = require "lua.studio"

local function measure(_font, s, px) return #tostring(s or "") * px * 0.55, px * 1.5 end

local function door(over)
  local d = {
    id = "atelier", room = "hall", x = -9.1, label = "Costume Atelier", style = "gallery", scale = 1,
    to = "atelier", toDoor = "gallery", under = false, guide = nil,
  }
  for k, v in pairs(over or {}) do d[k] = v end
  return d
end

-- A door with no partner (a nil field cannot be written through a table constructor's override).
local function loose(over)
  local d = door(over)
  d.toDoor = nil
  return d
end

local function base()
  local list = {
    door(),
    door({ id = "gallery", room = "atelier", x = -3.1, label = "To the hall", to = "hall", toDoor = "atelier" }),
    door({ id = "hall", room = "pond", x = -5.6, label = "To the museum", style = "forest", to = "hall" }),
  }
  list[3].toDoor = nil
  return list
end

local PAINTINGS = {
  { title = "First", imageUrl = "/api/media/pieces/p1/frame.png", w = 2, h = 1 },
  { title = "Second", imageUrl = "/api/media/pieces/p2/frame.png", w = 1, h = 1 },
}

local function body(over)
  local b = { draft = base(), published = base(), paintings = PAINTINGS, unpublished = false }
  for k, v in pairs(over or {}) do b[k] = v end
  return b
end

local function state(over)
  local s = D.new(body(), "hall")
  for k, v in pairs(over or {}) do s[k] = v end
  return s
end

local function layout(s, W, H)
  W, H = W or 1366, H or 768
  local clip = W > 760 and { x = 240, y = 0, w = W - 240, h = H } or { x = 0, y = 102, w = W, h = H - 102 }
  return D.layout({ doors = s, view = "doors", section = "doors" }, W, H, measure, clip)
end

local function find_hit(L, id, data)
  for _, set in ipairs({ L.hits, L.nav and L.nav.hits or {} }) do
    for _, h in ipairs(set) do
      if h.id == id and (data == nil or h.data == data) then return h end
    end
  end
  return nil
end

local function texts(L)
  local list = {}
  for _, op in ipairs(L.ops) do if op.k == "text" then list[#list + 1] = op.s end end
  return table.concat(list, "\n")
end

test("doors: the loaded editor picks the first hall door and knows the table's statuses", function()
  local s = state()
  eq(s.status, "ready")
  eq(s.room, "hall")
  eq(s.selected, "atelier")
  eq(#s.doors, 3)
  eq(D.changed(s), false)
  eq(D.status(s, D.find(s, "atelier")), "live")
  eq(D.status(s, D.find(s, "hall")), "live")
  ok(D.find(s, "nope") == nil)
  eq(D.field_specs(s)[1].id, "label")
  eq(#D.field_specs(s), 1, "a door with no guide has only the sign field")
end)

test("doors: switching room selects that room's door, keeps the fixed gate and resets the add target", function()
  local s = state()
  D.act(s, { id = "door_tab", data = "pond", enabled = true })
  eq(s.room, "pond")
  eq(s.selected, "hall")
  ok(Model.is_fixed(D.selected_door(s)))
  eq(s.new_to, "hall")
  D.act(s, { id = "door_pick", data = "gallery", enabled = true })
  eq(s.room, "atelier")
  eq(s.selected, "gallery")
end)

test("doors: a style change saves the whole set optimistically", function()
  local s = state()
  local req = D.act(s, { id = "door_style", data = "front", enabled = true })
  ok(req)
  eq(req.kind, "save")
  eq(req.method, "PUT")
  eq(req.path, "api/studio/doors")
  eq(#req.body.doors, 3)
  eq(D.find(s, "atelier").style, "front")
  eq(D.changed(s), true)
  eq(s.saving, true)
end)

test("doors: arrow keys step the chosen door by 0.2 and leave the fixed gate alone", function()
  local s = state()
  local req = D.nudge(s, "atelier", "right")
  ok(req)
  near(D.find(s, "atelier").x, -8.9, 1e-9)
  req = D.nudge(s, "atelier", "left")
  near(D.find(s, "atelier").x, -9.1, 1e-9)
  eq(D.nudge(s, "hall", "right"), nil, "the pond's gate never moves")
  eq(D.nudge(s, "nope", "right"), nil)
  -- The wall's left end is the floor the door may not leave.
  near(D.clamp_x(s, "hall", -100), -9.1, 1e-9)
  near(D.clamp_x(s, "atelier", -100), -3.1, 1e-9)
end)

test("doors: a size/where step is shown at once and saved only after it has rested 0.7 s", function()
  local s = state()
  eq(D.act(s, { id = "door_scale_up", enabled = true }), nil)
  eq(s.slide.field, "scale")
  near(s.slide.value, 1.05, 1e-9)
  eq(s.saving, false)
  eq(D.tick(s, 0.5), nil)
  local req = D.tick(s, 0.25)
  ok(req)
  eq(req.kind, "save")
  near(D.find(s, "atelier").scale, 1.05, 1e-9)
  eq(s.slide, nil)

  -- The clamp at the top of the range.
  for _ = 1, 30 do D.slide_by(s, "atelier", "scale", 0.05) end
  D.commit_slide(s)
  near(D.find(s, "atelier").scale, Model.MAX_DOOR_SCALE, 1e-9)
end)

test("doors: dragging a door on the wall maps the pointer to world units and saves on release", function()
  local s = state()
  local L = layout(s)
  ok(L.wall)
  eq(D.pointer_down(s, "atelier"), true)
  ok(D.pointer_move(s, L.wall.x + 200))
  near(s.drag.x, Model.round05(L.wall.min + 200 / L.wall.ppu), 1e-9)
  local req = D.pointer_up(s)
  ok(req)
  near(D.find(s, "atelier").x, Model.round05(L.wall.min + 200 / L.wall.ppu), 1e-9)
  eq(s.drag, nil)

  -- The fixed gate cannot be dragged, but clicking it still selects it.
  D.pointer_down(s, "hall")
  eq(s.selected, "hall", "clicking the fixed gate still selects it")
  eq(s.room, "pond")
  eq(s.drag, nil)
end)

test("doors: adding makes a pair, selects the new door, and removing takes both after a second tap", function()
  local s = state()
  local req = D.act(s, { id = "door_add", enabled = true })
  ok(req)
  eq(#s.doors, 5)
  eq(s.selected, "hall-atelier-1")
  eq(D.find(s, "hall-atelier-1").toDoor, "atelier-hall-1")
  eq(D.find(s, "atelier-hall-1").toDoor, "hall-atelier-1")

  eq(D.act(s, { id = "door_remove", enabled = true }), nil, "the first tap only asks")
  eq(s.removing, true)
  local removed = D.act(s, { id = "door_remove", enabled = true })
  ok(removed)
  eq(#s.doors, 3)
  eq(D.find(s, "hall-atelier-1"), nil)
end)

test("doors: a door too close to another is not applied, and the editor says why", function()
  local s = state()
  local fixed = door({ id = "hall", room = "pond", x = -5.6, style = "forest", to = "hall", label = "To the museum" })
  fixed.toDoor = nil
  s.doors = { loose({ id = "one", x = 0 }), loose({ id = "two", x = 5 }), fixed }
  local req = D.edit(s, "one", { x = 4 })
  eq(req, nil)
  eq(s.problem, Model.REASONS.too_close)
  near(D.find(s, "one").x, 0, 1e-9)
end)

test("doors: the sign and lines save on commit, trimmed, and only when they changed", function()
  local s = state()
  D.fields(s, { label = "  Costume Atelier  " })
  eq(s.field_label_dirty, false)
  eq(D.commit_fields(s), nil)

  D.fields(s, { label = "  The Atelier  " })
  eq(s.field_label_dirty, true)
  local req = D.commit_fields(s)
  ok(req)
  eq(D.find(s, "atelier").label, "The Atelier")

  D.act(s, { id = "door_guide_next", enabled = true })
  ok(D.find(s, "atelier").guide)
  eq(D.field_specs(s)[2].id, "lines")
  D.receive(s, "save", 200, nil)
  D.fields(s, { lines = " One \n\n  Two  \n" })
  req = D.commit_fields(s)
  ok(req)
  eq(#D.find(s, "atelier").guide.lines, 2)
  eq(D.find(s, "atelier").guide.lines[1], "One")
  eq(D.find(s, "atelier").guide.lines[2], "Two")
end)

test("doors: a guide cycles through the cast and back to no guide", function()
  local s = state()
  D.act(s, { id = "door_guide_next", enabled = true })
  eq(D.find(s, "atelier").guide.npc, "pip")
  eq(D.find(s, "atelier").guide.lines[1], "Hello there! This door leads to the fashion area.")
  D.act(s, { id = "door_guide_next", enabled = true })
  eq(D.find(s, "atelier").guide.npc, "bram")
  D.act(s, { id = "door_guide_prev", enabled = true })
  eq(D.find(s, "atelier").guide.npc, "pip")
  D.act(s, { id = "door_guide_prev", enabled = true })
  eq(D.find(s, "atelier").guide, nil)
  eq(#D.field_specs(s), 1)
end)

test("doors: under a painting toggles only on a hall door", function()
  local s = state()
  local req = D.act(s, { id = "door_under", enabled = true })
  ok(req)
  eq(D.find(s, "atelier").under, true)
  D.act(s, { id = "door_tab", data = "pond", enabled = true })
  D.receive(s, "save", 200, nil)
  eq(D.act(s, { id = "door_under", enabled = true }), nil)
  eq(D.find(s, "hall").under, false)
end)

test("doors: publish and discard ask the routes and apply the server's answer", function()
  local s = state()
  D.edit(s, "atelier", { label = "A new sign" })
  local pub = D.act(s, { id = "door_publish", enabled = true })
  eq(pub.kind, "publish")
  eq(pub.path, "api/studio/doors/publish")
  D.receive(s, "publish", 200, { ok = true })
  eq(D.changed(s), false)
  eq(s.notice, "The doors are live")
  eq(s.busy, false)

  D.edit(s, "atelier", { label = "Unsaved" })
  local dis = D.act(s, { id = "door_discard", enabled = true })
  eq(dis.kind, "discard")
  D.receive(s, "discard", 200, { ok = true })
  eq(D.find(s, "atelier").label, "A new sign")
  eq(D.changed(s), false)
  eq(s.notice, "Back to the doors that are live")
end)

test("doors: a refused save puts the doors back and shows the server's reason", function()
  local s = state()
  D.edit(s, "atelier", { label = "New" })
  D.receive(s, "save", 400, { error = "The doors could not be saved" })
  eq(s.saving, false)
  eq(D.find(s, "atelier").label, "Costume Atelier")
  eq(s.problem, "The doors could not be saved")
end)

test("doors: publishing with a typed sign saves it first and then publishes", function()
  local s = state()
  D.fields(s, { label = "Typed sign" })
  local req = D.act(s, { id = "door_publish", enabled = true })
  eq(req.kind, "save")
  eq(s.after_save, "publish")
  local next_req = D.receive(s, "save", 200, nil)
  ok(next_req)
  eq(next_req.kind, "publish")
  eq(D.find(s, "atelier").label, "Typed sign")
end)

test("doors: a failed open says so, and Try again asks for the state again", function()
  local s = D.new()
  eq(s.status, "loading")
  D.receive(s, "load", 401, nil)
  eq(s.status, "error")
  ok(s.error:find("session"))
  local L = layout(s)
  local retry = find_hit(L, "door_retry")
  ok(retry)
  local req = D.act(s, { id = "door_retry", enabled = true })
  eq(req.kind, "load")
  eq(req.path, "api/studio/doors")
end)

test("doors layout: desktop has the wall, the room tabs and the whole door table", function()
  local s = state()
  local L = layout(s, 1366, 768)
  ok(L.wall)
  near(L.wall.w, 1026, 1)
  local body = texts(L)
  ok(body:find("Doors", 1, true), "heading")
  ok(body:find("Every door", 1, true), "table")
  ok(body:find("Discard changes", 1, true), "discard")
  ok(body:find("Publish doors", 1, true), "publish")
  ok(body:find("Sign above it", 1, true), "sign field")
  ok(body:find("Door style", 1, true), "style field")
  ok(body:find("Where on the wall", 1, true), "x field")
  ok(body:find("Under a painting", 1, true), "under toggle")
  ok(body:find("Costume Atelier", 1, true), "door name")
  ok(body:find("The hall", 1, true), "room")
  ok(body:find("live", 1, true), "status tag")
  for _, room in ipairs({ "hall", "atelier", "pond" }) do ok(find_hit(L, "door_tab", room), room) end
  ok(find_hit(L, "door_publish"))
  ok(find_hit(L, "door_add"))
  ok(find_hit(L, "door_style", "gallery"))
  ok(find_hit(L, "door_scale_up"))
  ok(find_hit(L, "door_x_up"))
  ok(find_hit(L, "door_guide_next"))
  ok(find_hit(L, "door_remove"))
  ok(find_hit(L, "door_pick", "atelier"))
  ok(L.fields.label, "the sign field overlays the card")
  eq(L.fields.lines, nil)
  ok(L.content > 768, "the whole screen scrolls")
  -- Scrolling the wall keeps every hit inside the content's vertical scroller.
  for _, h in ipairs(L.hits) do ok(h.r and h.r.w > 0, "every hit has a box") end
end)

test("doors layout: a guide adds the lines field and the table marks removed doors", function()
  local s = state()
  D.act(s, { id = "door_guide_next", enabled = true })
  local L = layout(s)
  ok(L.fields.label)
  ok(L.fields.lines)
  ok(texts(L):find("What they say", 1, true))

  -- A published door no longer in the draft is listed as removed.
  s.doors = { D.find(s, "atelier"), D.find(s, "gallery") }
  L = layout(s)
  ok(texts(L):find("removed", 1, true))
end)

test("doors layout: phone stacks the form and the table, with a narrower wall", function()
  local s = state()
  local phone = layout(s, 390, 844)
  local desk = layout(s, 1366, 768)
  ok(phone.wall.w < desk.wall.w)
  ok(phone.content > desk.content)
  ok(find_hit(phone, "door_publish"))
  ok(find_hit(phone, "door_add"))
  ok(find_hit(phone, "door_pick", "atelier"))
  ok(texts(phone):find("Every door", 1, true))
  ok(texts(phone):find("Costume Atelier", 1, true))
  -- The phone's rows are stacked cards, not the desktop table's five columns.
  ok(texts(phone):find("→", 1, true))
end)

test("doors layout: panning the wall scrolls it, clamped at both ends", function()
  local s = state()
  layout(s)
  ok(s.wall)
  D.act(s, { id = "door_scroll", data = "right", enabled = true })
  ok(s.scroll > 0)
  D.act(s, { id = "door_scroll", data = "left", enabled = true })
  eq(s.scroll, 0)
  D.act(s, { id = "door_scroll", data = "left", enabled = true })
  eq(s.scroll, 0)
end)

test("doors: the shell's nav opens the Doors screen, not the coming-soon panel", function()
  local L = Studio.layout({ view = "doors", section = "doors", overview = { waiting = { total = 0, locations = {} } }, doors = state() }, 1366, 768, measure)
  ok(L.content.ops)
  ok(L.content.wall)
  local body = {}
  for _, op in ipairs(L.content.ops) do if op.k == "text" then body[#body + 1] = op.s end end
  ok(table.concat(body, "\n"):find("Every door", 1, true))
end)

test("SA-16: the Doors editor has a complete, stable Tab order, its fields in the form", function()
  local Focus = require "lua.studio_focus"
  local s = state()
  D.act(s, { id = "door_pick", data = "atelier", enabled = true })
  D.act(s, { id = "door_guide_next", enabled = true })
  for _, size in ipairs({ { 1366, 768 }, { 390, 844 } }) do
    for _, st in ipairs({ state(), s }) do
      local L = Studio.layout({ view = "doors", section = "doors", overview = { waiting = { total = 0, locations = {} } }, doors = st }, size[1], size[2], measure)
      eq(table.concat(Focus.audit(L, "doors"), "; "), "", "doors " .. size[1])
    end
  end
  s.removing = true
  eq(Focus.escape({ view = "doors", doors = s }), "door_unarm", "Escape takes back the armed Remove first")
end)

-- A server that knows anchors: the draft comes with a revision, and every hall door with its anchor.
local function anchored(over)
  local list = base()
  list[1].anchorId = "atelier"
  list[4] = loose({ id = "hall-pond-1", x = 17.3, label = "Pond", style = "forest", to = "pond", anchorId = "pond" })
  local s = D.new(body({ draft = list, published = Model.clone(list), draftRevision = "r1" }), "hall")
  for k, v in pairs(over or {}) do s[k] = v end
  return s
end

test("doors plan: a free place moves the chosen door and leaves its x; a taken place chooses its door", function()
  local s = anchored()
  local L = layout(s)
  ok(texts(L):find("Places in the hall", 1, true))
  local req = D.act(s, find_hit(L, "door_spot", "door-1"))
  eq(req.kind, "save")
  eq(req.body.doorFormat, 2)
  eq(req.body.draftRevision, "r1")
  eq(req.body.doors[1].anchorId, "door-1")
  eq(req.body.doors[1].x, -9.1)
  D.receive(s, "save", 200, { ok = true, draftRevision = "r2" })
  eq(s.draft_revision, "r2")
  eq(D.changed(s), true)

  s.plan_scroll = 800
  eq(D.act(s, find_hit(layout(s), "door_spot", "pond")), nil)
  eq(s.selected, "hall-pond-1")
  eq(D.act(s, find_hit(layout(s), "door_spot", "atelier")), nil)
  eq(s.problem, Model.REASONS.wrong_anchor)
  eq(D.find(s, "hall-pond-1").anchorId, "pond")
end)

test("doors plan: a door added here is saved with the place it is shown at", function()
  local s = anchored()
  s.new_to = "pond"
  local req = D.act(s, { id = "door_add", enabled = true })
  eq(req.body.doors[5].id, "hall-pond-2")
  eq(req.body.doors[5].anchorId, "door-0")
  eq(req.body.doors[3].anchorId, nil, "the pond's own gate has no hall place")
end)

test("doors plan: a change made while saving waits, then names the draft that save left", function()
  local s = anchored()
  ok(D.edit(s, "atelier", { label = "One" }))
  eq(D.edit(s, "atelier", { label = "Two" }), nil)
  local again = D.receive(s, "save", 200, { ok = true, draftRevision = "r2" })
  eq(again.kind, "save")
  eq(again.body.draftRevision, "r2")
  eq(again.body.doors[1].label, "Two")
  eq(D.receive(s, "save", 200, { ok = true, draftRevision = "r3" }), nil)
  eq(s.saving, false)
end)

test("doors plan: a sign typed before choosing a style is still sent", function()
  local s = anchored()
  D.fields(s, { label = "Typed" })
  local req = D.act(s, { id = "door_style", data = "front", enabled = true })
  eq(req.body.doors[1].label, "Typed")
  local again = D.receive(s, "save", 200, { ok = true, draftRevision = "r2" })
  eq(again.body.doors[1].style, "front")
  eq(again.body.doors[1].label, "Typed")
end)

test("doors plan: a stale save puts the doors back and offers Reload", function()
  local s = anchored()
  D.edit(s, "atelier", { label = "Mine" })
  D.receive(s, "save", 409, { error = "The doors were changed somewhere else." })
  eq(D.find(s, "atelier").label, "Costume Atelier")
  eq(s.draft_revision, "r1")
  eq(D.act(s, find_hit(layout(s), "door_retry")).kind, "load")
  D.receive(s, "load", 200, body({ draftRevision = "r9" }))
  eq(s.stale, false)
  eq(s.problem, nil)
  eq(s.draft_revision, "r9")
end)

test("doors plan: publish and discard take the draft's new revision", function()
  local s = anchored()
  D.receive(s, "publish", 200, { ok = true, draftRevision = "r5" })
  eq(s.draft_revision, "r5")
  D.receive(s, "discard", 200, { ok = true, draftRevision = "r6" })
  eq(s.draft_revision, "r6")
end)

test("doors plan: a server without anchors gets the old save, and no plan is shown", function()
  local s = state()
  local req = D.edit(s, "atelier", { label = "New" })
  eq(req.body.doorFormat, nil)
  eq(req.body.doors[1].anchorId, nil)
  eq(find_hit(layout(s), "door_spot"), nil)
end)

test("doors plan: every place can be reached on a phone, and Tab order stays complete", function()
  local Focus = require "lua.studio_focus"
  local s = anchored()
  local seen = {}
  for _ = 1, #require("lua.hall_doors").PLAN + 2 do
    local L = Studio.layout({ view = "doors", section = "doors", overview = { waiting = { total = 0, locations = {} } }, doors = s }, 390, 844, measure)
    eq(table.concat(Focus.audit(L, "doors"), "; "), "")
    for _, h in ipairs(L.content.hits) do
      if h.id == "door_spot" then
        seen[h.data] = true
        ok(h.r.x >= 0 and h.r.x + h.r.w <= 390)
      end
    end
    D.act(s, { id = "door_plan_scroll", data = "right", enabled = true })
  end
  for _, anchor in ipairs({ "atelier", "pond", "door-0", "door-1", "door-2" }) do ok(seen[anchor], anchor) end
end)

test("doors plan: when a second save fails the first one stays, not the edit that never landed", function()
  local s = anchored()
  D.edit(s, "atelier", { anchorId = "door-1" })
  eq(D.edit(s, "atelier", { anchorId = "door-2" }), nil)
  local req = D.receive(s, "save", 200, { ok = true, draftRevision = "r2" })
  eq(req.body.doors[1].anchorId, "door-2")
  D.receive(s, "save", 500, {})
  eq(s.doors[1].anchorId, "door-1")
end)

test("doors plan: publish waits for a step not yet saved, and a step on another number saves the one before", function()
  local s = anchored()
  s.selected = "atelier"
  local function press(id) return D.act(s, { id = id, enabled = true }) end
  local size = s.doors[1].scale
  eq(press("door_scale_up"), nil)
  local req = press("door_publish")
  eq(req.kind, "save") ok(req.body.doors[1].scale ~= size)
  eq(D.receive(s, "save", 200, { ok = true, draftRevision = "r2" }).kind, "publish")
  D.receive(s, "publish", 200, { ok = true })
  size = s.doors[1].scale
  press("door_scale_down")
  req = press("door_x_up")
  eq(req.kind, "save") ok(req.body.doors[1].scale ~= size)
end)

-- The Hang paintings board (apps/web/src/app/studio/hang/page.tsx, HangBoard.tsx) as a pure
-- model + layout: no Defold calls and no HTTP, so test/studio_hang_test.lua runs it under LuaJIT.
-- main/studio/studio.gui_script paints the ops with main/pond/ops.lua, loads the thumbnails and
-- sends the SA-01 location routes. The board read comes from GET /api/studio/hang, the same
-- `hangService.board` the web page renders.
--
-- The web wall scrolls sideways and uses HTML5 drag-and-drop; neither exists as a general Defold
-- widget. The simplest matching behaviour here is: the row wraps into lines inside the wall (the
-- reading order is unchanged), and a press-drag-release on a painting drops it on the slot or
-- frame under the pointer. Every drop is one POST; a cross-room move is one `place` request.
local M = {}

local function hex(s)
  return { tonumber(s:sub(1, 2), 16) / 255, tonumber(s:sub(3, 4), 16) / 255, tonumber(s:sub(5, 6), 16) / 255, 1 }
end

M.C = {
  wall = hex("fff1d2"),
  card = hex("fffaf0"),
  border = hex("ecd7b2"),
  ink = hex("6d402e"),
  soft = hex("9a7361"),
  script = hex("c22252"),
  pill = hex("ffef83"),
  pill_edge = hex("d8a41c"),
  hall_wall = hex("741633"),
  hall_ink = hex("fdebc8"),
  atelier = hex("3a0f12"),
  floor = hex("8a5c3c"),
  atelier_floor = hex("2a0a0c"),
  gold = hex("d9b36c"),
  art = hex("f6e8cc"),
  tray = hex("e9d4ad"),
  bad = hex("c0533a"),
  warn = hex("ffd9c7"),
  warn_ink = hex("8a3a22"),
  live = hex("d4ead9"),
  live_ink = hex("2f5a3d"),
  white = hex("ffffff"),
}

M.TITLE = "Hang paintings"
M.SUBTITLE = "Drag paintings onto the wall. Nothing changes for visitors until you publish."
M.PLACE_FAILED = "That painting could not be moved just now."
M.PUBLISH_FAILED = "That room could not be published just now."
M.DISCARD_FAILED = "Those changes could not be discarded just now."
M.LOAD_FAILED = "The hang board could not be opened. Try again."
M.PUBLISHED = "%s is live"
M.DISCARDED = "Back to what is live"
M.TAKEN_DOWN = "Taken down in the draft. Publish its location to make it live."
M.PLACED = "Placed in %s as a draft. Publish it to make it live."

local function str(value)
  return type(value) == "string" and value or nil
end

local function num(value)
  return type(value) == "number" and value or nil
end

-- The board as the Studio GUI keeps it: every name normalised, JSON nulls dropped, and `state`
-- pointing at the same table as its entry in `states` (the room tabs highlight it by identity).
function M.from(body)
  if type(body) ~= "table" or type(body.state) ~= "table" then return nil end
  local board = { states = {}, works = {}, tray = {} }
  for _, raw in ipairs(type(body.states) == "table" and body.states or {}) do
    if type(raw) == "table" and type(raw.id) == "string" then
      local state = {
        id = raw.id,
        label = str(raw.label) or raw.id,
        kind = raw.kind == "spots" and "spots" or "row",
        spots = {},
        row = {},
        liveRow = {},
        unpublished = raw.unpublished == true,
      }
      for _, spot in ipairs(type(raw.spots) == "table" and raw.spots or {}) do
        if type(spot) == "table" and type(spot.id) == "string" then
          state.spots[#state.spots + 1] = {
            id = spot.id,
            label = str(spot.label) or spot.id,
            pieceId = str(spot.pieceId),
            livePieceId = str(spot.livePieceId),
          }
        end
      end
      for _, id in ipairs(type(raw.row) == "table" and raw.row or {}) do
        if type(id) == "string" then state.row[#state.row + 1] = id end
      end
      for _, id in ipairs(type(raw.liveRow) == "table" and raw.liveRow or {}) do
        if type(id) == "string" then state.liveRow[#state.liveRow + 1] = id end
      end
      board.states[#board.states + 1] = state
    end
  end
  for _, state in ipairs(board.states) do
    if state.id == body.state.id and not board.state then board.state = state end
  end
  board.state = board.state or board.states[1]
  if not board.state then return nil end
  for id, raw in pairs(type(body.works) == "table" and body.works or {}) do
    if type(raw) == "table" and type(id) == "string" then
      board.works[id] = {
        id = id,
        title = str(raw.title) or "untitled",
        imageUrl = str(raw.imageUrl),
        aspect = num(raw.aspect),
        elsewhere = str(raw.elsewhere),
      }
    end
  end
  for _, raw in ipairs(type(body.tray) == "table" and body.tray or {}) do
    if type(raw) == "table" and type(raw.id) == "string" then
      board.tray[#board.tray + 1] = board.works[raw.id] or {
        id = raw.id,
        title = str(raw.title) or "untitled",
        imageUrl = str(raw.imageUrl),
        aspect = num(raw.aspect),
        elsewhere = str(raw.elsewhere),
      }
    end
  end
  return board
end

-- Whether a painting on this wall is live: a row slot compares with `liveRow`, a fixed frame
-- compares its drafted painting with the live one.
function M.tag(board, id)
  if not board or type(id) ~= "string" then return nil end
  local state = board.state
  for index, other in ipairs(state.row) do
    if other == id then return (state.liveRow[index] == id) and "live" or "not live yet" end
  end
  for _, spot in ipairs(state.spots) do
    if spot.pieceId == id then return spot.livePieceId == id and "live" or "not live yet" end
  end
  return nil
end

function M.spot(board, spot_id)
  for _, spot in ipairs(board and board.state.spots or {}) do
    if spot.id == spot_id then return spot end
  end
  return nil
end

-- The plaque's first line: "Bruce's Chronicles · left frame" -> "Bruce's Chronicles", as the web's
-- `spot.label.split(' · ')[1]`.
function M.plaque(label)
  local name = tostring(label or ""):match("^(.-) · ")
  return name or tostring(label or "")
end

function M.storage_hint(board)
  if not board or board.state.kind == "row" then
    return "Drag one onto the wall, or click it and hang it."
  end
  for _, spot in ipairs(board.state.spots) do
    if not spot.pieceId then return "Drag one onto a frame, or click it and choose a frame." end
  end
  return "Drag one onto a frame to swap it in."
end

-- What the Selected card shows: the chosen work, which row slot or frame holds it, and whether
-- it came from the tray. A selected `spot:<id>` is an empty frame.
function M.selection(board, selected)
  local out = { selected = selected }
  if not board or type(selected) ~= "string" then return out end
  local prefix, spot_id = selected:match("^(spot):(.+)$")
  if prefix then
    out.empty_spot = M.spot(board, spot_id)
    return out
  end
  out.work = board.works[selected]
  for i, id in ipairs(board.state.row) do if id == selected then out.in_row = i end end
  for _, spot in ipairs(board.state.spots) do if spot.pieceId == selected then out.spot = spot end end
  if not out.work then
    for _, work in ipairs(board.tray) do if work.id == selected then out.work = work end end
  end
  out.from_tray = out.work ~= nil and out.in_row == nil and out.spot == nil
  return out
end

-- The target a drop means, exactly as HangBoard.tsx's `dropped` computes it: a row drop goes
-- after the slot before the pointer (or first), a frame drop names that spot. Dropping a
-- painting on itself is not a move.
function M.target(board, dragged, drop)
  local state = board and board.state
  if not state or type(drop) ~= "string" then return nil end
  if state.kind == "spots" then
    local _, spot_id = drop:match("^(spot):(.+)$")
    if not spot_id then return nil end
    return state.id .. "|" .. spot_id
  end
  if drop == "end" then return state.id .. "|end" end
  local _, before = drop:match("^(slot):(.+)$")
  if not before or before == dragged then return nil end
  local others = {}
  for _, id in ipairs(state.row) do if id ~= dragged then others[#others + 1] = id end end
  local at
  for i, id in ipairs(others) do if id == before then at = i end end
  if not at then return nil end
  if at <= 1 then return state.id .. "|start" end
  return state.id .. "|" .. others[at - 1]
end

-- The one request a board hit makes; nil when the hit is not actionable. `h` is a layout hit,
-- or the GUI's synthesized { id = "hang_place", piece, target }.
function M.request(board, h)
  if not board or type(h) ~= "table" then return nil end
  local state = board.state
  if h.id == "hang_place" then
    if type(h.piece) ~= "string" or type(h.target) ~= "string" then return nil end
    return {
      kind = "place",
      method = "POST",
      path = "api/studio/locations/place",
      body = { id = h.piece, target = h.target },
      target = h.target,
    }
  elseif h.id == "hang_nudge" then
    if type(h.piece) ~= "string" or (h.by ~= "up" and h.by ~= "down") then return nil end
    return {
      kind = "nudge",
      method = "POST",
      path = "api/studio/locations/nudge",
      body = { location = state.id, id = h.piece, by = h.by },
    }
  elseif h.id == "hang_publish" then
    return { kind = "publish", method = "POST", path = "api/studio/locations/publish", body = { location = state.id } }
  elseif h.id == "hang_discard" then
    return { kind = "discard", method = "POST", path = "api/studio/locations/discard", body = { location = state.id } }
  end
  return nil
end

local function error_text(body)
  if type(body) ~= "table" then return nil end
  if type(body.error) == "string" and body.error ~= "" then return body.error end
  return nil
end

-- Apply one answer to the GUI's board state. Success messages are the web actions' own copy; a
-- failure keeps the server's reason when it sends one.
function M.receive(state, kind, status, body)
  if type(state) ~= "table" then return end
  state.busy = false
  if status == 200 and type(body) == "table" then
    if kind == "place" then
      if type(body.label) == "string" and body.label ~= "" then
        state.notice, state.notice_bad = (M.PLACED):format(body.label), false
      else
        state.notice, state.notice_bad = M.TAKEN_DOWN, false
      end
    elseif kind == "publish" then
      state.notice, state.notice_bad = (M.PUBLISHED):format(str(body.label) or "That room"), false
    elseif kind == "discard" then
      state.notice, state.notice_bad = M.DISCARDED, false
    else
      state.notice, state.notice_bad = nil, false
    end
    state.selected = nil
    state.reload = true
  elseif status == 0 or status == nil then
    state.notice = kind == "publish" and M.PUBLISH_FAILED or (kind == "discard" and M.DISCARD_FAILED or M.PLACE_FAILED)
    state.notice_bad = true
    state.selected = nil
  else
    state.notice = error_text(body) or (kind == "publish" and M.PUBLISH_FAILED or (kind == "discard" and M.DISCARD_FAILED or M.PLACE_FAILED))
    state.notice_bad = true
    state.selected = nil
  end
end

---------------------------------------------------------------- layout helpers (CSS px, y down)

local function text_op(ops, x, y, s, font, px, color, pivot)
  if s == nil or s == "" then return end
  ops[#ops + 1] = { k = "text", x = x, y = y, s = s, font = font, px = px, color = color or M.C.ink, pivot = pivot or "nw" }
end

local function box_op(ops, r, color, radius)
  ops[#ops + 1] = { k = "box", r = r, color = color, radius = radius or 0 }
end

local function button_width(measure, label, px, h)
  return measure("ui", label or "", px) + h * 1.1
end

local function button(measure, ops, hits, r, label, kind, action, data, enabled)
  local bg, fg = M.C.pill, M.C.ink
  if kind == "primary" then bg, fg = M.C.script, M.C.white end
  if kind == "quiet" then bg, fg = M.C.card, M.C.ink end
  if kind == "danger" then bg, fg = M.C.card, M.C.bad end
  local a = enabled == false and 0.45 or 1
  box_op(ops, r, { bg[1], bg[2], bg[3], a }, r.h / 2)
  text_op(ops, r.x + r.w / 2, r.y + r.h / 2, label, "ui", math.max(13, r.h * 0.34), { fg[1], fg[2], fg[3], enabled == false and 0.6 or 1 }, "c")
  if action then
    local hit = { id = action, data = type(data) == "table" and data or data, enabled = enabled ~= false, r = r }
    if type(data) == "table" then
      for k, v in pairs(data) do hit[k] = v end
    end
    hits[#hits + 1] = hit
  end
  return r
end

local function card(ops, r)
  box_op(ops, { x = r.x - 2, y = r.y - 2, w = r.w + 4, h = r.h + 4 }, M.C.border, 26)
  box_op(ops, r, M.C.card, 24)
end

local function heading(ops, x, y, s, px)
  text_op(ops, x, y, s, "title", px, M.C.script)
end

local function wrapped(measure, font, text, px, maxw)
  local lines = {}
  local line = ""
  for word in tostring(text or ""):gmatch("%S+") do
    local try = line == "" and word or (line .. " " .. word)
    if line ~= "" and measure(font, try, px) > maxw then
      lines[#lines + 1] = line
      line = word
    else
      line = try
    end
  end
  if line ~= "" then lines[#lines + 1] = line end
  return table.concat(lines, "\n"), #lines
end

-- The wall background, the hint and the floor. Returns the content top.
local function wall_shell(measure, ops, r, state)
  box_op(ops, r, state.kind == "spots" and M.C.atelier or M.C.hall_wall, 24)
  local hint = state.kind == "row" and "As visitors walk it, left to right" or "Each frame holds one painting, cropped to the frame"
  local hw = math.min(measure("body", hint, 14) + 28, r.w - 40)
  box_op(ops, { x = r.x + 20, y = r.y + 16, w = hw, h = 30 }, { 0, 0, 0, 0.28 }, 15)
  text_op(ops, r.x + 20 + hw / 2, r.y + 31, hint, "body", 14, M.C.hall_ink, "c")
  box_op(ops, { x = r.x, y = r.y + r.h - 56, w = r.w, h = 56 }, state.kind == "spots" and M.C.atelier_floor or M.C.floor, 0)
  return r.y + 58
end

local function draw_frame(ops, images, r, work, selected, faded)
  local a = faded and 0.4 or 1
  if selected then
    box_op(ops, { x = r.x - 5, y = r.y - 5, w = r.w + 10, h = r.h + 10 }, { M.C.pill[1], M.C.pill[2], M.C.pill[3], 0.9 }, 10)
  end
  box_op(ops, r, { M.C.gold[1], M.C.gold[2], M.C.gold[3], a }, 6)
  local art = { x = r.x + r.w * 0.15, y = r.y + r.h * 0.11, w = r.w * 0.7, h = r.h * 0.78 }
  box_op(ops, art, { M.C.art[1], M.C.art[2], M.C.art[3], a }, 2)
  if work and work.imageUrl then images[#images + 1] = { id = work.id, r = art } end
end

-- One wall slot: number, frame, plaque. `opts.hit` is the hit the GUI also uses as a drop target.
local function slot(measure, ops, hits, images, x, y, w, opts)
  local frame_h = opts.frame_h
  local frame_w = math.min(opts.frame_w, w)
  local fx = x + (w - frame_w) / 2
  if opts.index then
    box_op(ops, { x = fx - 15, y = y - 4, w = 30, h = 30 }, M.C.hall_ink, 15)
    text_op(ops, fx, y + 11, tostring(opts.index), "ui", 14, M.C.hall_wall, "c")
  end
  draw_frame(ops, images, { x = fx, y = y + 10, w = frame_w, h = frame_h }, opts.work, opts.selected, opts.faded)
  local plaque_w = math.min(opts.plaque_w or 190, w)
  local py = y + 10 + frame_h + 10
  local label = opts.work and opts.work.title or (opts.empty_label or "empty")
  text_op(ops, x + w / 2, py + 4, wrapped(measure, "body", label, 13, plaque_w - 8), "body", 13, M.C.hall_ink, "n")
  if opts.tag then
    local tw = math.max(44, measure("ui", opts.tag, 11) + 16)
    local bg = opts.tag == "live" and M.C.live or M.C.pill
    local fg = opts.tag == "live" and M.C.live_ink or M.C.ink
    box_op(ops, { x = x + (w - tw) / 2, y = py + 26, w = tw, h = 18 }, bg, 9)
    text_op(ops, x + w / 2, py + 35, opts.tag, "ui", 11, fg, "c")
  end
  if opts.hit then
    opts.hit.r = { x = x, y = y, w = w, h = 10 + frame_h + 52 }
    hits[#hits + 1] = opts.hit
  end
end

-- Tray tile: picture then title (and where it hangs now).
local function tray_tile(measure, ops, hits, images, r, work, selected)
  local pic_h = r.w * 4 / 3
  if selected then
    box_op(ops, { x = r.x - 3, y = r.y - 3, w = r.w + 6, h = pic_h + 6 }, M.C.pill_edge, 12)
  end
  local pic = { x = r.x, y = r.y, w = r.w, h = pic_h }
  box_op(ops, pic, M.C.tray, 10)
  if work.imageUrl then images[#images + 1] = { id = work.id, r = { x = pic.x + 2, y = pic.y + 2, w = pic.w - 4, h = pic.h - 4 } } end
  local label = work.title .. (work.elsewhere and (" · " .. work.elsewhere) or "")
  text_op(ops, r.x, r.y + pic_h + 5, wrapped(measure, "body", label, 12, r.w), "body", 12, M.C.ink, "nw")
  hits[#hits + 1] = { id = "hang_select", data = work.id, drag = work.id, r = { x = r.x, y = r.y, w = r.w, h = pic_h + 34 } }
end

-- The board: header (title, subtitle, Discard/Publish), room tabs, the wall and the sidebar.
-- `view` is { hang = board, selected, dragging, over, notice, notice_bad }, already inside the
-- Studio shell's content clip.
function M.layout(view, W, H, measure, clip)
  local ops, hits, images = {}, {}, {}
  box_op(ops, { x = clip.x, y = clip.y, w = clip.w, h = clip.h }, M.C.wall, 0)
  ops[#ops].layer = "root"
  local wide = (W > 760 and H > 480)
  local x0 = wide and 280 or 16
  local content_w = wide and (W - x0 - 40) or (W - 32)
  local y = wide and 32 or (clip.y + 16)
  local board = view.hang and view.hang.board
  local state = board and board.state or nil
  if not state then
    heading(ops, x0, y, M.TITLE, wide and 44 or 34)
    local r = { x = x0, y = y + 60, w = content_w, h = 160 }
    card(ops, r)
    text_op(ops, r.x + 20, r.y + 22, view.hang.error or M.LOAD_FAILED, "body", 14, M.C.soft, "nw")
    button(measure, ops, hits, { x = r.x + 20, y = r.y + 74, w = 160, h = 44 }, "Try again", "primary", "hang_retry", nil, true)
    return { ops = ops, hits = hits, images = images, clip = clip, content = r.y + r.h + 24 }
  end

  local heading_px = wide and 44 or 34
  heading(ops, x0, y, M.TITLE, heading_px)
  local sub, sub_lines = wrapped(measure, "body", M.SUBTITLE, wide and 16 or 14, wide and math.min(content_w - 360, 640) or content_w)
  text_op(ops, x0, y + heading_px * 1.8 + 4, sub, "body", wide and 16 or 14, M.C.soft, "nw")
  local header_h = heading_px * 1.8 + 12 + sub_lines * (wide and 22 or 20)

  -- Discard/Publish: right of the heading on desktop, below the subtitle on a phone. A phone
  -- puts them on one line when they fit and stacks them when they do not.
  local discard_label = "Discard changes"
  local publish_label = "Publish " .. state.label:gsub("^The ", "the ")
  local ph = wide and 44 or 42
  local dw = button_width(measure, discard_label, 15, ph)
  local pw = button_width(measure, publish_label, 15, ph)
  local actions_y = wide and y or (y + header_h + 8)
  if wide then
    local ax = x0 + content_w - pw - 10 - dw
    button(measure, ops, hits, { x = ax, y = actions_y, w = dw, h = ph }, discard_label, "quiet", "hang_discard", nil, state.unpublished)
    button(measure, ops, hits, { x = ax + dw + 10, y = actions_y, w = pw, h = ph }, publish_label, "primary", "hang_publish", nil, state.unpublished)
    header_h = math.max(header_h, ph)
  elseif dw + 10 + pw > content_w then
    button(measure, ops, hits, { x = x0, y = actions_y, w = dw, h = ph }, discard_label, "quiet", "hang_discard", nil, state.unpublished)
    button(measure, ops, hits, { x = x0, y = actions_y + ph + 8, w = pw, h = ph }, publish_label, "primary", "hang_publish", nil, state.unpublished)
    header_h = header_h + ph * 2 + 16
  else
    button(measure, ops, hits, { x = x0, y = actions_y, w = dw, h = ph }, discard_label, "quiet", "hang_discard", nil, state.unpublished)
    button(measure, ops, hits, { x = x0 + dw + 10, y = actions_y, w = pw, h = ph }, publish_label, "primary", "hang_publish", nil, state.unpublished)
    header_h = header_h + ph + 8
  end

  -- Room tabs: one pill each, wrapped. The current room is dark; a waiting draft gets a dot.
  local tabs_y = y + header_h + 8
  local tx = x0
  for _, room in ipairs(board.states) do
    local tw = math.max(70, measure("ui", room.label, 14) + 36)
    if tx > x0 and tx + tw > x0 + content_w then tx = x0; tabs_y = tabs_y + 46 end
    local current = room.id == state.id
    box_op(ops, { x = tx, y = tabs_y, w = tw, h = 44 }, current and M.C.hall_wall or M.C.border, 22)
    if not current then
      box_op(ops, { x = tx + 2, y = tabs_y + 2, w = tw - 4, h = 40 }, M.C.card, 20)
    end
    text_op(ops, tx + tw / 2, tabs_y + 22, room.label, "ui", 14, current and M.C.hall_ink or M.C.ink, "c")
    if room.unpublished then
      box_op(ops, { x = tx + tw - 16, y = tabs_y + 14, w = 9, h = 9 }, M.C.pill, 5)
    end
    hits[#hits + 1] = { id = "hang_room", data = room.id, r = { x = tx, y = tabs_y, w = tw, h = 38 } }
    tx = tx + tw + 8
  end
  y = tabs_y + 44 + 14

  local notice, notice_bad = view.hang.notice, view.hang.notice_bad
  if notice and notice ~= "" then
    local lines = 1
    for _ in notice:gmatch("\n") do lines = lines + 1 end
    box_op(ops, { x = x0, y = y, w = content_w, h = 12 + lines * 20 }, notice_bad and M.C.warn or M.C.live, 10)
    text_op(ops, x0 + 12, y + 6, wrapped(measure, "body", notice, 14, content_w - 24), "body", 14, notice_bad and M.C.warn_ink or M.C.live_ink, "nw")
    y = y + 12 + lines * 20 + 10
  end

  local gap = 20
  local side_w = wide and 340 or content_w
  local wall_w = wide and (content_w - side_w - gap) or content_w
  local pad = wide and 20 or 16
  local slot_gap = wide and 18 or 12
  local cols = wide and 3 or 2
  local slot_w = (wall_w - pad * 2 - slot_gap * (cols - 1)) / cols
  local frame_h = wide and 150 or 118
  local frame_w = wide and math.min(116, slot_w - 20) or math.min(96, slot_w - 20)
  local slot_h = 10 + frame_h + 52
  local wall = { x = x0, y = y, w = wall_w, h = 0 }

  -- The wall's content height depends on the room kind, so it is known before the shell draws.
  local wall_content_h
  if state.kind == "row" then
    local rows = math.max(1, math.ceil((#state.row + 1) / cols))
    wall_content_h = rows * slot_h + (rows - 1) * slot_gap
  else
    wall_content_h = 10 + frame_h + 62
  end
  wall.h = 58 + wall_content_h + 24 + 56
  local content_top = wall_shell(measure, ops, wall, state)

  if state.kind == "row" then
    for i, id in ipairs(state.row) do
      local col = (i - 1) % cols
      local row = math.floor((i - 1) / cols)
      local cx = wall.x + pad + col * (slot_w + slot_gap)
      local cy = content_top + row * (slot_h + slot_gap)
      slot(measure, ops, hits, images, cx, cy, slot_w, {
        index = i, frame_h = frame_h, frame_w = frame_w, plaque_w = slot_w,
        work = board.works[id], tag = M.tag(board, id), selected = view.hang.selected == id,
        faded = view.hang.dragging == id,
        hit = { id = "hang_select", data = id, drag = id, drop = "slot:" .. id },
      })
    end
    -- The web's end drop zone, after the last painting.
    local drop_index = #state.row + 1
    local col = (drop_index - 1) % cols
    local row = math.floor((drop_index - 1) / cols)
    local cx = wall.x + pad + col * (slot_w + slot_gap)
    local cy = content_top + row * (slot_h + slot_gap)
    local over = view.hang.over == "end"
    box_op(ops, { x = cx, y = cy + 10, w = frame_w, h = frame_h }, over and M.C.pill or { M.C.hall_ink[1], M.C.hall_ink[2], M.C.hall_ink[3], 0.18 }, 12)
    box_op(ops, { x = cx + 3, y = cy + 13, w = frame_w - 6, h = frame_h - 6 }, M.C.hall_wall, 10)
    text_op(ops, cx + frame_w / 2, cy + 10 + frame_h / 2, "Drop here\nto add at the end", "body", 13, M.C.hall_ink, "c")
    hits[#hits + 1] = { id = "hang_noop", drop = "end", r = { x = cx, y = cy, w = slot_w, h = slot_h } }
  else
    local spots = state.spots
    local count = math.max(1, #spots)
    local spot_w = (wall_w - pad * 2 - 40 * (count - 1)) / count
    for i, spot in ipairs(spots) do
      local cx = wall.x + pad + (i - 1) * (spot_w + 40)
      local work = spot.pieceId and board.works[spot.pieceId] or nil
      local selected = (spot.pieceId ~= nil and view.hang.selected == spot.pieceId) or view.hang.selected == ("spot:" .. spot.id)
      slot(measure, ops, hits, images, cx, content_top, spot_w, {
        frame_h = frame_h, frame_w = math.min(frame_w + 16, spot_w - 20), plaque_w = spot_w,
        work = work, selected = selected, faded = view.hang.dragging ~= nil and view.hang.dragging == spot.pieceId,
        empty_label = M.plaque(spot.label) .. ", empty",
        tag = work and M.tag(board, spot.pieceId) or nil,
        hit = { id = "hang_select", data = spot.pieceId or ("spot:" .. spot.id), drag = spot.pieceId, drop = "spot:" .. spot.id },
      })
    end
  end

  -- Sidebar: the Selected card and the storage tray. On a phone both go under the wall.
  local sx = wide and (x0 + wall_w + gap) or x0
  local sy = wide and wall.y or (wall.y + wall.h + gap)
  local selected = M.selection(board, view.hang.selected)
  local stacked_tools = selected.from_tray and state.kind == "spots" and #state.spots > 1
  local sel_h = stacked_tools and 286 or 238
  card(ops, { x = sx, y = sy, w = side_w, h = sel_h })
  heading(ops, sx + 20, sy + 16, "Selected", 26)
  if selected.in_row then
    text_op(ops, sx + side_w - 20, sy + 22, ("spot %d of %d"):format(selected.in_row, #state.row), "ui", 13, M.C.soft, "ne")
  end
  local chosen = selected.work
  if chosen then
    box_op(ops, { x = sx + 20, y = sy + 64, w = 74, h = 98 }, M.C.tray, 10)
    if chosen.imageUrl then images[#images + 1] = { id = chosen.id, r = { x = sx + 22, y = sy + 66, w = 70, h = 94 } } end
    local tx = sx + 20 + 74 + 14
    text_op(ops, tx, sy + 66, wrapped(measure, "body", chosen.title, 15, side_w - 128), "body", 15, M.C.ink, "nw")
    local source = selected.from_tray and (chosen.elsewhere and ("Hangs in " .. chosen.elsewhere) or "In storage") or "On this wall"
    text_op(ops, tx, sy + 110, source, "body", 13, M.C.soft, "nw")
    text_op(ops, tx, sy + 132, "Edit details", "ui", 13, M.C.script, "nw")
    hits[#hits + 1] = { id = "section", data = "paintings", r = { x = tx, y = sy + 126, w = side_w - 128, h = 28 } }
    -- The tools: reorder on the wall, hang from the tray, take down from anywhere here.
    local ty = sy + 64 + 98 + 12
    local bx = sx + 20
    if selected.in_row then
      button(measure, ops, hits, { x = bx, y = ty, w = 44, h = 44 }, "Left", "quiet", "hang_nudge", { piece = chosen.id, by = "up" }, selected.in_row > 1)
      button(measure, ops, hits, { x = bx + 52, y = ty, w = 44, h = 44 }, "Right", "quiet", "hang_nudge", { piece = chosen.id, by = "down" }, selected.in_row < #state.row)
      bx = bx + 104
    end
    if selected.from_tray and state.kind == "row" then
      local w = button_width(measure, "Hang at the end", 14, 40)
      button(measure, ops, hits, { x = bx, y = ty + 2, w = w, h = 40 }, "Hang at the end", "primary", "hang_place", { piece = chosen.id, target = state.id .. "|end" }, true)
    elseif selected.from_tray and state.kind == "spots" then
      local rows_y = ty
      for _, spot in ipairs(state.spots) do
        local label = spot.id:match("left$") and "Hang in the left frame" or "Hang in the right frame"
        local w = button_width(measure, label, 13, 38)
        if bx + w > sx + side_w - 20 then bx, rows_y = sx + 20, rows_y + 42 end
        button(measure, ops, hits, { x = bx, y = rows_y + 3, w = w, h = 38 }, label, "primary", "hang_place", { piece = chosen.id, target = state.id .. "|" .. spot.id }, true)
        bx = bx + w + 8
      end
    end
    if selected.in_row or selected.spot then
      local w = button_width(measure, "Take down", 14, 40)
      button(measure, ops, hits, { x = sx + side_w - 20 - w, y = ty + 2, w = w, h = 40 }, "Take down", "danger", "hang_place", { piece = chosen.id, target = "none" }, true)
    end
  elseif selected.empty_spot then
    text_op(ops, sx + 20, sy + 70, wrapped(measure, "body", "An empty frame. Pick a painting from storage below, or drag one onto it.", 14, side_w - 40), "body", 14, M.C.soft, "nw")
  else
    text_op(ops, sx + 20, sy + 70, wrapped(measure, "body", "Click a painting on the wall or in storage.", 14, side_w - 40), "body", 14, M.C.soft, "nw")
  end

  -- Storage tray: three across on desktop, two on a phone.
  local tray_y = sy + sel_h + gap
  local tray_cols = wide and 3 or 2
  local tile_gap = 12
  local tile_w = (side_w - 44 - tile_gap * (tray_cols - 1)) / tray_cols
  local tile_h = tile_w * 4 / 3 + 34
  local items = #board.tray + 1 -- the last tile is "Upload new"
  local tray_rows = math.max(1, math.ceil(items / tray_cols))
  local tray_h = 96 + tray_rows * (tile_h + tile_gap) + 8
  card(ops, { x = sx, y = tray_y, w = side_w, h = tray_h })
  heading(ops, sx + 20, tray_y + 12, "In storage", 26)
  text_op(ops, sx + 20, tray_y + 64, wrapped(measure, "body", M.storage_hint(board), 13, side_w - 40), "body", 13, M.C.soft, "nw")
  local tray_top = tray_y + 96
  for i, work in ipairs(board.tray) do
    local col = (i - 1) % tray_cols
    local row = math.floor((i - 1) / tray_cols)
    tray_tile(measure, ops, hits, images, {
      x = sx + 22 + col * (tile_w + tile_gap),
      y = tray_top + row * (tile_h + tile_gap),
      w = tile_w,
    }, work, view.hang.selected == work.id)
  end
  local upload_index = #board.tray + 1
  local ucol = (upload_index - 1) % tray_cols
  local urow = math.floor((upload_index - 1) / tray_cols)
  local ur = { x = sx + 22 + ucol * (tile_w + tile_gap), y = tray_top + urow * (tile_h + tile_gap), w = tile_w }
  box_op(ops, { x = ur.x, y = ur.y, w = ur.w, h = ur.w * 4 / 3 }, M.C.art, 10)
  text_op(ops, ur.x + ur.w / 2, ur.y + ur.w * 2 / 3, "+", "title", 28, M.C.gold, "c")
  text_op(ops, ur.x, ur.y + ur.w * 4 / 3 + 6, "Upload new", "body", 12, M.C.ink, "nw")
  hits[#hits + 1] = { id = "hang_upload", r = { x = ur.x, y = ur.y, w = ur.w, h = ur.w * 4 / 3 + 28 } }

  local side_bottom = tray_y + tray_h
  local bottom = math.max(wide and (wall.y + wall.h) or side_bottom, side_bottom) + 24
  return { ops = ops, hits = hits, images = images, clip = clip, content = bottom }
end

return M

-- SA-12: guest-board moderation in the game Studio (the web's /studio/guestboard): every note
-- newest first, 50 per page with the cursor, hide, and the two empty states. Pure layout/model, no
-- Defold calls and no HTTP, so test/studio_guestboard_test.lua runs it under LuaJIT.
--
-- The shell (lua/studio.lua) calls M.layout for section "guestboard"; main/studio/guestboard.lua
-- owns the requests and main/studio/studio.gui_script routes them through lua/net.lua.
local M = {}

M.PAGE_SIZE = 50
M.TITLE = "Guest board"
M.LEAD = "Notes visitors have pinned to the board, newest first."
M.EMPTY = "No notes on the board."
M.EMPTY_OLDER = "No older notes."
M.LOADING = "Loading notes…"
M.LOAD_FAILED = "Could not load the notes. Check your connection and try again."
M.HIDE_FAILED = "Could not delete that note. Try again."
M.HIDDEN = "Note deleted."
M.OLDER = "Older notes"
M.NEWEST = "Newest notes"
M.RETRY = "Try again"

local MONTHS = { "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec" }

-- A fresh section state. notes=nil means "not asked yet"; [] means "asked, and the board is empty".
function M.new()
  return {
    notes = nil,
    cursor = nil,
    nextCursor = nil,
    loading = true,
    busy = nil,
    error = nil,
    notice = nil,
    notice_bad = false,
  }
end

-- The API path for a page, newest first when cursor is nil/empty.
function M.path(cursor)
  if type(cursor) == "string" and cursor ~= "" then return "api/studio/guestboard?cursor=" .. cursor end
  return "api/studio/guestboard"
end

-- The web page's Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }):
-- "Nov 1, 2026, 10:00 AM". The API timestamps are UTC; format their fields directly so the label is
-- deterministic in tests and in every build's locale.
function M.date_label(iso)
  if type(iso) ~= "string" then return "" end
  local y, mo, d, h, mi = iso:match("^(%d%d%d%d)-(%d%d)-(%d%d)T(%d%d):(%d%d)")
  if not y then return "" end
  y, mo, d, h, mi = tonumber(y), tonumber(mo), tonumber(d), tonumber(h), tonumber(mi)
  if not (MONTHS[mo] and d and h and mi) then return "" end
  local hour = h % 12
  if hour == 0 then hour = 12 end
  return ("%s %d, %d, %d:%02d %s"):format(MONTHS[mo], d, y, hour, mi, h < 12 and "AM" or "PM")
end

-- Apply a GET answer. Returns true when it was a page; a bad/error answer leaves the state with
-- M.LOAD_FAILED and no notes.
function M.received(state, status, body)
  state.loading = false
  state.busy = nil
  if status == 200 and type(body) == "table" and type(body.notes) == "table" then
    state.notes = body.notes
    state.nextCursor = type(body.nextCursor) == "string" and body.nextCursor ~= "" and body.nextCursor or nil
    state.error = nil
    return true
  end
  state.error = M.LOAD_FAILED
  return false
end

-- Apply a hide answer: remove the note on success (the web revalidates the same list) or keep it
-- and tell the owner the hide failed.
function M.hidden(state, id, ok)
  state.busy = nil
  if ok then
    local kept = {}
    for _, note in ipairs(state.notes or {}) do
      if note.id ~= id then kept[#kept + 1] = note end
    end
    state.notes = kept
    state.notice, state.notice_bad = M.HIDDEN, false
  else
    state.notice, state.notice_bad = M.HIDE_FAILED, true
  end
end

-- The action a hit asks for: "hide" (data is the note id), "older", "newest" or "retry".
function M.action(h)
  if not h or h.enabled == false then return nil, nil end
  if h.id == "hide" then return "hide", h.data end
  if h.id == "older" then return "older", nil end
  if h.id == "newest" then return "newest", nil end
  if h.id == "retry" then return "retry", nil end
  return nil, nil
end

local function text_op(ops, x, y, s, font, px, color, pivot)
  if s == nil or s == "" then return end
  ops[#ops + 1] = { k = "text", x = x, y = y, s = s, font = font, px = px, color = color, pivot = pivot or "nw" }
end

local function box_op(ops, r, color, radius, layer)
  ops[#ops + 1] = { k = "box", r = r, color = color, radius = radius or 0, layer = layer }
end

local function hit(hits, h) hits[#hits + 1] = h end

-- The shell's pill button, so the section looks like the rest of the Studio.
local function button(measure, ops, hits, x, y, w, h, label, kind, action, data, enabled, layer, C)
  local bg, fg = C.pill, C.ink
  if kind == "primary" then bg, fg = C.script, C.white end
  if kind == "dark" then bg, fg = C.hall_ink, C.hall_wall end
  if kind == "quiet" then bg, fg = C.card, C.ink end
  local colour = { bg[1], bg[2], bg[3], enabled == false and 0.45 or 1 }
  box_op(ops, { x = x, y = y, w = w, h = h }, colour, h / 2, layer)
  text_op(ops, x + w / 2, y + h / 2 + 1, label, "ui", math.max(14, h * 0.36),
    { fg[1], fg[2], fg[3], enabled == false and 0.6 or 1 }, "c")
  hit(hits, { id = action, data = data, enabled = enabled ~= false, r = { x = x, y = y, w = w, h = h }, layer = layer })
end

local function button_width(measure, label, h)
  local w, _ = measure("ui", label, math.max(14, h * 0.36))
  return w + h * 1.1
end

local function card(ops, r, layer, C)
  box_op(ops, { x = r.x - 2, y = r.y - 2, w = r.w + 4, h = r.h + 4 }, C.border, 26, layer)
  box_op(ops, r, C.card, 24, layer)
end

-- One note: the web's card with the name and date on the first line, the message wrapped under it,
-- and a quiet Delete on the right. Returns the card height.
local function note_card(S, ops, hits, x, y, w, note, measure, busy, C, layer)
  local name = type(note.name) == "string" and note.name ~= "" and note.name or "Visitor"
  local message = type(note.message) == "string" and note.message or ""
  local lines = S.wrap(measure, "body", message, 14, w - 40)
  local h = math.max(84, 58 + #lines * 20)
  card(ops, { x = x, y = y, w = w, h = h }, layer, C)

  text_op(ops, x + 18, y + 15, name, "ui", 14, C.ink, "nw")
  local name_w = measure("ui", name, 14)
  text_op(ops, x + 18 + name_w + 8, y + 16, M.date_label(note.createdAt), "ui", 12, C.soft, "nw")
  for i, line in ipairs(lines) do
    text_op(ops, x + 18, y + 44 + (i - 1) * 20, line, "body", 14, C.ink, "nw")
  end
  local label = busy == note.id and "Deleting…" or "Delete"
  button(measure, ops, hits, x + w - 100, y + 14, 82, 40, label, "quiet", "hide", note.id, busy == nil, layer, C)
  return h
end

-- The section's layout. Studio is lua/studio.lua (for C and wrap); clip is the content canvas.
function M.layout(view, W, H, measure, clip, Studio)
  local C = Studio.C
  local state = view.guestboard or M.new()
  local ops, hits = {}, {}
  box_op(ops, { x = clip.x, y = clip.y, w = clip.w, h = clip.h }, C.wall, 0, "root")

  local wide = (W > 760 and H > 480)
  local x0 = wide and 280 or 16
  local content_w = wide and (W - x0 - 40) or (W - 32)
  local y = wide and 32 or (clip.y + 16)
  local heading_px = wide and 44 or 34

  text_op(ops, x0, y, M.TITLE, "title", heading_px, C.script, "nw")
  local lead_font = wide and 16 or 14
  local lead = table.concat(Studio.wrap(measure, "body", M.LEAD, lead_font, math.min(content_w, 640)), "\n")
  text_op(ops, x0, y + heading_px * 1.8 + 4, lead, "body", lead_font, C.soft, "nw")
  y = y + heading_px * 1.8 + 4 + (select(2, lead:gsub("\n", "\n")) + 1) * (wide and 22 or 20) + 16

  if state.notice and state.notice ~= "" then
    local notice = table.concat(Studio.wrap(measure, "body", state.notice, 14, content_w), "\n")
    text_op(ops, x0, y, notice, "body", 14, state.notice_bad and C.bad or C.live_ink, "nw")
    y = y + (select(2, notice:gsub("\n", "\n")) + 1) * 20 + 12
  end

  local notes = state.notes or {}
  if state.loading then
    text_op(ops, x0, y, M.LOADING, "body", 14, C.soft, "nw")
    y = y + 30
  elseif state.error then
    text_op(ops, x0, y, table.concat(Studio.wrap(measure, "body", state.error, 14, content_w), "\n"), "body", 14, C.bad, "nw")
    y = y + 34
    button(measure, ops, hits, x0, y, button_width(measure, M.RETRY, 40), 40, M.RETRY, "quiet", "retry", nil, true, "scroll", C)
    y = y + 52
  elseif #notes == 0 then
    text_op(ops, x0, y, state.cursor and M.EMPTY_OLDER or M.EMPTY, "body", 14, C.soft, "nw")
    y = y + 34
  else
    for _, note in ipairs(notes) do
      local h = note_card(Studio, ops, hits, x0, y, content_w, note, measure, state.busy, C, "scroll")
      y = y + h + 10
    end
  end

  -- The web's paging links: Newest notes (when on an older page) and Older notes (when there is more).
  if state.cursor or state.nextCursor then
    y = y + 4
    local x = x0
    local bw = button_width(measure, M.NEWEST, 44)
    if state.cursor then
      button(measure, ops, hits, x, y, bw, 44, M.NEWEST, "quiet", "newest", nil, true, "scroll", C)
      x = x + bw + 10
    end
    if state.nextCursor then
      button(measure, ops, hits, x, y, button_width(measure, M.OLDER, 44), 44, M.OLDER, "normal", "older", nil, true, "scroll", C)
    end
    y = y + 50
  end

  return { ops = ops, hits = hits, clip = clip, content = y + 8 }
end

return M

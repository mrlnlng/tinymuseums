-- The guest board (features/guestboard): its three screens' layout (styles/museum.css .guestboard-*,
-- .sticky-note*), where notes are pinned (lib/placement.ts), and the notes list (hooks/useGuestNotes.ts).
-- Sizes are CSS px, y down, as the web lays them out; checked against the web's measured boxes at
-- 390x844 (test/guestboard_test.lua). No Defold calls.
local M = {}

M.COLORS = { "pink", "green" }                  -- core guestboard-rules.ts GUEST_NOTE_COLORS
M.MAX_NAME, M.MAX_MESSAGE = 40, 280
M.PAGE_SIZE, M.REFRESH, M.LOAD_AHEAD = 50, 30, 3
M.PAPER = { pink = 0xf4bad9, green = 0xcbe9a2 }  -- --note-paper
M.EDGE = { pink = 0xe2afcc, green = 0xc1df9c }   -- --note-edge
M.HEADING = "Leave your mark on the wall"
M.INTRO = "Take a look at the guest board, connect with fellow visitors, and leave a piece of yourself behind before you go!"
M.REMINDER = "A gentle reminder: Tiny Museum is a shared space for everyone. Please keep all notes, suggestions, and interactions kind, supportive, and respectful."
M.POST_FAILED = "Your note could not be pinned up. Check your connection and try again."
M.REJECTED = "Your note could not be pinned up. Try again?"

-- lib/placement.ts NOTE_PLACES: percentages of the whole board.
M.PLACES = {
  { 12.3, 54.5, 11.4 }, { 28.2, 60.7, 13.2 }, { 45.0, 52.0, 11.8 }, { 61.0, 57.0, 12.8 }, { 77.5, 51.5, 11.6 },
  { 19.5, 35.0, 12.4 }, { 36.5, 36.5, 11.2 }, { 53.5, 35.5, 11.4 }, { 70.0, 34.5, 12.6 },
  { 11.0, 71.0, 12.0, true }, { 44.0, 70.5, 13.0 }, { 61.5, 73.5, 11.2, true }, { 78.5, 70.0, 11.8, true },
} -- the 4th field: behindSitArea

local NOTE_ASPECT, BOARD_ASPECT = 695 / 718, 1550 / 2010

-- Characters, not bytes (UTF-8 continuation bytes are 0x80-0xBF).
function M.length(s) return #(s:gsub("[\128-\191]", "")) end

-- The first n characters of s.
function M.cut(s, n)
  local count = 0
  for i = 1, #s do
    local b = s:byte(i)
    if b < 128 or b >= 192 then
      count = count + 1
      if count > n then return s:sub(1, i - 1) end
    end
  end
  return s
end

function M.trim(s) return (s:gsub("^%s+", ""):gsub("%s+$", "")) end

-- StickyNote.tsx messageLength: short, medium or long, each line break counting 12.
function M.message_length(text)
  local _, breaks = text:gsub("\n", "")
  local n = M.length(text) + breaks * 12
  return n > 210 and "long" or n > 130 and "medium" or "short"
end
M.MESSAGE_FONT = { short = 0.08, medium = 0.064, long = 0.053 } -- of the note's width

-- .sticky-note: inside a note box { x, y, w, h } (border included), its message and name boxes and their
-- font sizes. stage_w: the border is max(1px, 0.28cqw) of the stage, snapped to device pixels as browsers
-- draw borders (dpr defaults to 3).
function M.note(r, stage_w, length, dpr)
  dpr = dpr or 3
  local b = math.max(1, math.floor(0.0028 * stage_w * dpr) / dpr)
  local cw = r.w - 2 * b
  local ix, iy, ih = r.x + b, r.y + b, r.h - 2 * b
  local n = { border = b, paper = { x = ix, y = iy, w = cw, h = ih } }
  n.message = { x = ix + 0.061 * cw, y = iy + 0.071 * cw, w = cw * (1 - 0.122), h = ih - 0.071 * cw - 0.17 * cw }
  n.message_font = M.MESSAGE_FONT[length or "short"] * cw
  n.name_font = 0.0586 * cw
  local name_h = 1.2 * n.name_font
  n.name = { x = ix + 0.06 * cw, y = iy + ih - 0.069 * cw - name_h, w = cw * 0.88, h = name_h }
  n.curl = { x = r.x + b - 0.0028 * cw, y = r.y + r.h, w = cw + 2 * 0.0028 * cw, h = 0.032 * cw }
  return n
end

-- W, H: the screen. Returns every screen's rects.
-- o.tap: the controls' real CSS size in layout units (a sideways phone's board is drawn at 65%, so
-- 44 CSS px is about 68 layout px). Without it the 390x844 design's sizes are kept.
function M.layout(W, H, o)
  o = o or {}
  local sw = math.min(W, 0.5625 * H)
  local sh = sw * 1920 / 1080
  local sx, sy = (W - sw) / 2, (H - sh) / 2
  local function at(l, t, w, h) return { x = sx + l * sw, y = sy + t * sh, w = w, h = h } end
  local L = { stage = { x = sx, y = sy, w = sw, h = sh } }
  L.heading = at(0, 0.1415, sw * (1 - 0.0231), 0.0672 * sw)
  L.heading_font = 0.0672 * sw
  L.board_whole = at(0.0226, 0.1808, 0.9544 * sw, 0.9544 * sw * BOARD_ASPECT)
  L.board_close = at(-0.4455, 0.09, 1.889 * sw, 1.889 * sw * BOARD_ASPECT)
  L.intro = at(0.0884, 0.6102, sw * (1 - 0.0884 - 0.1116), 0)
  L.intro_font, L.intro_line = 0.052 * sw, 0.052 * sw * 1.395
  L.reminder = at(0.1084, 0.3529, sw * (1 - 0.1084 - 0.1316), 0)
  L.reminder_font, L.reminder_line = 0.0295 * sw, 0.0295 * sw * 1.38
  local bw, bh = 0.3981 * sw, 0.1389 * sw
  L.add = at(0.2889, 0.8073, bw, bh)
  L.foot = at(0.3296, 0.8646, bw, bh)
  L.button_font = 0.0695 * sw
  L.error_y, L.error_font, L.error_max = sy + 0.824 * sh, 0.031 * sw, 0.84 * sw
  local nw = 0.6648 * sw
  L.held_compose = at(0.1676, 0.4448, nw, nw * NOTE_ASPECT)
  L.held_read = at(0.1676, 0.3875, nw, nw * NOTE_ASPECT)
  L.slide = sw -- one carousel slide is the stage's width
  local aw = 0.1056 * sw
  L.prev = at(0.0194, 0.5307, aw, aw * 65 / 114)
  L.next = at(0.8472, 0.5307, aw, aw * 65 / 114)
  if o.tap then
    local function grown(r, w, h)
      return { x = r.x + (r.w - w) / 2, y = r.y + (r.h - h) / 2, w = w, h = h }
    end
    L.add = grown(L.add, math.max(L.add.w, 2.6 * o.tap), o.tap)
    L.foot = grown(L.foot, math.max(L.foot.w, 2.6 * o.tap), o.tap)
    L.prev = grown(L.prev, o.tap, o.tap)
    L.next = grown(L.next, o.tap, o.tap)
    L.prev.x = math.max(sx + 6, L.prev.x)
    L.next.x = math.min(sx + sw - 6 - L.next.w, L.next.x)
  end
  -- The board's close: on a phone the board fills the screen, so "tap outside" has nowhere to land.
  local ct = math.max(44, o.tap or 0)
  L.close = { x = sx + sw - 12 - ct, y = sy + 0.05 * sh, w = ct, h = ct }
  L.pins = M.pins(L.board_whole)
  return L
end

-- PinnedNotes.tsx: the first 13 notes in their places on a board box; avoid_sit (the hall's board) leaves
-- the places behind the sit area empty (false).
function M.pins(board, avoid_sit)
  local out = {}
  for i, p in ipairs(M.PLACES) do
    local w = p[3] / 100 * board.w
    out[i] = not (avoid_sit and p[4]) and { x = board.x + p[1] / 100 * board.w, y = board.y + p[2] / 100 * board.h, w = w, h = w * NOTE_ASPECT }
  end
  return out
end

-- useKeyboardLift.ts: how far the compose stage rises so the note and its button sit mid-way in what the
-- phone's keyboard leaves visible (iOS shrinks only the visual viewport). note_top, foot_bottom: unlifted.
M.KEYBOARD_MIN_PX = 120
function M.keyboard_lift(inner_h, view_h, view_top, note_top, foot_bottom)
  if inner_h - view_h < M.KEYBOARD_MIN_PX then return 0 end
  local centred = math.floor((note_top + foot_bottom) / 2 - (view_top + view_h / 2) + 0.5)
  -- A short sideways phone cannot show the note and its button together: keep the note's top in view.
  return math.max(0, math.min(centred, math.floor(note_top - view_top - 8)))
end

-- hall/scene/guestboard.ts mark, overlay.ts GuestBoardNotes, museum.css .hall-guestboard-notes: the notes'
-- box over the hall's board, centred on it, as wide as it (aspect 2010 / 1550), in CSS px from the camera
-- { x, y, w, h } (world units) on a W x H screen.
M.HALL_BOARD = { y = 1.93, width = 3.0 }
function M.hall_box(board_x, camera, W, H)
  local ppu = H / camera.h
  local w = M.HALL_BOARD.width * ppu
  local h = w * BOARD_ASPECT
  local cx, cy = W / 2 + (board_x - camera.x) * ppu, H / 2 - (M.HALL_BOARD.y - camera.y) * ppu
  return { x = cx - w / 2, y = cy - h / 2, w = w, h = h }
end

-- useGuestNotes: the GET path for the page after cursor (nil for the first).
local function encode(s) return (s:gsub("[^A-Za-z0-9_.~-]", function(c) return ("%%%02X"):format(c:byte()) end)) end
function M.page_path(cursor)
  return "api/guestboard?limit=" .. M.PAGE_SIZE .. (cursor and ("&cursor=" .. encode(cursor)) or "")
end

local function valid(n)
  return type(n) == "table" and type(n.id) == "string" and type(n.name) == "string" and type(n.message) == "string"
    and M.PAPER[n.color] ~= nil
end

-- The valid notes of a GET page.
function M.page_notes(page)
  local out = {}
  for _, n in ipairs(type(page) == "table" and type(page.notes) == "table" and page.notes or {}) do
    if valid(n) then out[#out + 1] = n end
  end
  return out
end

-- useSWRInfinite's pages, flattened, each note once.
function M.flatten(pages)
  local out, seen = {}, {}
  for _, page in ipairs(pages) do
    for _, n in ipairs(page) do if not seen[n.id] then seen[n.id] = true out[#out + 1] = n end end
  end
  return out
end

function M.can_publish(draft) return M.trim(draft.message) ~= "" and M.trim(draft.name) ~= "" end

-- POST /api/guestboard's body (the web sends the draft untrimmed; the server trims).
function M.post_body(draft, tz) return { name = draft.name, message = draft.message, color = draft.color, tzOffset = tz } end

-- useGuestNotes post(): pages with a note pinned at the very front, and with one taken out again.
function M.pinned(pages, note)
  if #pages == 0 then return { { notes = { note }, next = false } } end
  local out = {}
  for i, p in ipairs(pages) do out[i] = p end
  local first = { note }
  for _, n in ipairs(pages[1].notes) do first[#first + 1] = n end
  out[1] = { notes = first, next = pages[1].next }
  return out
end

function M.without(pages, id)
  local out = {}
  for i, p in ipairs(pages) do
    local notes = {}
    for _, n in ipairs(p.notes) do if n.id ~= id then notes[#notes + 1] = n end end
    out[i] = { notes = notes, next = p.next }
  end
  return out
end

-- A GET page as kept: { notes, next = the next cursor or false }.
function M.page(body)
  local cursor = type(body) == "table" and body.nextCursor
  return { notes = M.page_notes(body), next = type(cursor) == "string" and cursor ~= "" and cursor or false }
end

function M.notes_of(pages)
  local list = {}
  for i, p in ipairs(pages) do list[i] = p.notes end
  return M.flatten(list)
end

function M.has_more(pages) return #pages > 0 and pages[#pages].next ~= false end

-- What a failed POST shows: the server's own reason when it gave one (PostRejected), else the network line.
function M.post_error(status, body)
  if status == 0 then return M.POST_FAILED end
  return type(body) == "table" and type(body.error) == "string" and body.error or M.REJECTED
end

-- The read screen's carousel: which note is selected after a drag of dx px on slides `slide` px wide.
function M.snap(index, dx, slide, count)
  local moved = -dx / slide
  local step = moved > 0.15 and math.ceil(moved - 0.15) or moved < -0.15 and math.floor(moved + 0.15) or 0
  return math.max(1, math.min(count, index + step))
end

-- The name line ends in an ellipsis when it overflows (text-overflow: ellipsis). width(s) measures.
function M.ellipsis(s, max_w, width)
  if width(s) <= max_w then return s end
  local n = M.length(s)
  while n > 0 do
    local t = M.cut(s, n) .. "…"
    if width(t) <= max_w then return t end
    n = n - 1
  end
  return "…"
end

return M

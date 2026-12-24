-- The game Studio's reports: /studio/visits and /studio/analytics, as a pure layout (CSS px, y down)
-- and the formatting rules the web pages use. No Defold calls and no HTTP, so
-- test/studio_visits_test.lua runs it under LuaJIT. main/studio/studio.gui_script fetches
-- api/studio/visits?days= and api/studio/analytics and paints the ops with main/pond/ops.lua.
local M = {}

-- The two sections this file owns; the rest of the shell still shows its coming-soon panel.
M.SECTIONS = {
  visits = { id = "visits", nav = "Visits", heading = "Visits" },
  analytics = { id = "analytics", nav = "Visitors", heading = "Who came by" },
}

-- The web page's range links, in document order (apps/web/src/app/studio/visits/page.tsx).
M.RANGES = {
  { days = 1, label = "24 hours" },
  { days = 7, label = "7 days" },
  { days = 30, label = "30 days" },
}
M.DEFAULT_DAYS = 7

M.LEAD = "Unique visitors are counted without cookies, from a hash whose salt is discarded every 90 days. "
  .. "The total counts a returning visitor once; the daily table counts them once per day. "
  .. "A visitor whose network or browser changes is counted again. Time is how long the page was on screen."

M.LANDMARKS = {
  entrance = "Came in",
  cafe = "Reached the café",
  guest_board = "Reached the guest board",
  gift_shop = "Reached the gift shop",
}

M.PAGES = {
  ["/"] = "Landing",
  ["/museum"] = "Museum",
  ["/a/[slug]"] = "Artist wall",
  other = "Other",
}

-- packages/core/src/visit-features.ts VISIT_FEATURES, so the table names match the web's.
M.FEATURES = {
  start_visit = "Start visit ticket",
  painting = "Painting opened",
  walkthrough_step = "Walkthrough next / previous",
  shop_link = "Print shop link",
  help = "Help centre cat",
  coin = "Hidden coin found",
  statue = "Singing statue",
  helm = "Gladiator helm",
  matcha = "Matcha cup",
  cafe_cat = "Café cat",
  cafe_poster = "Buy us a matcha poster",
  beanbag = "Beanbag sit",
  guest_board = "Guest board opened",
  guest_note_read = "Guest note read",
  guest_note_posted = "Guest note posted",
  sketch_open = "Mini game opened",
  sketch_start = "Mini game started",
  sketch_surprise = "Mini game surprise dice",
  sketch_finish = "Mini game finished",
  sketch_share = "Mini game shared",
  gift_shop = "Gift shop link",
  music_toggle = "Music toggled",
  volume = "Volume changed",
  leave = "Left through the door",
  bug_report = "Report a problem opened",
  stairs = "Stairs to the Costume Atelier",
  atelier = "Reached the Costume Atelier",
  costume_on = "Costume tried on",
  costume_off = "Costume returned",
  character = "Changed character",
  coins_earned = "Stamps earned",
  daily_cap_reached = "Stamps daily cap reached",
  coins_invite_shown = "Stamps member invite shown",
  item_kept = "Wardrobe item kept",
  map = "Museum map opened",
  map_trip = "Travelled by the map",
  backpack = "Backpack opened",
  album = "Photo album opened",
  photo = "Photo taken",
  npc_talk = "Talked to a museum character",
  letter = "Letter opened",
  chat_message = "Chat message sent",
  rps_invite = "Rock paper scissors invite",
  own_room = "Went to their own room",
  other_room = "Visited someone’s room",
  market = "Furniture market opened",
  market_buy = "Bought for the room",
  pond = "Went to the Lily Pond",
  cast = "Fishing cast",
  odyssey_start = "Odyssey Dash run started",
  odyssey_finish = "Odyssey Dash run finished",
  art_store = "Ochre’s Art Store opened",
  easel = "My Studio opened",
  wall_painting = "Looked at a painting on their wall",
  auction_desk = "Auction desk opened",
  atelier_bag = "Atelier bag opened",
}

function M.is_section(id)
  return id == "visits" or id == "analytics"
end

function M.section(id)
  return M.SECTIONS[id]
end

-- ?days= as both the page and the route read it: one of 1/7/30, otherwise the 7-day default.
function M.range(days)
  local n = tonumber(days)
  for _, range in ipairs(M.RANGES) do
    if range.days == n then return range.days end
  end
  return M.DEFAULT_DAYS
end

-- The REST path this section reads, with the range the route understands.
function M.path(section, days)
  if section == "visits" then return "api/studio/visits?days=" .. M.range(days) end
  if section == "analytics" then return "api/studio/analytics" end
  return nil
end

-- Formatting ------------------------------------------------------------------------------------------

local function round(x) return math.floor(x + 0.5) end
M.round = round

-- The web's duration(): "—" when null, "45s", "1m 05s".
function M.duration(ms)
  if type(ms) ~= "number" then return "—" end
  local seconds = round(ms / 1000)
  if seconds < 60 then return seconds .. "s" end
  return math.floor(seconds / 60) .. "m " .. string.format("%02d", seconds % 60) .. "s"
end

-- The web's amount(): "—" when null, one decimal with a trailing .0 dropped.
function M.amount(value, digits)
  if type(value) ~= "number" then return "—" end
  local s = string.format("%." .. tostring(digits or 1) .. "f", value)
  return (s:gsub("%.0$", ""))
end

-- The web's share(): a whole percent, or "—" when there is nothing to divide by.
function M.share(part, whole)
  if type(part) ~= "number" or type(whole) ~= "number" or whole == 0 then return "—" end
  return round((part / whole) * 100) .. "%"
end

local function count(value)
  return tostring(math.floor(tonumber(value) or 0))
end

local function list(value)
  return type(value) == "table" and value or {}
end

-- The report's numbers, stat cards and tables, already formatted as the web prints them.
-- section: "visits" | "analytics"; data: the route's JSON (may be nil while loading).
function M.rows(section, data)
  data = type(data) == "table" and data or {}
  if section == "analytics" then
    local scans = {}
    for _, row in ipairs(list(data.scansByPlacement)) do
      scans[#scans + 1] = { label = tostring(row.placement or "unknown"), cells = { count(row.scans) } }
    end
    local pieces = {}
    for _, row in ipairs(list(data.topPieces)) do
      pieces[#pieces + 1] = { label = tostring(row.title or "Untitled"), cells = { count(row.views) } }
    end
    return {
      stats = {
        { "Wall views", count(data.displayViews) },
        { "Works looked at", count(data.pieceViews) },
        { "Enquiries", count(data.inquiries) },
        { "Followers", count(data.followers) },
      },
      tables = {
        { title = "Scans by placement", headers = { "Placement", "Scans" }, rows = scans,
          empty = "No scans yet. Codes live under Codes." },
        { title = "Most looked at", headers = { "Work", "Views" }, rows = pieces, empty = "Nothing yet." },
      },
    }
  end

  local visits = tonumber(data.visits) or 0
  local stats = {
    { "Unique visitors", count(data.visitors) },
    { "Visits", count(data.visits) },
    { "Time on page (median)", M.duration(data.medianDurationMs) },
    { "Time on page (average)", M.duration(data.averageDurationMs) },
    { "Interactions (median)", M.amount(data.medianInteractions) },
    { "Interactions (average)", M.amount(data.averageInteractions) },
  }
  if visits == 0 then
    return { stats = stats, empty = "No visits in this period yet.", tables = {} }
  end

  local reach = {}
  for _, row in ipairs(list(data.reach)) do
    reach[#reach + 1] = {
      label = M.LANDMARKS[row.landmark] or tostring(row.landmark or "Unknown"),
      cells = { count(row.visits), M.share(row.visits, visits) },
    }
  end
  local paintings = {}
  for _, row in ipairs(list(data.paintings)) do
    local n = tonumber(row.paintings) or 0
    paintings[#paintings + 1] = { label = n == 0 and "None" or count(n), cells = { count(row.visits), M.share(row.visits, visits) } }
  end
  local features = {}
  for _, row in ipairs(list(data.features)) do
    features[#features + 1] = {
      label = M.FEATURES[row.feature] or tostring(row.feature or "Unknown"),
      cells = { count(row.uses), count(row.visits) .. " (" .. M.share(row.visits, visits) .. ")" },
    }
  end
  local by_day = {}
  for _, row in ipairs(list(data.byDay)) do
    by_day[#by_day + 1] = { label = tostring(row.day or "—"), cells = { count(row.visitors), count(row.visits) } }
  end
  local by_landing = {}
  for _, row in ipairs(list(data.byLanding)) do
    by_landing[#by_landing + 1] = { label = M.PAGES[row.page] or tostring(row.page or "Other"), cells = { count(row.visits) } }
  end

  return {
    stats = stats,
    note = "On average a visit reached " .. M.amount(data.averagePaintings) .. " paintings in.",
    tables = {
      { title = "How far they got", headers = { "Point in the hall", "Visits", "Share" }, rows = reach },
      { title = "Paintings reached", headers = { "Paintings reached", "Visits", "Share" }, rows = paintings },
      { title = "Features used", headers = { "Feature", "Times used", "Visits that used it" }, rows = features },
      { title = "By day", headers = { "Day (UTC)", "Unique visitors", "Visits" }, rows = by_day },
      { title = "Landing page", headers = { "Page", "Visits" }, rows = by_landing },
    },
  }
end

-- Layout ----------------------------------------------------------------------------------------------

local function box(ops, r, color, radius, layer)
  ops[#ops + 1] = { k = "box", r = r, color = color, radius = radius or 0, layer = layer }
end

local function text(ops, x, y, s, font, px, color, pivot)
  if s == nil or s == "" then return end
  ops[#ops + 1] = { k = "text", x = x, y = y, s = s, font = font, px = px, color = color or M.C.ink, pivot = pivot or "nw" }
end

local function hit(hits, h) hits[#hits + 1] = h end

local function card(ops, r)
  box(ops, { x = r.x - 2, y = r.y - 2, w = r.w + 4, h = r.h + 4 }, M.C.border, 22)
  box(ops, r, M.C.card, 20)
end

local function wrapped(measure, font, s, px, maxw, theme)
  local wrap = theme and theme.wrap
  if not wrap then return s end
  return table.concat(wrap(measure, font, s, px, maxw), "\n")
end

local function heading(ops, x, y, s, px)
  text(ops, x, y, s, "title", px, M.C.script)
end

local function note_text(ops, x, y, s, color)
  text(ops, x, y, s, "body", 14, color or M.C.soft)
end

-- The range selector: the current range is a strong pill, the others are quiet links.
local function ranges(measure, ops, hits, x, y, active)
  local px = 16
  for _, range in ipairs(M.RANGES) do
    local label = range.label
    local w = measure("ui", label, px) + 30
    local current = range.days == active
    box(ops, { x = x, y = y, w = w, h = 40 }, current and M.C.pill or M.C.card, 20)
    if not current then box(ops, { x = x, y = y, w = w, h = 1 }, M.C.border, 0) end
    text(ops, x + w / 2, y + 20, label, "ui", px, current and M.C.ink or M.C.soft, "c")
    hit(hits, { id = "range", data = tostring(range.days), r = { x = x, y = y, w = w, h = 40 } })
    x = x + w + 8
  end
  return y + 52
end

-- The stat cards, as the web's .grid.two (auto-fit minmax(230px, 1fr)): up to four across on a wide
-- content column, one on a phone.
local function stats(ops, x, y, w, rows)
  local gap = 14
  local cols = math.max(1, math.min(4, math.floor((w + gap) / (230 + gap))))
  local card_w = (w - gap * (cols - 1)) / cols
  for i, stat in ipairs(rows) do
    local col = (i - 1) % cols
    local row = math.floor((i - 1) / cols)
    local r = { x = x + col * (card_w + gap), y = y + row * 110, w = card_w, h = 100 }
    card(ops, r)
    text(ops, r.x + 18, r.y + 14, stat[2], "body", 30, M.C.ink)
    text(ops, r.x + 18, r.y + 62, stat[1], "ui", 13, M.C.soft)
  end
  return y + math.ceil(#rows / cols) * 110
end

-- One table: the script heading, an uppercase header row, then one line per row. The first column is
-- left-aligned; the numbers are right-aligned. Returns the y below the table.
local function table_block(measure, ops, x, y, w, spec)
  heading(ops, x, y, spec.title, 22)
  y = y + 48
  local headers = spec.headers
  local cols = #headers
  local first = cols == 1 and w or (cols == 2 and w * 0.68 or w * 0.46)
  local rest = cols > 1 and (w - first) / (cols - 1) or 0
  local function col_x(i)
    if i == 1 then return x end
    return x + first + (i - 2) * rest
  end
  for i, header in ipairs(headers) do
    if i == 1 then
      text(ops, col_x(i), y, header:upper(), "ui", 11, M.C.soft)
    else
      text(ops, col_x(i) + rest - 2, y, header:upper(), "ui", 11, M.C.soft, "ne")
    end
  end
  y = y + 20
  box(ops, { x = x, y = y, w = w, h = 1 }, M.C.border, 0)
  y = y + 8
  if #spec.rows == 0 then
    note_text(ops, x, y, spec.empty or "Nothing yet.")
    return y + 32
  end
  for _, row in ipairs(spec.rows) do
    text(ops, x, y, row.label, "body", 14, M.C.ink)
    for i, value in ipairs(row.cells) do
      text(ops, col_x(i + 1) + rest - 2, y, value, "ui", 14, M.C.ink, "ne")
    end
    y = y + 24
    box(ops, { x = x, y = y - 5, w = w, h = 1 }, M.C.border, 0)
  end
  return y + 12
end

local function loading_layout(view, x0, y, w, ops)
  local r = { x = x0, y = y, w = w, h = 110 }
  card(ops, r)
  heading(ops, r.x + 20, r.y + 18, "Loading the report…", 26)
  note_text(ops, r.x + 20, r.y + 62, "One moment.")
  return r.y + r.h + 20
end

local function error_layout(view, x0, y, w, ops, hits)
  local r = { x = x0, y = y, w = w, h = 150 }
  card(ops, r)
  heading(ops, r.x + 20, r.y + 18, "The report can't open", 26)
  note_text(ops, r.x + 20, r.y + 60, tostring(view.report_error))
  local bw = 130
  box(ops, { x = r.x + 20, y = r.y + 96, w = bw, h = 40 }, M.C.script, 20)
  text(ops, r.x + 20 + bw / 2, r.y + 116, "Try again", "ui", 15, M.C.white, "c")
  hit(hits, { id = "report_retry", r = { x = r.x + 20, y = r.y + 96, w = bw, h = 40 } })
  return r.y + r.h + 20
end

-- The whole report content (the shell paints the nav and the scroller). `view` is
-- { view, section, report, report_days, report_error, busy }; `clip` is the content rect.
function M.layout(view, W, H, measure, clip, theme)
  -- The shell passes its palette and wrapping helper (lua/studio.lua) so the two files need not
  -- require each other: that cycle fails the Defold build.
  if theme and theme.C then M.C = theme.C end
  local ops, hits = {}, {}
  local wide = (W > 760 and H > 480)
  local section = M.is_section(view.section) and view.section or "visits"
  local x0 = wide and 280 or 16
  local w = wide and (W - x0 - 40) or (W - 32)
  local y = wide and 32 or ((clip and clip.y or 102) + 16)
  box(ops, { x = clip.x, y = clip.y, w = clip.w, h = clip.h }, M.C.wall, 0, "root")

  heading(ops, x0, y, M.SECTIONS[section].heading, wide and 44 or 34)
  y = y + (wide and 90 or 64)

  if section == "visits" then
    local lead = wrapped(measure, "body", M.LEAD, wide and 16 or 14, math.min(w, 660), theme)
    text(ops, x0, y, lead, "body", wide and 16 or 14, M.C.soft)
    y = y + (select(2, lead:gsub("\n", "\n")) + 1) * (wide and 24 or 21) + 12
    y = ranges(measure, ops, hits, x0, y, M.range(view.days or view.report_days))
  end

  if view.report_error then
    y = error_layout(view, x0, y, w, ops, hits)
    return { ops = ops, hits = hits, clip = clip, content = y + 20 }
  elseif type(view.report) ~= "table" then
    y = loading_layout(view, x0, y, w, ops)
    return { ops = ops, hits = hits, clip = clip, content = y + 20 }
  end

  local model = M.rows(section, view.report)
  y = stats(ops, x0, y, w, model.stats)

  if model.empty then
    note_text(ops, x0, y + 4, model.empty)
    return { ops = ops, hits = hits, clip = clip, content = y + 48 }
  end

  for _, spec in ipairs(model.tables or {}) do
    y = table_block(measure, ops, x0, y + 8, w, spec)
  end
  if model.note then
    note_text(ops, x0, y + 2, model.note)
    y = y + 30
  end
  return { ops = ops, hits = hits, clip = clip, content = y + 20 }
end

return M

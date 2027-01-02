-- The game Studio's reports: /studio/visits and /studio/analytics, as a pure layout (CSS px, y down)
-- and the formatting rules the web pages use. No Defold calls and no HTTP, so
-- test/studio_visits_test.lua runs it under LuaJIT. main/studio/studio.gui_script fetches
-- api/studio/visits?days= and api/studio/analytics and paints the ops with main/pond/ops.lua.
local Draw = require "lua.studio_draw"
local Report = require "lua.studio_report"

local M = {}

-- The two sections this file owns; the rest of the shell still shows its coming-soon panel.
M.SECTIONS = {
  visits = { id = "visits", nav = "Visits", heading = "Visits" },
  analytics = { id = "analytics", nav = "Visitors", heading = "Who came by" },
}

-- main/studio/studio.gui_script reads this from each report.
M.DEFAULT_DAYS = Report.DEFAULT_DAYS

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

M.range = Report.range

-- The REST path this section reads, with the range the route understands.
function M.path(section, days)
  if section == "visits" then return "api/studio/visits?days=" .. M.range(days) end
  if section == "analytics" then return "api/studio/analytics" end
  return nil
end

-- Formatting ------------------------------------------------------------------------------------------

local round = Report.round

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

local list = Report.list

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

local C = Draw.C
local text = Draw.text
local heading = Draw.heading
local note_text = Report.note
local rule = Report.rule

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
    Draw.card(ops, r, 20)
    text(ops, r.x + 18, r.y + 14, stat[2], "body", 30, C.ink)
    text(ops, r.x + 18, r.y + 62, stat[1], "ui", 13, C.soft)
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
      text(ops, col_x(i), y, header:upper(), "ui", 11, C.soft)
    else
      text(ops, col_x(i) + rest - 2, y, header:upper(), "ui", 11, C.soft, "ne")
    end
  end
  y = y + 20
  rule(ops, x, y, w)
  y = y + 8
  if #spec.rows == 0 then
    note_text(ops, x, y, spec.empty or "Nothing yet.")
    return y + 32
  end
  for _, row in ipairs(spec.rows) do
    text(ops, x, y, row.label, "body", 14, C.ink)
    for i, value in ipairs(row.cells) do
      text(ops, col_x(i + 1) + rest - 2, y, value, "ui", 14, C.ink, "ne")
    end
    y = y + 24
    rule(ops, x, y - 5, w)
  end
  return y + 12
end

-- The whole report content (the shell paints the nav and the scroller). `view` is
-- { view, section, report, report_days, report_error, busy }; `clip` is the content rect.
function M.layout(view, W, H, measure, clip)
  local section = M.is_section(view.section) and view.section or "visits"
  local L, x0, y, w = Report.open(view, W, H, measure, clip, {
    heading = M.SECTIONS[section].heading, lead = section == "visits" and M.LEAD,
    days = view.days or view.report_days, range_h = 40, report = view.report,
  })
  if L.content then return L end
  local ops = L.ops

  local model = M.rows(section, view.report)
  y = stats(ops, x0, y, w, model.stats)

  if model.empty then
    note_text(ops, x0, y + 4, model.empty)
    L.content = y + 48
    return L
  end

  for _, spec in ipairs(model.tables or {}) do
    y = table_block(measure, ops, x0, y + 8, w, spec)
  end
  if model.note then
    note_text(ops, x0, y + 2, model.note)
    y = y + 30
  end
  L.content = y + 20
  return L
end

return M

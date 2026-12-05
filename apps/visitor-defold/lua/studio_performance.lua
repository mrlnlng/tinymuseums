-- The game Studio's performance report (apps/web/src/app/studio/performance/page.tsx), as a pure
-- layout (CSS px, y down) and the formatting rules the web page uses. No Defold calls and no HTTP,
-- so test/studio_performance_test.lua runs it under LuaJIT. main/studio/studio.gui_script fetches
-- api/studio/performance?days= and paints the ops with main/pond/ops.lua.
--
-- The web's VitalsReporter samples one visit in four; the game sends no vitals (SA-15 deliberately
-- did not add a producer: the inventory says only to add one if the data is actually wanted, and the
-- owner asked for the report). The report therefore shows whatever the web has measured.
local M = {}

M.SECTION = { id = "performance", nav = "Performance", heading = "Performance" }

-- The web page's range links, in document order.
M.RANGES = {
  { days = 1, label = "24 hours" },
  { days = 7, label = "7 days" },
  { days = 30, label = "30 days" },
}
M.DEFAULT_DAYS = 7

M.LEAD = "Measured on real visits, one in four sampled. p75 is the figure Google grades pages on."
M.EMPTY = "No visits measured in this period yet."

M.PAGES = {
  ["/"] = "Landing",
  ["/museum"] = "Museum",
  ["/a/[slug]"] = "Artist walls",
  ["/studio"] = "Studio",
  other = "Other",
}

-- Google's published good / poor boundaries for each Core Web Vital, in the web's order.
M.METRICS = {
  { name = "first_painting", label = "First painting" },
  { name = "LCP", label = "Largest paint", short = "LCP", good = 2500, poor = 4000 },
  { name = "FCP", label = "First paint", short = "FCP", good = 1800, poor = 3000 },
  { name = "INP", label = "Tap response", short = "INP", good = 200, poor = 500 },
  { name = "CLS", label = "Layout shift", short = "CLS", good = 0.1, poor = 0.25 },
  { name = "TTFB", label = "Server response", short = "TTFB", good = 800, poor = 1800 },
}

function M.is_section(id)
  return id == "performance"
end

-- ?days= as both the web page and the route read it: one of 1/7/30, otherwise the 7-day default.
function M.range(days)
  local n = tonumber(days)
  for _, range in ipairs(M.RANGES) do
    if range.days == n then return range.days end
  end
  return M.DEFAULT_DAYS
end

-- The REST path this section reads, with the range the route understands.
function M.path(days)
  return "api/studio/performance?days=" .. M.range(days)
end

local function round(x) return math.floor(x + 0.5) end
M.round = round

local function metric(name)
  for _, m in ipairs(M.METRICS) do
    if m.name == name then return m end
  end
  return nil
end

-- The web's format(): CLS to three places, milliseconds under a second, seconds above.
function M.format(name, value)
  local n = tonumber(value)
  if not n then return "—" end
  if name == "CLS" then return string.format("%.3f", n) end
  if n < 1000 then return tostring(round(n)) .. " ms" end
  return string.format("%.2f", n / 1000) .. " s"
end

-- The web's grade() CSS suffix, or nil when the metric has no published boundary.
function M.grade(name, value)
  local m = metric(name)
  local n = tonumber(value)
  if not m or not n or not m.good or not m.poor then return nil end
  if n <= m.good then return "good" end
  if n > m.poor then return "poor" end
  return "fair"
end

function M.page_label(page)
  return M.PAGES[page] or tostring(page or "Other")
end

local function list(value)
  return type(value) == "table" and value or {}
end

-- The report's page groups, each with the metric/device rows already formatted as the web prints
-- them. `data` is the route's JSON (may be nil while loading). Page order is the answer's own order
-- (the SQL orders by page), and inside a page the metrics keep the web's METRICS order.
function M.pages(data)
  local by_page, order = {}, {}
  for _, row in ipairs(list(data)) do
    if type(row) == "table" and type(row.page) == "string" then
      if not by_page[row.page] then
        by_page[row.page] = {}
        order[#order + 1] = row.page
      end
      by_page[row.page][#by_page[row.page] + 1] = row
    end
  end

  local pages = {}
  for _, page in ipairs(order) do
    local source = by_page[page]
    local rows = {}
    for _, m in ipairs(M.METRICS) do
      local matching = {}
      for _, row in ipairs(source) do
        if row.metric == m.name then matching[#matching + 1] = row end
      end
      for i, row in ipairs(matching) do
        local good = type(row.goodShare) == "number" and (round(row.goodShare * 100) .. "%") or "—"
        rows[#rows + 1] = {
          metric = m.name,
          label = m.label,
          short = m.short,
          first = i == 1,
          device = row.device,
          device_label = row.device == "mobile" and "Phone" or "Desktop",
          p50 = M.format(m.name, row.p50),
          p75 = M.format(m.name, row.p75),
          p50_grade = M.grade(m.name, row.p50),
          p75_grade = M.grade(m.name, row.p75),
          good = good,
          samples = tostring(math.floor(tonumber(row.samples) or 0)),
        }
      end
    end
    if #rows > 0 then
      pages[#pages + 1] = { page = page, label = M.page_label(page), rows = rows }
    end
  end
  return pages
end

-- The HTTP read (main/studio/studio.gui_script passes lua/net.lua's later() and the JSON decoder).
-- The report is cleared first so a new range never shows the previous range's numbers. This lives
-- beside the model it feeds, so the shell only registers the section.
function M.load(self, later, decode)
  if not self.net then return end
  local days = M.range(self.performance_days)
  self.view, self.performance, self.report_error = "performance", nil, nil
  self.performance_days = days
  self.dirty = true
  self.net:request({ path = M.path(days), keep = true, done = later(self, function(r)
    local body = decode(r.body)
    if r.status == 200 and type(body) == "table" then
      self.performance, self.performance_days = body, days
      self.view = "performance"
    elseif r.status == 401 then
      self.view, self.overview, self.performance = "signin", nil, nil
      self.signin_reset = true
    elseif r.status == 403 then
      self.view, self.overview, self.performance = "forbidden", nil, nil
    else
      self.report_error = type(body) == "table" and type(body.error) == "string" and body.error
        or "Check your connection and try again."
      self.view = "performance"
    end
    self.dirty = true
  end) })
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

local function card(ops, r, radius)
  box(ops, { x = r.x - 2, y = r.y - 2, w = r.w + 4, h = r.h + 4 }, M.C.border, (radius or 20) + 2)
  box(ops, r, M.C.card, radius or 20)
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

-- The range selector: the current range is a strong pill, the others are quiet cards.
local function ranges(measure, ops, hits, x, y, active)
  local px = 16
  for _, range in ipairs(M.RANGES) do
    local label = range.label
    local w = measure("ui", label, px) + 30
    local current = range.days == active
    box(ops, { x = x, y = y, w = w, h = 34 }, current and M.C.pill or M.C.card, 17)
    if not current then box(ops, { x = x, y = y, w = w, h = 1 }, M.C.border, 0) end
    text(ops, x + w / 2, y + 17, label, "ui", px, current and M.C.ink or M.C.soft, "c")
    hit(hits, { id = "range", data = tostring(range.days), r = { x = x, y = y, w = w, h = 34 } })
    x = x + w + 8
  end
  return y + 46
end

local function grade_color(grade)
  if grade == "good" then return M.C.live_ink end
  if grade == "fair" then return M.C.warn_ink end
  if grade == "poor" then return M.C.bad end
  return M.C.ink
end

-- One page's table. The web's columns: Metric, Device, p50, p75, Good, Visits. The first column is
-- left-aligned and the rest are right-aligned. The metric name is printed only on the first device
-- row, as the web's rowSpan does.
local function page_table(measure, ops, x, y, w, page)
  heading(ops, x, y, page.label, 22)
  y = y + 44
  local cols = {
    { key = "metric", w = 0.34 },
    { key = "device", w = 0.15 },
    { key = "p50", w = 0.13 },
    { key = "p75", w = 0.13 },
    { key = "good", w = 0.11 },
    { key = "visits", w = 0.14 },
  }
  local edges, acc = {}, 0
  for _, col in ipairs(cols) do
    edges[#edges + 1] = { x = x + w * acc, w = w * col.w, key = col.key }
    acc = acc + col.w
  end
  local headers = { "Metric", "Device", "p50", "p75", "Good", "Visits" }
  for i, header in ipairs(headers) do
    local edge = edges[i]
    if i == 1 then
      text(ops, edge.x, y, header:upper(), "ui", 10, M.C.soft)
    else
      text(ops, edge.x + edge.w - 2, y, header:upper(), "ui", 10, M.C.soft, "ne")
    end
  end
  y = y + 18
  box(ops, { x = x, y = y, w = w, h = 1 }, M.C.border, 0)
  y = y + 8
  for _, row in ipairs(page.rows) do
    local label = row.first and row.label or ""
    if row.first and row.short then label = label .. " (" .. row.short .. ")" end
    text(ops, edges[1].x, y, label, "ui", 12, M.C.ink)
    text(ops, edges[2].x + edges[2].w - 2, y, row.device_label, "ui", 12, M.C.ink, "ne")
    text(ops, edges[3].x + edges[3].w - 2, y, row.p50, "ui", 12, grade_color(row.p50_grade), "ne")
    text(ops, edges[4].x + edges[4].w - 2, y, row.p75, "ui", 12, grade_color(row.p75_grade), "ne")
    text(ops, edges[5].x + edges[5].w - 2, y, row.good, "ui", 12, M.C.ink, "ne")
    text(ops, edges[6].x + edges[6].w - 2, y, row.samples, "ui", 12, M.C.ink, "ne")
    y = y + 24
    box(ops, { x = x, y = y - 5, w = w, h = 1 }, M.C.border, 0)
  end
  return y + 14
end

local function loading_layout(x0, y, w, ops)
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
-- { view, section, performance, performance_days, report_error }; `clip` is the content rect.
function M.layout(view, W, H, measure, clip, theme)
  -- The shell passes its palette and wrapping helper (lua/studio.lua) so the two files need not
  -- require each other: that cycle fails the Defold build.
  if theme and theme.C then M.C = theme.C end
  local ops, hits = {}, {}
  local wide = (W > 760 and H > 480)
  local x0 = wide and 280 or 16
  local w = wide and (W - x0 - 40) or (W - 32)
  local y = wide and 32 or ((clip and clip.y or 102) + 16)
  box(ops, { x = clip.x, y = clip.y, w = clip.w, h = clip.h }, M.C.wall, 0, "root")

  heading(ops, x0, y, "Performance", wide and 44 or 34)
  y = y + (wide and 90 or 64)
  local lead = wrapped(measure, "body", M.LEAD, wide and 16 or 14, math.min(w, 660), theme)
  text(ops, x0, y, lead, "body", wide and 16 or 14, M.C.soft)
  y = y + (select(2, lead:gsub("\n", "\n")) + 1) * (wide and 24 or 21) + 12
  y = ranges(measure, ops, hits, x0, y, M.range(view.performance_days or view.days))

  if view.report_error then
    y = error_layout(view, x0, y, w, ops, hits)
    return { ops = ops, hits = hits, clip = clip, content = y + 20 }
  elseif type(view.performance) ~= "table" then
    y = loading_layout(x0, y, w, ops)
    return { ops = ops, hits = hits, clip = clip, content = y + 20 }
  end

  local pages = M.pages(view.performance)
  if #pages == 0 then
    note_text(ops, x0, y + 4, M.EMPTY)
    return { ops = ops, hits = hits, clip = clip, content = y + 52 }
  end
  for _, page in ipairs(pages) do
    y = page_table(measure, ops, x0, y + 8, w, page)
  end
  return { ops = ops, hits = hits, clip = clip, content = y + 20 }
end

return M

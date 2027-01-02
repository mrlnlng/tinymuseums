-- The game Studio's performance report (apps/web/src/app/studio/performance/page.tsx), as a pure
-- layout (CSS px, y down) and the formatting rules the web page uses. No Defold calls and no HTTP,
-- so test/studio_performance_test.lua runs it under LuaJIT. main/studio/studio.gui_script fetches
-- api/studio/performance?days= and paints the ops with main/pond/ops.lua.
--
-- The web's VitalsReporter samples one visit in four; the game sends no vitals (SA-15 deliberately
-- did not add a producer: the inventory says only to add one if the data is actually wanted, and the
-- owner asked for the report). The report therefore shows whatever the web has measured.
local Draw = require "lua.studio_draw"
local Report = require "lua.studio_report"

local M = {}

M.SECTION = { id = "performance", nav = "Performance", heading = "Performance" }

-- main/studio/studio.gui_script reads this from each report.
M.DEFAULT_DAYS = Report.DEFAULT_DAYS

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

M.range = Report.range

-- The REST path this section reads, with the range the route understands.
function M.path(days)
  return "api/studio/performance?days=" .. M.range(days)
end

local round = Report.round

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

local list = Report.list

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

local C = Draw.C
local text = Draw.text
local heading = Draw.heading
local note_text = Report.note
local rule = Report.rule

local function grade_color(grade)
  if grade == "good" then return C.live_ink end
  if grade == "fair" then return C.warn_ink end
  if grade == "poor" then return C.bad end
  return C.ink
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
      text(ops, edge.x, y, header:upper(), "ui", 10, C.soft)
    else
      text(ops, edge.x + edge.w - 2, y, header:upper(), "ui", 10, C.soft, "ne")
    end
  end
  y = y + 18
  rule(ops, x, y, w)
  y = y + 8
  for _, row in ipairs(page.rows) do
    local label = row.first and row.label or ""
    if row.first and row.short then label = label .. " (" .. row.short .. ")" end
    text(ops, edges[1].x, y, label, "ui", 12, C.ink)
    text(ops, edges[2].x + edges[2].w - 2, y, row.device_label, "ui", 12, C.ink, "ne")
    text(ops, edges[3].x + edges[3].w - 2, y, row.p50, "ui", 12, grade_color(row.p50_grade), "ne")
    text(ops, edges[4].x + edges[4].w - 2, y, row.p75, "ui", 12, grade_color(row.p75_grade), "ne")
    text(ops, edges[5].x + edges[5].w - 2, y, row.good, "ui", 12, C.ink, "ne")
    text(ops, edges[6].x + edges[6].w - 2, y, row.samples, "ui", 12, C.ink, "ne")
    y = y + 24
    rule(ops, x, y - 5, w)
  end
  return y + 14
end

-- The whole report content (the shell paints the nav and the scroller). `view` is
-- { view, section, performance, performance_days, report_error }; `clip` is the content rect.
function M.layout(view, W, H, measure, clip)
  local L, x0, y, w = Report.open(view, W, H, measure, clip, {
    heading = M.SECTION.heading, lead = M.LEAD,
    days = view.performance_days or view.days, range_h = 34, report = view.performance,
  })
  if L.content then return L end
  local ops = L.ops

  local pages = M.pages(view.performance)
  if #pages == 0 then
    note_text(ops, x0, y + 4, M.EMPTY)
    L.content = y + 52
    return L
  end
  for _, page in ipairs(pages) do
    y = page_table(measure, ops, x0, y + 8, w, page)
  end
  L.content = y + 20
  return L
end

return M

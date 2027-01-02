-- The game Studio's performance report (lua/studio_performance.lua): the web's range, labels,
-- formatting and grades, the page grouping, and the desktop/phone layouts.
package.path = "./?.lua;" .. package.path
local Studio = require "lua.studio"
local Performance = require "lua.studio_performance"

local function measure(_font, s, px) return #tostring(s or "") * px * 0.55, px * 1.5 end

local DATA = {
  { page = "/", metric = "LCP", device = "mobile", samples = 12, p50 = 2100, p75 = 3200, goodShare = 0.75 },
  { page = "/", metric = "LCP", device = "desktop", samples = 5, p50 = 1400, p75 = 1800, goodShare = 1 },
  { page = "/", metric = "CLS", device = "desktop", samples = 4, p50 = 0.05, p75 = 0.3, goodShare = nil },
  { page = "/museum", metric = "TTFB", device = "desktop", samples = 3, p50 = 600, p75 = 2400, goodShare = 1 },
}

local function view(over)
  local v = { view = "performance", section = "performance", performance = DATA, performance_days = 7 }
  for k, value in pairs(over or {}) do v[k] = value end
  return v
end

local function texts(L)
  local out = {}
  for _, op in ipairs(L.nav.ops) do if op.k == "text" then out[#out + 1] = op.s end end
  for _, op in ipairs(L.content.ops) do if op.k == "text" then out[#out + 1] = op.s end end
  return table.concat(out, "\n")
end

local function find_hit(L, id, data)
  for _, set in ipairs({ L.content.hits, L.nav.hits }) do
    for _, h in ipairs(set) do
      if h.id == id and (data == nil or h.data == data) then return h end
    end
  end
  return nil
end

local function find_text(L, s)
  for _, op in ipairs(L.content.ops) do
    if op.k == "text" and op.s == s then return op end
  end
  return nil
end

test("studio reports: each report names the range the shell asks for first", function()
  eq(Performance.DEFAULT_DAYS, 7)
  eq(require("lua.studio_visits").DEFAULT_DAYS, 7)
end)

test("studio_performance: ranges and path match the web page and the route", function()
  eq(Performance.range(1), 1)
  eq(Performance.range("30"), 30)
  eq(Performance.range("7"), 7)
  eq(Performance.range(nil), 7)
  eq(Performance.range("2"), 7)
  eq(Performance.range("14"), 7)
  eq(Performance.range("nope"), 7)
  eq(Performance.path(1), "api/studio/performance?days=1")
  eq(Performance.path("30"), "api/studio/performance?days=30")
  eq(Performance.path("2"), "api/studio/performance?days=7")
  eq(Performance.is_section("performance"), true)
  eq(Performance.is_section("visits"), false)
end)

test("studio_performance: metric formatting and grades are the web's", function()
  eq(Performance.format("TTFB", 600), "600 ms")
  eq(Performance.format("LCP", 999.6), "1000 ms")
  eq(Performance.format("LCP", 2100), "2.10 s")
  eq(Performance.format("CLS", 0.05), "0.050")
  eq(Performance.format("CLS", 0.3), "0.300")
  eq(Performance.format("LCP", nil), "—")
  eq(Performance.grade("LCP", 2500), "good")
  eq(Performance.grade("LCP", 3000), "fair")
  eq(Performance.grade("LCP", 4001), "poor")
  eq(Performance.grade("CLS", 0.1), "good")
  eq(Performance.grade("CLS", 0.2), "fair")
  eq(Performance.grade("CLS", 0.26), "poor")
  eq(Performance.grade("first_painting", 5000), nil)
  eq(Performance.grade("unknown", 1), nil)
end)

test("studio_performance: pages keep the answer's page order and the web's metric order", function()
  local pages = Performance.pages(DATA)
  eq(#pages, 2)
  eq(pages[1].page, "/")
  eq(pages[1].label, "Landing")
  eq(pages[2].page, "/museum")
  eq(pages[2].label, "Museum")
  eq(#pages[1].rows, 3)
  eq(pages[1].rows[1].label, "Largest paint")
  eq(pages[1].rows[1].short, "LCP")
  eq(pages[1].rows[1].device_label, "Phone")
  eq(pages[1].rows[1].first, true)
  eq(pages[1].rows[2].device_label, "Desktop")
  eq(pages[1].rows[2].first, false)
  eq(pages[1].rows[2].p50, "1.40 s")
  eq(pages[1].rows[3].label, "Layout shift")
  eq(pages[1].rows[3].p50, "0.050")
  eq(pages[1].rows[3].good, "—")
  eq(pages[1].rows[1].good, "75%")
  eq(pages[1].rows[1].samples, "12")
  eq(pages[2].rows[1].label, "Server response")
  eq(pages[2].rows[1].p50, "600 ms")
  eq(pages[2].rows[1].p75, "2.40 s")
  eq(#Performance.pages({}), 0)
  eq(#Performance.pages(nil), 0)
  eq(#Performance.pages({ { page = "/", metric = "unknown", device = "mobile", p50 = 1, p75 = 2 } }), 0,
    "a metric the web does not publish is skipped")
end)

test("studio_performance: desktop paints each page table with good/fair/poor colours", function()
  local L = Studio.layout(view(), 1366, 768, measure)
  eq(L.wide, true)
  eq(L.content.clip.x, 240)
  local body = texts(L)
  ok(body:find("Performance", 1, true), "heading")
  ok(body:find("Measured on real visits, one in four sampled.", 1, true), "lead")
  ok(body:find("Landing", 1, true), "first page")
  ok(body:find("Museum", 1, true), "second page")
  ok(body:find("Largest paint (LCP)", 1, true), "metric label and short")
  ok(body:find("Layout shift (CLS)", 1, true), "the ungraded-first metric still labels")
  ok(body:find("Server response (TTFB)", 1, true))
  ok(body:find("2.10 s", 1, true), "p50 seconds")
  ok(body:find("600 ms", 1, true), "p50 milliseconds")
  ok(body:find("75%", 1, true), "good share")
  ok(body:find("—", 1, true), "a null good share prints an em dash")
  ok(body:find("Phone", 1, true), "device label")
  ok(body:find("Coming soon") == nil, "not the coming-soon panel")
  eq(find_hit(L, "range", "7") ~= nil, true)
  eq(find_hit(L, "range", "1") ~= nil, true)
  eq(find_hit(L, "range", "30") ~= nil, true)

  local good = find_text(L, "2.10 s")
  ok(good, "the good p50 is painted")
  eq(good.color[1], Studio.C.live_ink[1], "good uses the live ink")
  local poor = find_text(L, "0.300")
  ok(poor, "the poor p75 is painted")
  eq(poor.color[1], Studio.C.bad[1], "poor uses the bad ink")
  local fair = find_text(L, "3.20 s")
  ok(fair, "the fair p75 is painted")
  eq(fair.color[1], Studio.C.warn_ink[1], "fair uses the warn ink")
  ok(L.content.content > 450, "two page tables make a long page")
  for _, op in ipairs(L.content.ops) do
    ok(op.layer == "scroll" or op.layer == "root", "content ops stay on the content canvas")
  end
end)

test("studio_performance: phone keeps every table column inside the content width", function()
  local L = Studio.layout(view(), 390, 844, measure)
  eq(L.wide, false)
  eq(L.content.clip.y, 88)
  local body = texts(L)
  ok(body:find("Performance", 1, true))
  ok(body:find("Largest paint (LCP)", 1, true))
  ok(body:find("Server response (TTFB)", 1, true))
  ok(find_hit(L, "range", "7") ~= nil, true)
  -- The nav is still the signed-in shell: the Performance pill is reachable.
  eq(find_hit(L, "section", "performance") ~= nil, true)
  local right = L.content.clip.x + L.content.clip.w
  for _, op in ipairs(L.content.ops) do
    if op.k == "text" then
      ok(op.x >= L.content.clip.x - 2, "text starts inside the clip: " .. tostring(op.s))
      ok(op.x <= right + 2, "text ends inside the clip: " .. tostring(op.s))
    end
  end
  ok(L.content.content > 550, "the page tables stack on a phone")
end)

test("studio_performance: an empty period prints the web sentence and no table", function()
  local L = Studio.layout(view({ performance = {} }), 1366, 768, measure)
  local body = texts(L)
  ok(body:find(Performance.EMPTY, 1, true))
  ok(body:find("Landing", 1, true) == nil, "no invented page")
  eq(find_hit(L, "report_retry"), nil)
end)

test("studio_performance: loading and failure panels keep the ranges and offer a retry", function()
  local loading = Studio.layout(view({ performance = false }), 1366, 768, measure)
  ok(texts(loading):find("Loading the report…", 1, true))
  eq(find_hit(loading, "range", "7") ~= nil, true, "the range can change while the report loads")

  local failed = Studio.layout(view({ performance = false, report_error = "Could not read the performance report." }), 390, 844, measure)
  ok(texts(failed):find("The report can't open", 1, true))
  ok(texts(failed):find("Could not read the performance report.", 1, true))
  eq(find_hit(failed, "report_retry") ~= nil, true)
end)

test("SA-16: the performance report has a complete, stable Tab order", function()
  local Focus = require "lua.studio_focus"
  for _, size in ipairs({ { 1366, 768 }, { 390, 844 } }) do
    eq(table.concat(Focus.audit(Studio.layout(view(), size[1], size[2], measure), "performance"), "; "), "", "performance " .. size[1])
  end
end)

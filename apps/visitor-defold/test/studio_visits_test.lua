-- The game Studio's reports (lua/studio_visits.lua): the web visits/analytics formatting, the range
-- selector and paths, the tables' rows, and the desktop/phone layouts.
package.path = "./?.lua;" .. package.path
local Studio = require "lua.studio"
local Visits = require "lua.studio_visits"

local function measure(_font, s, px) return #tostring(s or "") * px * 0.55, px * 1.5 end

local VISITS = {
  visitors = 12,
  visits = 20,
  medianDurationMs = 64000,
  averageDurationMs = 1400,
  medianInteractions = 2,
  averageInteractions = 2.5,
  averagePaintings = 1.5,
  byDay = { { day = "2026-01-02", visitors = 7, visits = 12 }, { day = "2026-01-01", visitors = 5, visits = 8 } },
  byLanding = { { page = "/", visits = 9 }, { page = "/museum", visits = 6 }, { page = "/a/[slug]", visits = 4 }, { page = "other", visits = 1 } },
  reach = {
    { landmark = "entrance", visits = 20 },
    { landmark = "cafe", visits = 15 },
    { landmark = "guest_board", visits = 10 },
    { landmark = "gift_shop", visits = 5 },
  },
  paintings = { { paintings = 0, visits = 3 }, { paintings = 1, visits = 9 }, { paintings = 3, visits = 8 } },
  features = { { feature = "painting", uses = 31, visits = 14 }, { feature = "coin", uses = 2, visits = 2 } },
}

local ANALYTICS = {
  displayViews = 42,
  pieceViews = 17,
  inquiries = 1,
  followers = 3,
  scansByPlacement = { { placement = "hall", scans = 9 }, { placement = "studio", scans = 2 } },
  topPieces = { { pieceId = "p1", title = "First", views = 11 }, { pieceId = "p2", title = "Second", views = 6 } },
}

local function view(over)
  local v = { view = "visits", section = "visits", days = 7, report = VISITS }
  for k, value in pairs(over or {}) do v[k] = value end
  return v
end

local function texts(L)
  local out = {}
  for _, op in ipairs(L.content.ops) do if op.k == "text" then out[#out + 1] = op.s end end
  for _, op in ipairs(L.nav.ops) do if op.k == "text" then out[#out + 1] = op.s end end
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

test("studio_visits: ranges and paths match the web page and the route", function()
  eq(Visits.range(1), 1)
  eq(Visits.range("30"), 30)
  eq(Visits.range("7"), 7)
  eq(Visits.range(nil), 7)
  eq(Visits.range("2"), 7)
  eq(Visits.range("14"), 7)
  eq(Visits.range("nope"), 7)
  eq(Visits.path("visits", 1), "api/studio/visits?days=1")
  eq(Visits.path("visits", "30"), "api/studio/visits?days=30")
  eq(Visits.path("visits", "2"), "api/studio/visits?days=7")
  eq(Visits.path("analytics", 30), "api/studio/analytics")
  eq(Visits.path("doors", 7), nil)
  ok(Visits.is_section("visits") and Visits.is_section("analytics"))
  eq(Visits.is_section("performance"), false)
end)

test("studio_visits: number formats are the web's duration/amount/share", function()
  eq(Visits.duration(nil), "—")
  eq(Visits.duration(0), "0s")
  eq(Visits.duration(45000), "45s")
  eq(Visits.duration(64000), "1m 04s")
  eq(Visits.duration(125000), "2m 05s")
  eq(Visits.amount(nil), "—")
  eq(Visits.amount(2), "2")
  eq(Visits.amount(2.5), "2.5")
  eq(Visits.amount(2.04), "2")
  eq(Visits.share(5, 20), "25%")
  eq(Visits.share(2, 3), "67%")
  eq(Visits.share(1, 0), "—")
  eq(Visits.share(nil, 3), "—")
end)

test("studio_visits: the visits report maps every web table, labels included", function()
  local m = Visits.rows("visits", VISITS)
  eq(#m.stats, 6)
  eq(m.stats[1][1], "Unique visitors"); eq(m.stats[1][2], "12")
  eq(m.stats[2][1], "Visits"); eq(m.stats[2][2], "20")
  eq(m.stats[3][2], "1m 04s")
  eq(m.stats[4][2], "1s")
  eq(m.stats[5][2], "2")
  eq(m.stats[6][2], "2.5")
  eq(m.note, "On average a visit reached 1.5 paintings in.")
  eq(#m.tables, 5)
  local reach = m.tables[1]
  eq(reach.title, "How far they got")
  eq(reach.rows[1].label, "Came in")
  eq(reach.rows[2].label, "Reached the café")
  eq(reach.rows[4].cells[1], "5")
  eq(reach.rows[4].cells[2], "25%")
  local paintings = m.tables[2]
  eq(paintings.rows[1].label, "None")
  eq(paintings.rows[2].label, "1")
  local features = m.tables[3]
  eq(features.rows[1].label, "Painting opened")
  eq(features.rows[1].cells[1], "31")
  eq(features.rows[1].cells[2], "14 (70%)")
  local days = m.tables[4]
  eq(days.rows[1].label, "2026-01-02")
  eq(days.rows[1].cells[1], "7")
  eq(days.rows[1].cells[2], "12")
  local landing = m.tables[5]
  eq(landing.rows[1].label, "Landing")
  eq(landing.rows[2].label, "Museum")
  eq(landing.rows[3].label, "Artist wall")
  eq(landing.rows[4].label, "Other")
end)

test("studio_visits: an empty period shows the web's sentence and no tables", function()
  local m = Visits.rows("visits", { visits = 0, visitors = 0, reach = {}, paintings = {}, features = {}, byDay = {}, byLanding = {} })
  eq(m.empty, "No visits in this period yet.")
  eq(#m.tables, 0)
  eq(m.stats[1][2], "0")
  eq(Visits.rows("visits", nil).empty, "No visits in this period yet.", "a missing body reads as no visits")
end)

test("studio_visits: analytics maps the four counts and both tables", function()
  local m = Visits.rows("analytics", ANALYTICS)
  eq(#m.stats, 4)
  eq(m.stats[1][1], "Wall views"); eq(m.stats[1][2], "42")
  eq(m.stats[2][1], "Works looked at"); eq(m.stats[2][2], "17")
  eq(m.stats[3][1], "Enquiries"); eq(m.stats[3][2], "1")
  eq(m.stats[4][1], "Followers"); eq(m.stats[4][2], "3")
  eq(m.tables[1].rows[1].label, "hall")
  eq(m.tables[1].rows[1].cells[1], "9")
  eq(m.tables[2].rows[1].label, "First")
  eq(m.tables[2].rows[1].cells[1], "11")
  local empty = Visits.rows("analytics", { scansByPlacement = {}, topPieces = {} })
  eq(empty.tables[1].empty, "No scans yet. Codes live under Codes.")
  eq(empty.tables[2].empty, "Nothing yet.")
  eq(empty.stats[1][2], "0")
end)

test("studio_visits: desktop layout paints the stat cards, the range selector and every table", function()
  local L = Studio.layout(view(), 1366, 768, measure)
  eq(L.wide, true)
  eq(L.content.clip.x, 240)
  local body = texts(L)
  ok(body:find("Visits", 1, true), "heading")
  ok(body:find("Unique visitors are counted without cookies", 1, true), "lead")
  ok(body:find("How far they got", 1, true), "reach table")
  ok(body:find("Paintings reached", 1, true), "paintings table")
  ok(body:find("Features used", 1, true), "features table")
  ok(body:find("By day", 1, true), "by day table")
  ok(body:find("Landing page", 1, true), "landing table")
  ok(body:find("Came in", 1, true), "landmark labels")
  ok(body:find("Painting opened", 1, true), "feature labels")
  ok(body:find("On average a visit reached 1.5 paintings in.", 1, true), "average note")
  ok(body:find("Coming soon") == nil, "not the coming-soon panel")
  eq(find_hit(L, "range", "7") ~= nil, true)
  eq(find_hit(L, "range", "1") ~= nil, true)
  eq(find_hit(L, "range", "30") ~= nil, true)
  ok(L.content.content > 900, "the five tables make a long scrolled page")
  ok(Studio.max_scroll(L, 1366, 768) > 0, "the page scrolls")
  for _, op in ipairs(L.content.ops) do
    ok(op.layer == "scroll" or op.layer == "root", "content ops stay on the content canvas")
  end
end)

test("studio_visits: phone layout stacks the cards and keeps every row reachable", function()
  local L = Studio.layout(view(), 390, 844, measure)
  eq(L.wide, false)
  eq(L.content.clip.y, 102)
  local body = texts(L)
  ok(body:find("Visits", 1, true))
  ok(body:find("How far they got", 1, true))
  ok(body:find("Landing page", 1, true))
  ok(find_hit(L, "range", "24 hours") == nil, "the hit's data is the range's days, not its label")
  eq(find_hit(L, "range", "1") ~= nil, true)
  ok(Studio.max_scroll(L, 390, 844) > 800, "a phone scrolls through every table")
  -- The nav still offers the two reports.
  eq(find_hit(L, "section", "visits") ~= nil, true)
  eq(find_hit(L, "section", "analytics") ~= nil, true)
end)

test("studio_visits: analytics has the web heading, no range selector, and the empty messages", function()
  local L = Studio.layout(view({ view = "analytics", section = "analytics", report = ANALYTICS }), 1366, 768, measure)
  local body = texts(L)
  ok(body:find("Who came by", 1, true), "the web heading")
  ok(body:find("Scans by placement", 1, true))
  ok(body:find("Most looked at", 1, true))
  ok(body:find("Reached the café") == nil, "not the visits tables")
  eq(find_hit(L, "range", "7"), nil, "analytics has no date ranges")
  local empty = Studio.layout(view({ view = "analytics", section = "analytics", report = { scansByPlacement = {}, topPieces = {} } }), 390, 844, measure)
  ok(texts(empty):find("No scans yet. Codes live under Codes.", 1, true))
  ok(texts(empty):find("Nothing yet.", 1, true))
end)

test("studio_visits: loading and failure panels keep the section and offer a retry", function()
  local loading = Studio.layout(view({ report = false }), 1366, 768, measure)
  ok(texts(loading):find("Loading the report…", 1, true))
  eq(find_hit(loading, "range", "7") ~= nil, true, "the range can change while a report loads")
  local failed = Studio.layout(view({ report = false, report_error = "Could not read the visits report." }), 390, 844, measure)
  ok(texts(failed):find("The report can't open", 1, true))
  ok(texts(failed):find("Could not read the visits report.", 1, true))
  eq(find_hit(failed, "report_retry") ~= nil, true)
end)

test("SA-16: the visits and visitors reports have a complete, stable Tab order", function()
  local Focus = require "lua.studio_focus"
  for _, size in ipairs({ { 1366, 768 }, { 390, 844 } }) do
    for _, v in ipairs({ view(), view({ view = "analytics", section = "analytics", report = ANALYTICS }) }) do
      eq(table.concat(Focus.audit(Studio.layout(v, size[1], size[2], measure), v.view), "; "), "", v.view .. " " .. size[1])
    end
  end
end)

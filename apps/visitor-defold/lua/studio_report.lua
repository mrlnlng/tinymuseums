-- What the Studio's three reports (Visits, Visitors, Performance) share: the range links, the page
-- head with its loading and error cards, and the small table helpers.
local Draw = require "lua.studio_draw"

local M = {}
local C = Draw.C
local heading = Draw.heading

-- The web pages' range links, in document order (apps/web/src/app/studio/visits/page.tsx).
M.RANGES = {
  { days = 1, label = "24 hours" },
  { days = 7, label = "7 days" },
  { days = 30, label = "30 days" },
}
M.DEFAULT_DAYS = 7

-- ?days= as both the pages and the routes read it: one of 1/7/30, otherwise the 7-day default.
function M.range(days)
  local n = tonumber(days)
  for _, range in ipairs(M.RANGES) do
    if range.days == n then return range.days end
  end
  return M.DEFAULT_DAYS
end

function M.round(x) return math.floor(x + 0.5) end

function M.list(value)
  return type(value) == "table" and value or {}
end

function M.note(ops, x, y, s)
  Draw.text(ops, x, y, s, "body", 14, C.soft)
end

function M.rule(ops, x, y, w)
  Draw.box(ops, { x = x, y = y, w = w, h = 1 }, C.border)
end

-- The range selector: the current range is a strong pill, the others are quiet cards.
local function ranges(measure, ops, hits, x, y, active, h)
  local px = 16
  for _, range in ipairs(M.RANGES) do
    local w = measure("ui", range.label, px) + 30
    local current = range.days == active
    Draw.box(ops, { x = x, y = y, w = w, h = h }, current and C.pill or C.card, h / 2)
    if not current then M.rule(ops, x, y, w) end
    Draw.text(ops, x + w / 2, y + h / 2, range.label, "ui", px, current and C.ink or C.soft, "c")
    Draw.hit(hits, { id = "range", data = tostring(range.days), r = { x = x, y = y, w = w, h = h } })
    x = x + w + 8
  end
  return y + h + 12
end

-- The top of a report: heading, then the lead and range links when `page` has a `lead`, then the
-- error or loading card until `page.report` is a table. Returns the layout and the content's x, y
-- and width; once the layout has `content` there is nothing more to draw.
-- page: { heading, lead, days, range_h, report }
function M.open(view, W, H, measure, clip, page)
  local ops, hits = {}, {}
  local L = { ops = ops, hits = hits, clip = clip }
  local wide = (W > 760 and H > 480)
  local x = wide and 280 or 16
  local w = wide and (W - x - 40) or (W - 32)
  local y = wide and 32 or ((clip and clip.y or 102) + 16)
  Draw.box(ops, { x = clip.x, y = clip.y, w = clip.w, h = clip.h }, C.wall, 0, "root")

  heading(ops, x, y, page.heading, wide and 44 or 34)
  y = y + (wide and 90 or 64)
  if page.lead then
    local px = wide and 16 or 14
    local lead = Draw.wrap(measure, "body", page.lead, px, math.min(w, 660))
    Draw.text(ops, x, y, table.concat(lead, "\n"), "body", px, C.soft)
    y = y + #lead * (wide and 24 or 21) + 12
    y = ranges(measure, ops, hits, x, y, M.range(page.days), page.range_h)
  end

  if view.report_error then
    Draw.card(ops, { x = x, y = y, w = w, h = 150 }, 20)
    heading(ops, x + 20, y + 18, "The report can't open", 26)
    M.note(ops, x + 20, y + 60, tostring(view.report_error))
    local r = { x = x + 20, y = y + 96, w = 130, h = 40 }
    Draw.box(ops, r, C.script, 20)
    Draw.text(ops, r.x + 65, r.y + 20, "Try again", "ui", 15, C.white, "c")
    Draw.hit(hits, { id = "report_retry", r = r })
    L.content = y + 190
  elseif type(page.report) ~= "table" then
    Draw.card(ops, { x = x, y = y, w = w, h = 110 }, 20)
    heading(ops, x + 20, y + 18, "Loading the report…", 26)
    M.note(ops, x + 20, y + 62, "One moment.")
    L.content = y + 150
  end
  return L, x, y, w
end

return M

-- The reported-paintings studio section (lua/studio_art_reports.lua): parsing, actions, layout.
package.path = "./?.lua;" .. package.path
local A = require "lua.studio_art_reports"
local Studio = require "lua.studio"
local function measure(_f, s, px) return #tostring(s or "") * px * 0.55, px * 1.5 end

local saved_json = json
test("studio art reports parse, lay out and handle actions", function()
  local S = A.new()
  json = {
    decode = function()
      return { reports = {
        { id = "p1", title = "Sunflowers", hiddenAt = "2026-12-13T00:00:00Z", distinct = 3, ownerReported = false },
        { id = "p2", title = "", distinct = 1, ownerReported = true },
        { title = "no id" },
      } }
    end,
  }
  A.received(S, 200, "x")
  assert(#S.reports == 2 and S.reports[1].hidden and S.reports[2].title == "Untitled" and S.reports[2].owner)
  assert(A.action({ id = "artrep_toggle", data = { id = "p1", hidden = true } }).action == "restore")
  assert(A.action({ id = "artrep_toggle", data = { id = "p2", hidden = false } }).action == "hide")
  assert(A.action({ id = "artrep_toggle", data = { id = "p2" }, enabled = false }) == nil)
  A.received(S, 500, "")
  assert(S.error == "Could not reach the reports.")

  A.received(S, 200, "x")
  for _, size in ipairs({ { 390, 844 }, { 1280, 800 } }) do
    local out = Studio.layout({ view = "artrep", section = "artrep", artrep = S, overview = {} }, size[1], size[2], measure)
    local toggles = 0
    out = out.content
    for _, h in ipairs(out.hits) do if h.id == "artrep_toggle" then toggles = toggles + 1 end end
    assert(toggles == 2, "toggle buttons at " .. size[1])
  end
  assert(A.action({ id = "artrep_open" }).kind == "open" and A.action({ id = "artrep_back" }).kind == "back")
end)
json = saved_json

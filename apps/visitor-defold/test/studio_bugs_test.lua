-- The bug-report moderation section's pure model (lua/studio_bugs.lua): the tab filter, the context
-- summary/details, the resolve action, and the layout at the web's two screenshot sizes.
package.path = "./?.lua;" .. package.path
local Bugs = require "lua.studio_bugs"
local Studio = require "lua.studio"

local function measure(_font, s, px) return #tostring(s or "") * px * 0.55, px * 1.5 end

local REPORTS = {
  {
    id = "b1",
    page = "/museum/pond",
    message = "The pond door did not open when I walked into it. I waited a while and tried twice.",
    contact = "visitor@example.com",
    createdAt = "2026-11-28T10:00:00.000Z",
    resolvedAt = nil,
    context = {
      userAgent = "Mozilla/5.0 (iPhone)",
      inApp = "Instagram",
      viewport = "390x844",
      screen = "390x844",
      dpr = 2,
      touch = true,
      language = "en-GB",
      connection = "4g",
      online = false,
      referrer = "/museum",
      errors = { "TypeError: door is undefined", "at pond.script:210" },
    },
  },
  {
    id = "b2",
    page = "/museum/atelier",
    message = "A painting looked blurry.",
    contact = nil,
    createdAt = "2026-11-27T09:30:00.000Z",
    context = { viewport = "1280x720", dpr = 1, touch = false, connection = "wifi", online = true },
  },
}

local function view(over)
  local bugs = Bugs.new()
  bugs.reports = REPORTS
  bugs.open = 2
  local v = { view = "bugs", section = "bugs", bugs = bugs }
  for k, value in pairs(over or {}) do v[k] = value end
  return v
end

local function texts(L)
  local list = {}
  for _, op in ipairs(L.ops) do if op.k == "text" then list[#list + 1] = op.s end end
  return table.concat(list, "\n")
end

local function find_hit(L, id, data)
  for _, h in ipairs(L.hits) do
    if h.id == id and (data == nil or h.data == data) then return h end
  end
  return nil
end

local function find_shell_hit(L, id, data)
  for _, set in ipairs({ L.nav.hits, L.content.hits }) do
    for _, h in ipairs(set) do
      if h.id == id and (data == nil or h.data == data) then return h end
    end
  end
  return nil
end

test("bugs: the context summary is the web page's one line", function()
  eq(Bugs.context_summary(REPORTS[1].context),
    "Instagram in-app browser · viewport 390x844 · 2x · touch · 4g · offline")
  eq(Bugs.context_summary(REPORTS[2].context), "viewport 1280x720 · 1x · wifi")
  eq(Bugs.context_summary({}), "")
  eq(Bugs.context_summary(nil), "")
end)

test("bugs: the expanded context is ordered, booleans read yes/no and errors keep their lines", function()
  local lines = Bugs.context_lines(REPORTS[1].context)
  eq(lines[1], "Browser: Mozilla/5.0 (iPhone)")
  eq(lines[2], "In-app browser: Instagram")
  eq(lines[3], "Viewport: 390x844")
  eq(lines[5], "Pixel ratio: 2")
  eq(lines[6], "Touch: yes")
  eq(lines[7], "Language: en-GB")
  eq(lines[9], "Online: no")
  eq(lines[11], "Errors: TypeError: door is undefined\nat pond.script:210")
  local second = Bugs.context_lines(REPORTS[2].context)
  eq(second[3], "Touch: no")
  eq(second[4], "Connection: wifi")
  eq(second[5], "Online: yes")
end)

test("bugs: a 200 answer fills the tab, reports and open count; a bad row is dropped", function()
  local state = Bugs.received(Bugs.new(), 200, {
    resolved = false,
    open = 4,
    reports = { REPORTS[1], { id = 7, message = "no id" }, REPORTS[2] },
  })
  eq(state.loading, false)
  eq(state.resolved, false)
  eq(state.open, 4)
  eq(#state.reports, 2)
  eq(state.reports[1].id, "b1")
  eq(state.reports[1].page, "/museum/pond")
  eq(state.error, nil)
end)

test("bugs: an error or an unexpected shape keeps the tab and says why", function()
  local failed = Bugs.received(Bugs.new(), 500, { error = "The database is napping" })
  eq(failed.error, "The database is napping")
  local wrong = Bugs.received(Bugs.new(), 200, { nope = true })
  ok(wrong.error and wrong.error:find("shape", 1, true), "a shape error")
  local offline = Bugs.received(Bugs.new(), 0, nil)
  eq(offline.error, "Could not reach the reports.")
end)

test("bugs: taps map to tabs, details, resolve/reopen and retry", function()
  local a = Bugs.action({ id = "bugs_tab", data = "fixed" })
  eq(a.kind, "load"); eq(a.resolved, true)
  eq(Bugs.action({ id = "bugs_tab", data = "open" }).resolved, false)
  eq(Bugs.action({ id = "bugs_details", data = "b1" }).kind, "toggle")
  local r = Bugs.action({ id = "bugs_resolve", data = { id = "b1", resolved = true } })
  eq(r.kind, "resolve"); eq(r.id, "b1"); eq(r.resolved, true)
  eq(Bugs.action({ id = "bugs_retry" }).kind, "retry")
  eq(Bugs.action({ id = "section", data = "bugs" }), nil)
  eq(Bugs.action({ id = "bugs_resolve", enabled = false, data = { id = "b1" } }), nil)
end)

test("bugs: switching tab requests the fixed list and renders what comes back", function()
  local sent = {}
  local host = { bugs = Bugs.new(), dirty = false, net = { request = function(_, spec) sent[#sent + 1] = spec end } }
  local later = function(_, fn) return fn end
  local decoder = function() return { resolved = true, open = 1, reports = { REPORTS[2] } } end
  eq(Bugs.act(host, { id = "bugs_tab", data = "fixed" }, later, decoder), true)
  eq(#sent, 1)
  eq(sent[1].path, "api/studio/bugs?resolved=true")
  eq(sent[1].keep, true)
  sent[1].done({ status = 200, body = "decoded" })
  eq(host.bugs.resolved, true)
  eq(host.bugs.open, 1)
  eq(#host.bugs.reports, 1)
  eq(host.bugs.loading, false)
  eq(host.dirty, true)

  -- And back to open: a false tab value must not fall back to the previous true.
  sent = {}
  Bugs.act(host, { id = "bugs_tab", data = "open" }, later, decoder)
  eq(#sent, 1)
  eq(sent[1].path, "api/studio/bugs")
  eq(host.bugs.resolved, false)
end)

test("bugs: resolve posts the boolean, says so and reloads the same tab", function()
  local sent = {}
  local host = { bugs = Bugs.new(), dirty = false, net = { request = function(_, spec) sent[#sent + 1] = spec end } }
  host.bugs.reports = { REPORTS[1] }
  local later = function(_, fn) return fn end
  local decoder = function() return { resolved = false, open = 1, reports = { REPORTS[2] } } end
  Bugs.act(host, { id = "bugs_resolve", data = { id = "b1", resolved = true } }, later, decoder)
  eq(#sent, 1)
  eq(sent[1].method, "POST")
  eq(sent[1].path, "api/studio/bugs/b1/resolved")
  ok(sent[1].body:find('"resolved":true', 1, true), "the POST body")
  sent[1].done({ status = 200, body = "" })
  eq(host.bugs.notice, "Marked fixed")
  eq(host.bugs.notice_bad, false)
  eq(#sent, 2)
  eq(sent[2].path, "api/studio/bugs")
  sent[2].done({ status = 200, body = "decoded" })
  eq(host.bugs.reports[1].id, "b2")
end)

test("bugs: a failed resolve keeps the row and shows the server's reason", function()
  local sent = {}
  local host = { bugs = Bugs.new(), dirty = false, net = { request = function(_, spec) sent[#sent + 1] = spec end } }
  host.bugs.reports = { REPORTS[1] }
  local later = function(_, fn) return fn end
  Bugs.act(host, { id = "bugs_resolve", data = { id = "b1", resolved = true } }, later)
  sent[1].done({ status = 500, body = { error = "Could not save that" } })
  eq(host.bugs.busy, nil)
  eq(host.bugs.error, "Could not save that")
  eq(#sent, 1)
end)

test("bugs: desktop layout has the heading, tabs, both reports' actions and their details", function()
  local v = view()
  v.bugs.expanded.b1 = true
  local L = Bugs.layout(v, 1366, 768, measure, { x = 240, y = 0, w = 1126, h = 768 }, Studio)
  local body = texts(L)
  ok(body:find("Bug reports", 1, true), "heading")
  ok(body:find("Problems visitors have reported, newest first.", 1, true), "lead")
  ok(body:find("Open 2", 1, true), "open tab count")
  ok(body:find("Fixed", 1, true), "fixed tab")
  ok(body:find("The pond door did not open", 1, true), "first report")
  ok(body:find("Instagram in-app browser", 1, true), "context summary")
  ok(body:find("Browser: Mozilla/5.0 (iPhone)", 1, true), "expanded context")
  ok(body:find("Mark fixed", 1, true), "resolve button")
  ok(body:find("Hide details", 1, true), "details toggle")
  local fixed = find_hit(L, "bugs_tab", "fixed")
  ok(fixed, "fixed tab hit")
  local resolve = find_hit(L, "bugs_resolve")
  ok(resolve and resolve.data.id == "b1" and resolve.data.resolved == true, "resolve hit")
  local details = find_hit(L, "bugs_details", "b1")
  ok(details, "details hit")
  ok(L.content > 500, "the list needs a scroller")
  eq(L.clip.x, 240)
end)

test("bugs: the fixed tab reads Reopen and the empty copy changes", function()
  local v = view({ bugs = Bugs.new() })
  v.bugs.resolved = true
  local L = Bugs.layout(v, 1366, 768, measure, { x = 240, y = 0, w = 1126, h = 768 }, Studio)
  ok(texts(L):find("Nothing marked fixed yet.", 1, true), "fixed empty copy")
  ok(texts(L):find("Reports marked fixed, newest first.", 1, true), "fixed lead")
  local open = view()
  open.bugs.resolved = true
  local L2 = Bugs.layout(open, 1366, 768, measure, { x = 240, y = 0, w = 1126, h = 768 }, Studio)
  ok(texts(L2):find("Reopen", 1, true), "reopen button")
end)

test("bugs: phone layout keeps the cards and both buttons inside 390 px", function()
  local L = Bugs.layout(view(), 390, 844, measure, { x = 0, y = 102, w = 390, h = 742 }, Studio)
  local body = texts(L)
  ok(body:find("Bug reports", 1, true), "heading")
  ok(body:find("Problems visitors have reported", 1, true), "lead wraps")
  local resolve = find_hit(L, "bugs_resolve")
  ok(resolve, "resolve hit")
  ok(resolve.r.x >= 16 and resolve.r.x + resolve.r.w <= 374, "resolve stays on the card")
  local details = find_hit(L, "bugs_details", "b1")
  ok(details and details.r.x + details.r.w <= 374, "details stays on the card")
  ok(L.content > 500, "the reports fill the section")
end)

test("bugs: the shell keeps its sign-in nav, not the signed-out Back to the hall row", function()
  local wide = Studio.layout(view(), 1366, 768, measure)
  ok(find_shell_hit(wide, "section", "hang"), "desktop sections stay")
  ok(find_shell_hit(wide, "sign_out"), "desktop sign-out stays")
  eq(find_shell_hit(wide, "close"), nil, "no signed-out Back to the hall")
  local phone = Studio.layout(view(), 390, 844, measure)
  ok(phone.nav.clip, "the phone nav scroller is there")
  ok(find_shell_hit(phone, "section", "overview"), "the phone pills stay")
end)

test("bugs: the details test command expands the first report only", function()
  local host = { bugs = view().bugs }
  eq(Bugs.command(host, "bugs_details"), true)
  eq(host.bugs.expanded.b1, true)
  eq(host.bugs.expanded.b2, nil)
  eq(Bugs.command(host, "publish"), false)
end)

test("SA-16: the bug reports have a complete, stable Tab order", function()
  local Focus = require "lua.studio_focus"
  for _, size in ipairs({ { 1366, 768 }, { 390, 844 } }) do
    eq(table.concat(Focus.audit(Studio.layout(view(), size[1], size[2], measure), "bugs"), "; "), "", "bugs " .. size[1])
  end
end)

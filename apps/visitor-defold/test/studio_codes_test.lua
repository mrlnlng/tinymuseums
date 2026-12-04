-- The QR codes tab of Paintings (SA-08, lua/studio_codes.lua): the create/revoke/copy requests,
-- the answer handling, and the desktop/phone layout. The shell dispatch is covered here too, so the
-- nav's Paintings entry really opens this view rather than the coming-soon panel.
package.path = "./?.lua;" .. package.path
local Codes = require "lua.studio_codes"
local Studio = require "lua.studio"

local function measure(_font, s, px) return #tostring(s or "") * px * 0.55, px * 1.5 end

local function state_with(codes)
  local state = Codes.new()
  state.baseUrl = "https://museum.example"
  state.codes = codes or {}
  state.loaded = true
  return state
end

local function view_with(codes)
  return { view = "codes", section = "paintings", codes = state_with(codes) }
end

local function find_hit(L, id, data)
  local sets = L.nav and { L.nav.hits, L.content.hits } or { L.hits }
  for _, set in ipairs(sets) do
    for _, h in ipairs(set) do
      if h.id == id and (data == nil or h.data == data) then return h end
    end
  end
  return nil
end

local function texts(L)
  local list = {}
  if L.nav then
    for _, op in ipairs(L.nav.ops) do if op.k == "text" then list[#list + 1] = op.s end end
    for _, op in ipairs(L.content.ops) do if op.k == "text" then list[#list + 1] = op.s end end
  else
    for _, op in ipairs(L.ops) do if op.k == "text" then list[#list + 1] = op.s end end
  end
  return table.concat(list, "\n")
end

local CODES = {
  { token = "abc123", placement = "café poster", scans = 7, link = "https://museum.example/q/abc123" },
  { token = "xyz789", placement = "business card", scans = 0, link = "https://museum.example/q/xyz789" },
}

test("codes: the new state is an empty, unloaded table", function()
  local s = Codes.new()
  eq(s.tab, "codes")
  eq(#s.codes, 0)
  eq(s.loaded, false)
  eq(s.placement, "")
  ok(Codes.FIELDS[1] and Codes.FIELDS[1].id == "placement")
end)

test("codes: create trims the placement, and an empty one never reaches the server", function()
  local s = state_with(CODES)
  s.placement = "  café poster  "
  local req = Codes.request(s, { id = "codes_create" })
  eq(req.kind, "create")
  eq(req.method, "POST")
  eq(req.path, "api/studio/codes")
  eq(req.body.placement, "café poster")

  s.placement = "   "
  local none, err = Codes.request(s, { id = "codes_create" })
  eq(none, nil)
  eq(err, "Give the code a place")
end)

test("codes: revoke and copy name the row's token, copy keeps the server's link", function()
  local s = state_with(CODES)
  local rev = Codes.request(s, { id = "codes_revoke", data = "abc123" })
  eq(rev.method, "DELETE")
  eq(rev.path, "api/studio/codes/abc123")
  eq(rev.token, "abc123")
  eq(s.pending_token, "abc123")

  local copy = Codes.request(s, { id = "codes_copy", data = "xyz789" })
  eq(copy.kind, "copy")
  eq(copy.link, "https://museum.example/q/xyz789")

  local retry = Codes.request(s, { id = "codes_retry" })
  eq(retry.kind, "load")
  eq(retry.path, "api/studio/codes")
end)

test("codes: a copy row without a link still builds one from the base URL and token", function()
  local s = state_with({ { token = "t1", placement = "card", scans = 0 } })
  eq(Codes.request(s, { id = "codes_copy", data = "t1" }).link, "https://museum.example/q/t1")
end)

test("codes: loading keeps the live rows and the base URL, and a failure asks to try again", function()
  local s = Codes.new()
  Codes.receive(s, "load", 200, { baseUrl = "https://museum.example", codes = CODES })
  eq(#s.codes, 2)
  eq(s.baseUrl, "https://museum.example")
  eq(s.loaded, true)
  eq(s.error, nil)

  local failed = Codes.new()
  Codes.receive(failed, "load", 500, nil)
  eq(failed.error, "Could not load your codes.")
  eq(failed.loading, false)
end)

test("codes: a created code clears the field; a duplicate or a refused session is shown", function()
  local s = state_with(CODES)
  s.busy, s.placement = true, "café poster"
  Codes.receive(s, "create", 201, { ok = true, token = "new" })
  eq(s.busy, false)
  eq(s.placement, "")
  eq(s.notice, "Code ready — the link is below.")
  eq(s.notice_bad, false)

  local duplicate = state_with(CODES)
  duplicate.busy = true
  Codes.receive(duplicate, "create", 409, { error = "You already have a code for that placement" })
  eq(duplicate.notice, "You already have a code for that placement")
  eq(duplicate.notice_bad, true)

  local empty = state_with(CODES)
  Codes.receive(empty, "create", 400, { error = "Give the code a place" })
  eq(empty.notice, "Give the code a place")
end)

test("codes: a revoked row leaves the table and a copy says so", function()
  local s = state_with(CODES)
  s.busy = true
  Codes.request(s, { id = "codes_revoke", data = "abc123" })
  Codes.receive(s, "revoke", 200, { ok = true })
  eq(#s.codes, 1)
  eq(s.codes[1].token, "xyz789")
  eq(s.notice, "Code removed.")
  eq(s.notice_bad, false)

  Codes.copied(s, "xyz789", false)
  eq(s.copied, "xyz789")
  eq(s.notice, "Link copied.")
end)

test("codes: the HTML5 copy helper writes the row's link and leaves the outcome on the page", function()
  local js = Codes.copy_js("https://museum.example/q/abc123")
  ok(js:find("navigator.clipboard.writeText", 1, true), "clipboard")
  ok(js:find("https://museum.example/q/abc123", 1, true), "the link")
  ok(js:find("__tmStudioCopy", 1, true), "the result the lab watches")
end)

test("codes desktop: the web table with a make-a-code form and a real placement field", function()
  local L = Codes.layout(view_with(CODES), 1366, 768, measure, { x = 240, y = 0, w = 1126, h = 768 }, Codes.C)
  local body = texts(L)
  ok(body:find("Paintings", 1, true), "the section heading")
  ok(body:find("QR codes", 1, true), "the tab")
  ok(body:find("Codes", 1, true), "the card")
  ok(body:find("Where is this one going?", 1, true), "the field label")
  ok(body:find("Make a code", 1, true), "the create button")
  ok(body:find("Placement", 1, true), "the table header")
  ok(body:find("Link", 1, true), "the link column")
  ok(body:find("Scans", 1, true), "the scans column")
  ok(body:find("café poster", 1, true), "a row's placement")
  ok(body:find("https://museum.example/q/abc123", 1, true), "a row's link")
  ok(body:find("7", 1, true), "a row's scans")
  ok(body:find("Copy link", 1, true), "copy")
  ok(body:find("Remove", 1, true), "revoke")
  ok(L.fields.placement and L.fields.placement.w > 100, "the placement input box")
  ok(find_hit(L, "codes_tab", "paintings"), "the Library tab goes back to the painting library")
  ok(find_hit(L, "codes_tab", "codes"), "the QR codes tab")
  ok(find_hit(L, "codes_create"), "Make a code")
  ok(find_hit(L, "codes_copy", "abc123"), "Copy link")
  ok(find_hit(L, "codes_revoke", "xyz789"), "Remove")
  ok(L.content > 0, "a content height")
end)

test("codes desktop: every card and button stays inside the content column", function()
  local L = Codes.layout(view_with(CODES), 1366, 768, measure, { x = 240, y = 0, w = 1126, h = 768 }, Codes.C)
  local right = 240 + 1126
  for _, op in ipairs(L.ops) do
    if op.k == "box" then
      ok(op.r.x >= 240 - 2, "a box starts inside the content")
      ok(op.r.x + op.r.w <= right + 2, "a box ends inside the content: " .. op.r.x .. "+" .. op.r.w)
    end
  end
  for _, h in ipairs(L.hits) do
    ok(h.r.x >= 240 and h.r.x + h.r.w <= right, "a hit stays inside the content")
  end
end)

test("codes phone: the table becomes stacked cards that fit 390 px", function()
  local L = Codes.layout(view_with(CODES), 390, 844, measure, { x = 0, y = 102, w = 390, h = 742 }, Codes.C)
  local body = texts(L)
  ok(body:find("QR codes", 1, true), "the tab")
  ok(body:find("café poster", 1, true), "a stacked placement")
  ok(body:find("7 scans", 1, true), "the scans label")
  ok(body:find("Placement") == nil, "the desktop table header is not on a phone")
  ok(find_hit(L, "codes_copy", "abc123"), "Copy link")
  ok(find_hit(L, "codes_revoke", "abc123"), "Remove")
  ok(L.fields.placement, "the placement input")
  for _, op in ipairs(L.ops) do
    if op.k == "box" then
      ok(op.r.x >= -2, "a box starts inside the screen")
      ok(op.r.x + op.r.w <= 392, "a box ends inside the screen: " .. op.r.x .. "+" .. op.r.w)
    end
  end
  for _, h in ipairs(L.hits) do
    ok(h.r.x >= 0 and h.r.x + h.r.w <= 390, "a hit stays on the screen")
  end
  ok(L.content > 742, "the phone view scrolls")
end)

test("codes: long placements and links wrap instead of running out of the card", function()
  local long = {
    { token = "abcdefghijklmnop", placement = "the little poster by the café door with the handwritten price",
      scans = 12, link = "https://museum.example/q/abcdefghijklmnop" },
  }
  local wide = Codes.layout(view_with(long), 800, 768, measure, { x = 240, y = 0, w = 560, h = 768 }, Codes.C)
  local phone = Codes.layout(view_with(long), 390, 844, measure, { x = 0, y = 102, w = 390, h = 742 }, Codes.C)
  for _, L in ipairs({ wide, phone }) do
    for _, op in ipairs(L.ops) do
      if op.k == "box" then
        ok(op.r.x + op.r.w <= L.clip.x + L.clip.w + 2, "a wrapped row stays inside")
      end
    end
    ok(L.content > 0, "the long row still paints")
  end
  ok(texts(phone):find("abcdefghijklmnop", 1, true), "the link is still shown")
end)

test("codes: an empty table, a loading answer and a failed load each have their own state", function()
  local empty = Codes.layout(view_with({}), 390, 844, measure, { x = 0, y = 102, w = 390, h = 742 }, Codes.C)
  ok(texts(empty):find("No codes yet.", 1, true), "empty")
  eq(find_hit(empty, "codes_copy"), nil, "nothing to copy")

  local loading = view_with({})
  loading.codes.loaded, loading.codes.loading = false, true
  local L = Codes.layout(loading, 390, 844, measure, { x = 0, y = 102, w = 390, h = 742 }, Codes.C)
  ok(texts(L):find("Loading your codes", 1, true), "loading")

  local failed = view_with({})
  failed.codes.error = "Could not load your codes."
  local F = Codes.layout(failed, 390, 844, measure, { x = 0, y = 102, w = 390, h = 742 }, Codes.C)
  ok(texts(F):find("Could not load your codes.", 1, true), "the error")
  ok(find_hit(F, "codes_retry"), "Try again")
end)

test("the shell: Paintings opens the codes tab and the sidebar stays available", function()
  local L = Studio.layout(view_with(CODES), 1366, 768, measure)
  eq(L.wide, true)
  ok(texts(L):find("Paintings", 1, true), "the view")
  ok(texts(L):find("QR codes", 1, true), "the tab")
  ok(find_hit(L, "codes_create"), "the create action")
  local nav = {}
  for _, h in ipairs(L.nav.hits) do if h.id == "section" then nav[h.data] = true end end
  ok(nav.overview and nav.paintings and nav.performance, "the signed-in sidebar keeps every section")
  local hit = find_hit(L, "codes_copy", "abc123")
  ok(Studio.hit_at(L, hit.r.x + 2, hit.r.y + 2, 0, 0), "a codes hit is reachable through the shell")
end)

test("SA-16: the QR codes tab has a complete, stable Tab order with its labelled field", function()
  local Focus = require "lua.studio_focus"
  for _, size in ipairs({ { 1366, 768 }, { 390, 844 } }) do
    for _, codes in ipairs({ CODES, {} }) do
      eq(table.concat(Focus.audit(Studio.layout(view_with(codes), size[1], size[2], measure), "codes"), "; "), "", "codes " .. size[1])
    end
  end
end)

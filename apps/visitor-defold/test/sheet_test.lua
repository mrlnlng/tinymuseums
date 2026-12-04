-- lua/sheet.lua, lua/account_flow.lua, lua/bug_report.lua: the cards land where the web's do (boxes from
-- getBoundingClientRect at 390x844, tools/measure-sheets.mjs), and each button does what the web's does.
local Sheet = require "lua.sheet"
local Flow = require "lua.account_flow"
local Bug = require "lua.bug_report"

local function box(r, x, y, w, h)
  for k, v in pairs({ x = x, y = y, w = w, h = h }) do ok(math.abs(r[k] - v) < 0.6, ("%s %s ~= %s"):format(k, r[k], v)) end
end

local function widths(items, w)
  for _, it in ipairs(items) do
    if it.kind == "actions" then it.widths = {}; for i in ipairs(it.buttons) do it.widths[i] = w end end
    if it.items then widths(it.items, w) end
  end
  return items
end

test("sheet: the bug report card matches the web's", function()
  local items = widths(Bug.items(Bug.new()), 50)
  items[4].lines = 2
  local card = Sheet.layout(items, 390, 0)
  box(card, 16, 56, 358, 334.8)
  box(items[1].box, 36, 78, 318, 23.1)
  box(items[2].box, 36, 113.1, 318, 104)
  box(items[3].box, 36, 229.1, 318, 44)
  box(items[4].box, 36, 285.1, 318, 33.8)
  box(items[5].box, 36, 330.8, 318, 42)
end)

test("sheet: a web guest's sign-in card and its Walk alone switch match the web's", function()
  local s = Flow.new(false, "sign-in", 3398) -- Mossy Duckling
  Flow.set_member(s, { member = nil })
  local items = widths(Flow.items(s), 50)
  eq(items[2].kind, "note_name"); eq(items[2].name, "Mossy Duckling")
  eq(items[2].prefix .. items[2].name .. items[2].suffix, "In the museum you're Mossy Duckling. With an account you can choose your own name.")
  items[2].lines = 2
  eq(items[3].kind, "walk"); eq(items[3].alone, false)
  items[#items].width = 160
  local card = Sheet.layout(items, 390, 0)
  box(items[4].box, 36, 238.8, 318, 44)
  box(items[5].box, 36, 294.8, 318, 44)
  box(items[6].box, 36, 350.8, 318, 42)
  box(items[7].box, 107, 404.8, 176, 20)
  box(card, 16, 56, 358, 390.8)
  eq(Flow.act(s, "walk_alone").alone, true); eq(s.walk_alone, true)
  eq(Flow.items(s)[3].alone, true)
end)

test("sheet: a sentence with a bold name wraps by words across the faces, as a <p> with <strong>", function()
  local width = function(font, text) return #text * (font == "bold" and 2 or 1) end
  local lines = Sheet.wrap_runs({ { text = "In the museum you're ", font = "body" }, { text = "Mossy Duckling", font = "bold" },
    { text = ". With an account", font = "body" } }, 40, width)
  eq(#lines, 2)
  eq(lines[1].segs[1].text, "In the museum you're"); eq(lines[1].segs[2].text, " Mossy"); eq(lines[1].segs[2].x, 20); eq(lines[1].w, 32)
  eq(lines[2].segs[1].text, "Duckling"); eq(lines[2].segs[1].font, "bold"); eq(lines[2].segs[1].x, 0)
  eq(lines[2].segs[2].text, ". With an account"); eq(lines[2].segs[2].x, 16); eq(lines[2].w, 33)
end)

test("sheet: the member's menu, name, password and delete cards match the web's", function()
  local s = Flow.new(false, "sign-in", 3398)
  Flow.set_member(s, { member = { id = "m1", email = "visitor@example.com" } })
  Flow.answer(s, "name_read", 200, { name = "Mossy Duckling", chosen = false })
  s.balance = 7
  local items = widths(Flow.items(s), 50)
  local card = Sheet.layout(items, 390, 0)
  box(items[2].box, 36, 113.1, 318, 18)
  box(items[3].box, 36, 143.1, 318, 20)
  eq(items[4].kind, "note_name"); eq(items[4].name, "Mossy Duckling")
  box(items[4].box, 36, 175.1, 318, 16.9)
  eq(items[5].kind, "walk")
  local stack = items[6]
  box(stack.items[2].box, 36, 333.9, 318, 42)
  box(stack.items[4].box, 36, 433.9, 318, 42)
  box(stack.items[5].box, 36, 483.9, 318, 42)
  ok(math.abs(stack.items[6].box.y - 534) < 0.6)
  box(card, 16, 56, 358, 516)
  eq(stack.items[3].button.action, "export")

  Flow.act(s, "view_name")
  eq(s.fields.name.text, "Mossy Duckling")
  items = widths(Flow.items(s), 50)
  items[5].items[3].width = 117
  card = Sheet.layout(items, 390, 0)
  box(items[5].items[1].box, 36, 204, 318, 44)
  box(items[5].items[2].box, 36, 248, 318, 16.9)
  ok(math.abs(items[5].items[3].box.y - 264.8) < 0.6)
  box(items[5].items[4].box, 36, 288.8, 318, 42)
  box(card, 16, 56, 358, 292.8)

  Flow.act(s, "view_password")
  items = widths(Flow.items(s), 50)
  card = Sheet.layout(items, 390, 0)
  box(items[5].items[2].box, 36, 248, 318, 44)
  box(card, 16, 56, 358, 296)

  Flow.act(s, "view_delete")
  items = widths(Flow.items(s), 50)
  items[5].items[1].lines = 2
  card = Sheet.layout(items, 390, 0)
  box(items[5].items[2].box, 36, 237.7, 318, 44)
  box(card, 16, 56, 358, 285.7)
end)

test("sheet: fields take typed text up to their limit, character by character", function()
  eq(Sheet.type("ab", "c\n\t", nil), "abc")
  eq(Sheet.type("ab", "cdé", 4), "abcd")
  eq(Sheet.type("abc", "é😀x", 5), "abcé😀")
  eq(Sheet.backspace("abé"), "ab")
  eq(Sheet.backspace("a😀"), "a")
  eq(Sheet.backspace(""), "")
  local text, placeholder = Sheet.shown({ text = "", placeholder = "Email" })
  eq(text, "Email"); eq(placeholder, true)
  eq(Sheet.shown({ text = "pé1", secret = true }), "\226\128\162\226\128\162\226\128\162")
end)

test("account: a web guest signs in and up against the cookie routes, with the web's errors", function()
  local s = Flow.new(false)
  Flow.set_member(s, { member = nil })
  s.fields.email.text, s.fields.password.text = 'a"b@c.d', "pw"
  local r = Flow.act(s, "submit")
  eq(r.kind, "sign_in"); eq(r.request.path, "api/me/sign-in")
  eq(r.request.body, '{"email":"a\\"b@c.d","password":"pw"}')
  ok(Flow.act(s, "submit") == nil, "busy: one request at a time")
  eq(Flow.answer(s, "sign_in", 400, { error = "bad_credentials" }), "error")
  eq(s.error, Flow.SIGN_IN_FAILED)
  Flow.act(s, "switch_mode")
  ok(s.error == nil); eq(s.mode, "create")
  r = Flow.act(s, "submit")
  eq(r.request.path, "api/me/sign-up")
  Flow.answer(s, "sign_up", 400, { error = "email_taken" }); eq(s.error, Flow.EMAIL_TAKEN)
  Flow.act(s, "submit"); Flow.answer(s, "sign_up", 400, { error = "invalid" }); eq(s.error, Flow.SIGN_UP_INVALID)
  Flow.act(s, "submit"); eq(Flow.answer(s, "sign_up", 0, nil), "error"); eq(s.error, Flow.FAILED)
  Flow.act(s, "submit"); eq(Flow.answer(s, "sign_up", 200, { id = "m" }), "member_changed")
  eq(s.fields.password.text, "")
end)

test("account: an installed app's guest goes to the browser for both, and its member signs out through the app", function()
  local s = Flow.new(true)
  Flow.set_member(s, { member = nil })
  for _, it in ipairs(Flow.items(s)) do ok(it.kind ~= "input", "no fields: the browser asks for them") end
  eq(Flow.act(s, "submit").browser, "sign-in")
  Flow.act(s, "switch_mode")
  eq(Flow.act(s, "submit").browser, "create")
  Flow.set_member(s, { member = { id = "m1", email = "" } })
  eq(Flow.act(s, "sign_out").sign_out, true)
end)

test("account: a member changes name, password and deletes the account, as the web's sheet does", function()
  local s = Flow.new(false, "sign-in", 7)
  Flow.set_member(s, { member = { id = "m1", email = "v@x.y" } })
  eq(Flow.name_read_body(s), '{"device":7}')
  Flow.answer(s, "name_read", 200, { name = "Rosy Teacup" })
  Flow.act(s, "view_name")
  s.fields.name.text = "Bo"
  local r = Flow.act(s, "submit")
  eq(r.request.method, "PUT"); eq(r.request.body, '{"name":"Bo"}')
  Flow.answer(s, "name", 400, { error = "reserved" }); eq(s.error, Flow.NAME_ERRORS.reserved); eq(s.view, "name")
  r = Flow.act(s, "reroll", 1234); eq(r.request.body, '{"seed":1234}')
  eq(Flow.answer(s, "name", 200, { name = "Tiny Easel", chosen = false }), "confirm")
  eq(s.view, "menu"); eq(s.notice, "Name saved."); eq(s.name, "Tiny Easel")

  Flow.act(s, "view_password")
  s.fields.current.text, s.fields.next.text = "old", "short"
  r = Flow.act(s, "submit"); eq(r.request.body, '{"current":"old","next":"short"}')
  Flow.answer(s, "password", 400, { error = "invalid" }); eq(s.error, Flow.PASSWORD_FAILED)
  Flow.act(s, "submit"); Flow.answer(s, "password", 204, nil)
  eq(s.notice, "Password changed."); eq(s.fields.next.text, "")

  Flow.act(s, "view_delete")
  s.fields.delete.text = "nope"
  r = Flow.act(s, "submit"); eq(r.request.path, "api/me/delete")
  Flow.answer(s, "delete", 400, { error = "bad_credentials" }); eq(s.error, Flow.DELETE_FAILED)
  Flow.act(s, "submit"); eq(Flow.answer(s, "delete", 204, nil), "member_changed")
  Flow.set_member(s, { member = nil })
  eq(s.view, "menu"); eq(s.mode, "sign-in"); ok(s.member == nil)
  eq(Flow.items(s)[1].text, "Sign in")
end)

test("account: the unsaved-changes warning guards sign-out and delete", function()
  local s = Flow.new(false, "sign-in", 3398)
  Flow.set_member(s, { member = { id = "m1", email = "v@x.y" } })
  Flow.answer(s, "name_read", 200, { name = "Mossy" })
  Flow.set_pending(s, 2)
  eq(Flow.act(s, "sign_out"), nil)
  eq(s.pending.kind, "sign_out")
  local items = Flow.items(s)
  eq(items[1].text, "Not saved yet")
  eq(items[2].kind, "note")
  ok(items[2].text:find("haven't reached the server", 1, true))
  eq(items[3].buttons[1].label, "Cancel"); eq(items[3].buttons[2].label, "Continue anyway")
  Flow.act(s, "cancel_pending"); ok(s.pending == nil)
  eq(Flow.items(s)[2].kind, "email")
  Flow.act(s, "sign_out"); eq(s.pending.kind, "sign_out")
  local r = Flow.act(s, "continue_pending")
  eq(r.kind, "sign_out"); eq(r.request.path, "api/me/sign-out")
  Flow.answer(s, "sign_out", 200, nil)
  Flow.set_pending(s, 1)
  Flow.act(s, "view_delete")
  s.fields.delete.text = "pw"
  eq(Flow.act(s, "submit"), nil)
  eq(s.pending.kind, "delete")
  r = Flow.act(s, "continue_pending")
  eq(r.kind, "delete"); eq(r.request.path, "api/me/delete"); eq(r.request.body, '{"password":"pw"}')
end)

test("account: Export my data reads GET /api/me/export", function()
  local s = Flow.new(false, "sign-in", 3398)
  Flow.set_member(s, { member = { id = "m1", email = "v@x.y" } })
  local r = Flow.act(s, "export")
  eq(r.kind, "export"); eq(r.request.method, "GET"); eq(r.request.path, "api/me/export")
  eq(Flow.answer(s, "export", 200, nil), "confirm")
  Flow.act(s, "export"); eq(Flow.answer(s, "export", 0, nil), "error"); eq(s.error, Flow.FAILED)
end)

test("account: the house's sign-in notice opens the sign-in card", function()
  local s = Flow.new(false, "sign-in", 3398, false, true)
  Flow.set_member(s, { member = nil })
  local items = Flow.items(s)
  eq(items[1].text, "Sign in to get your own room")
  eq(items[2].kind, "note")
  ok(items[2].text:match("cozy corner"))
  eq(items[3].buttons[1].label, "Open account"); eq(items[3].buttons[1].action, "open_account")
  eq(items[4].text, "Back to the museum"); eq(items[4].action, "close")
  eq(Flow.act(s, "open_account"), nil)
  eq(s.home, false)
  eq(Flow.items(s)[1].text, "Sign in")
end)

test("account: names from a seed match core's", function()
  eq(Flow.name_from_seed(0), "Velvet Easel")
  eq(Flow.name_from_seed(3398), "Mossy Duckling")
  eq(Flow.name_from_seed(2147483647), "Petite Daisy")
end)

test("bug report: Send waits for a message, and the body keeps only core's context keys", function()
  Bug.reset_errors()
  local s = Bug.new()
  ok(Bug.act(s, "submit") == nil)
  ok(Bug.items(s)[5].buttons[2].disabled)
  s.fields.message.text = "The door\nwon't open"
  s.fields.contact.text = "@me"
  for i = 1, 12 do Bug.remember("10:00:0" .. (i % 10), "err " .. i) end
  eq(#Bug.errors(), 10); eq(Bug.errors()[1], "10:00:03 err 3")
  local r = Bug.act(s, "submit")
  eq(r.request.path, "api/bugs"); eq(s.status, "sending")
  eq(Bug.items(s)[5].buttons[2].label, "Sending\226\128\166")
  local body = Bug.body(s, "/museum", { userAgent = "UA", viewport = "390x844", dpr = 3, touch = true, other = "x", errors = { "a" } })
  eq(body, '{"message":"The door\\nwon\'t open","contact":"@me","page":"/museum","context":{"userAgent":"UA","viewport":"390x844","dpr":3,"touch":true,"errors":["a"]}}')
  Bug.answer(s, 429, { error = "Thanks — we have plenty from you for now. Try again a little later." })
  eq(s.status, "editing"); eq(s.error, "Thanks — we have plenty from you for now. Try again a little later.")
  Bug.act(s, "submit")
  Bug.answer(s, 0, nil); eq(s.error, Bug.SEND_FAILED)
  Bug.act(s, "submit"); eq(Bug.answer(s, 204, nil), "confirm")
  eq(Bug.items(s)[1].text, "Thank you!")
end)

test("help guide: the booth drops in on motion's spring (bounce 0.18, 0.5 s)", function()
  local Help = require "lua.help_guide"
  eq(Help.spring(0), 0); eq(Help.spring(0.5), 1)
  local peak = 0
  for i = 1, 50 do peak = math.max(peak, Help.spring(i / 100)) end
  ok(peak > 1 and peak < 1.03, "a small overshoot " .. peak)
  ok(Help.spring(0.1) > 0.4, "most of the way in a tenth of a second")
end)

test("help guide: on a 390x844 phone the booth stands where the web's does", function()
  local Help = require "lua.help_guide"
  -- The web wrapped the tips into 3, 3 and 2 lines at 18.564 px over 294.9 px.
  local wraps = { 3, 3, 2 }
  local i = 0
  local L = Help.layout(390, 844, Help.POINTER_STEPS, function() i = i + 1; return wraps[(i - 1) % 3 + 1] end)
  eq(L.scale, 1)
  local b = L.booth
  box({ x = L.x, y = L.y, w = b.w, h = b.h }, -78, 0, 546, 878.7)
  ok(math.abs(b.font - 18.564) < 0.01)
  ok(math.abs(b.middle.y - 323.2) < 0.6); ok(math.abs(b.middle.h - 363.1) < 0.6); ok(math.abs(b.counter.h - 192.4) < 0.6)
  local tops = { 361.4, 455.1, 548.8 }
  for k, s in ipairs(b.steps) do
    ok(math.abs(s.y - tops[k]) < 0.6, ("step %d at %s"):format(k, s.y))
    ok(math.abs(s.marker_x + L.x - 64) < 0.6)
  end
  ok(math.abs(b.report.y - 628.1) < 0.6)
  -- A short screen scales the booth down until it fits, its counter cropped by a quarter; past 0.75 it
  -- stays at 0.75 and overflows, as the web's does.
  for _, h in ipairs({ 720, 700, 640 }) do
    local short = Help.layout(390, h, Help.TOUCH_STEPS, function() return 3 end)
    local fits = (short.booth.h - short.booth.counter.h * 0.75) * short.scale <= h
    ok(short.scale < 1 and short.scale >= 0.75 - 1e-9)
    ok(fits or math.abs(short.scale - 0.75) < 1e-9, ("%d: scale %s"):format(h, short.scale))
  end
  -- A sideways phone (390-430 tall) uses a height-derived column, so the booth keeps the computer's
  -- share of the screen instead of the full landscape width (the S1 help sign filled the phone).
  for _, h in ipairs({ 390, 430 }) do
    local w = Help.landscape_width(h)
    ok(w < 300, ("%d: column %s is under the landscape width"):format(h, w))
    local L = Help.layout(w, h, Help.TOUCH_STEPS, function() return 3 end)
    local drawn = L.booth.w * L.scale
    ok(drawn >= 250 and drawn < 0.45 * 900, ("%d: booth %s is a card, not the screen"):format(h, drawn))
    ok(L.scale >= Help.MIN_SCALE - 1e-9, ("%d: text keeps the web's minimum scale"):format(h))
  end
end)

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

test("sheet: account cards take the spec's widths and centre on every screen", function()
  eq(Sheet.account_width(390), 342)
  eq(Sheet.account_width(360), 312)
  eq(Sheet.account_width(768), 400)
  eq(Sheet.account_width(1366), 400)
  eq(Sheet.account_inner(390), 294)
  local items = {
    { kind = "title", text = "Keep your museum", h = 33, fixed = true },
    { kind = "note", h = 69 },
    { kind = "stack", gap = 12, items = { { kind = "button" }, { kind = "button" } } },
    { kind = "link", h = 22 },
  }
  local card = Sheet.layout_account(items, 390, 0, 844, { peek = true, buttons = true })
  eq(card.w, 342); eq(card.x, 24)
  eq(card.y, 188); eq(card.h, 378)
  eq(items[1].box.y, 188 + 64)
  eq(card.body_top, items[2].box.y)
  eq(items[3].items[1].box.h, 52)
  eq(items[3].items[2].box.y, items[3].items[1].box.y + 52 + 12)
  -- 64 px of card above the title when there is a round button, 44 under a peek, 30 plain.
  local plain = { { kind = "title", h = 33, fixed = true }, { kind = "note", h = 40 } }
  eq(Sheet.layout_account(plain, 390, 0, 844, { peek = true }).body_top, Sheet.layout_account(plain, 390, 0, 844, { peek = true }).y + 44 + 33 + 16)
  plain = { { kind = "title", h = 33, fixed = true }, { kind = "note", h = 40 } }
  eq(Sheet.layout_account(plain, 390, 0, 844, {}).body_top, Sheet.layout_account(plain, 390, 0, 844, {}).y + 30 + 33 + 16)
end)

test("sheet: a sideways phone's account card fills the stage and spare height becomes group spacing", function()
  local items = {
    { kind = "title", h = 33, fixed = true },
    { kind = "note", h = 40 },
    { kind = "field", h = 74 },
    { kind = "button" },
  }
  local card = Sheet.layout_account(items, 1024, 0, 576, { peek = true, full_height = true })
  eq(card.x, 312); eq(card.w, 400)
  eq(card.y, 12); eq(card.h, 552)
  local g1 = items[2].box.y - (items[1].box.y + items[1].box.h)
  ok(g1 > Sheet.ACCOUNT.gap, "the spare height widens the gap between blocks")
  ok(math.abs(items[4].box.y + items[4].box.h - card.body_bottom) < 0.01, "the last block meets the bottom padding")
  eq(card.scroll_max, 0)
  eq(card.pad_top, Sheet.ACCOUNT.full_peek)
end)

test("sheet: typing stops the sideways card just above the tray and pins the focused field there", function()
  local items = {
    { kind = "progress", h = 30, fixed = true },
    { kind = "title", h = 33, fixed = true },
    { kind = "field", h = 74 },
  }
  local card = Sheet.layout_account(items, 1024, 0, 576,
    { buttons = true, full_height = true, typing = true, visible_bottom = 314 })
  eq(card.y, Sheet.ACCOUNT.typing_top)
  eq(card.h, 304)
  eq(card.pad_top, Sheet.ACCOUNT.typing_top_buttons)
  eq(card.body_top, items[3].box.y)
  eq(math.floor(items[3].box.y + items[3].box.h + 0.5), math.floor(card.body_bottom + 0.5))
  eq(card.scroll_max, 0)
end)

test("sheet: a short screen keeps the title fixed and scrolls the body inside the card", function()
  local items = {
    { kind = "progress", h = 30, fixed = true },
    { kind = "title", h = 26, fixed = true },
    { kind = "note", h = 80 },
    { kind = "field", h = 74 },
    { kind = "field", h = 74 },
    { kind = "button" },
  }
  local card = Sheet.layout_account(items, 844, 0, 390, { buttons = true })
  eq(card.w, 400); eq(card.x, 222)
  eq(card.h, 366); eq(card.y, 12)
  ok(card.scroll_max > 0, "the body is taller than the card")
  ok(card.body_top > card.y + 64, "the fixed header sits above the scrolling body")
  ok(items[3].box.y >= card.body_top)
  eq(items[6].box.h, 46)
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

test("sheet: every account screen names its peek and its round buttons", function()
  local function chrome(s)
    local c = Flow.chrome(s)
    return c.peek or "-", c.back or "-", c.close and "close" or "-"
  end
  local s = Flow.new(false, "welcome", 7); Flow.set_member(s, { member = nil })
  eq(chrome(s), "bunny", "-", "close")
  Flow.act(s, "begin_create"); eq(chrome(s), "cat", "back_welcome", "-")
  Flow.act(s, "birthday_next"); eq(chrome(s), "cat", "back_birthday", "-")
  Flow.act(s, "back_birthday"); Flow.act(s, "back_welcome")
  Flow.act(s, "sign_in"); eq(chrome(s), "cat", "-", "close")
  Flow.act(s, "view_forgot"); eq(chrome(s), "percy", "back_to_signin", "-")
  Flow.act(s, "submit"); Flow.answer(s, "forgot", 202, nil); eq(chrome(s), "percy", "-", "-")
  s = Flow.new(false, "create", 7); Flow.set_member(s, { member = nil })
  s.fields.month.text, s.fields.year.text = "1", tostring(os.date("*t").year - 5)
  Flow.act(s, "birthday_next"); eq(chrome(s), "bunny", "-", "-")
end)

test("sheet: the member's rows, pass and delete card use the redesign's blocks", function()
  local s = Flow.new(false, "sign-in", 7)
  Flow.set_member(s, { member = { id = "m1", email = "visitor@example.com", memberSince = "2026-12-08" } })
  Flow.answer(s, "name_read", 200, { name = "Mossy Duckling", chosen = false })
  s.balance = 7
  local items = Flow.items(s)
  local pass = items[2]
  eq(pass.kind, "pass"); eq(pass.name, "Mossy Duckling")
  eq(pass.line, "Member since December 2026 \194\183 7 stamps")
  eq(pass.confirmed, false)
  eq(items[3].kind, "nudge")
  local rows = items[4]
  eq(rows.kind, "stack"); eq(#rows.items, 3)
  eq(rows.items[1].kind, "row"); eq(rows.items[1].title, "Email & password")
  eq(rows.items[1].desc, "visitor@example.com")
  eq(rows.items[2].desc, "Museum news is off")
  eq(Flow.chrome(s).close, true)
  Flow.act(s, "open_details")
  eq(Flow.chrome(s).back, "menu"); eq(Flow.chrome(s).close, true)
  eq(Flow.items(s)[1].text, "Email & password")
  Flow.act(s, "open_data")
  eq(Flow.items(s)[1].text, "Your data")
  Flow.act(s, "view_delete")
  eq(Flow.chrome(s).back, "back_data"); eq(Flow.chrome(s).close, nil)
  eq(Flow.items(s)[1].text, "Delete your account?")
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
  local s = Flow.new(false, "sign-in")
  Flow.set_member(s, { member = nil })
  s.fields.email.text, s.fields.password.text = 'a"b@c.d', "pw"
  local r = Flow.act(s, "submit")
  eq(r.kind, "sign_in"); eq(r.request.path, "api/me/sign-in")
  eq(r.request.body, '{"email":"a\\"b@c.d","password":"pw"}')
  ok(Flow.act(s, "submit") == nil, "busy: one request at a time")
  eq(Flow.answer(s, "sign_in", 400, { error = "bad_credentials" }), "error")
  eq(s.errors.password, Flow.SIGN_IN_FAILED)
  Flow.act(s, "switch_mode")
  eq(s.view, "welcome")
  Flow.act(s, "begin_create")
  eq(s.view, "birthday")
  s.fields.month.text, s.fields.year.text = "1", "1990"
  Flow.act(s, "birthday_next")
  eq(s.view, "details")
  s.fields.password.text = "password-1"
  r = Flow.act(s, "submit")
  eq(r.request.path, "api/me/sign-up")
  eq(r.request.body, '{"email":"a\\"b@c.d","password":"password-1","adult":true,"news":false}')
  Flow.answer(s, "sign_up", 400, { error = "email_taken" }); eq(s.errors.email, Flow.EMAIL_TAKEN)
  Flow.act(s, "submit"); Flow.answer(s, "sign_up", 400, { error = "weak_password" }); eq(s.errors.password, Flow.WEAK_PASSWORD)
  Flow.act(s, "submit"); Flow.answer(s, "sign_up", 400, { error = "invalid" }); eq(s.errors.email, Flow.SIGN_UP_INVALID)
  Flow.act(s, "submit"); eq(Flow.answer(s, "sign_up", 0, nil), "error"); eq(s.errors.email, Flow.OFFLINE)
  Flow.act(s, "submit"); eq(Flow.answer(s, "sign_up", 200, { id = "m" }), "member_changed")
  eq(s.fields.password.text, "")
  Flow.set_member(s, { member = { id = "m", email = "a@b.c" } })
  eq(s.view, "check_mail")
end)

test("account: an installed app's guest goes to the browser for both, and its member signs out through the app", function()
  local s = Flow.new(true, "sign-in")
  Flow.set_member(s, { member = nil })
  for _, it in ipairs(Flow.items(s)) do ok(it.kind ~= "field", "no fields: the browser asks for them") end
  eq(Flow.act(s, "submit").browser, "sign-in")
  Flow.act(s, "begin_create")
  s.fields.month.text, s.fields.year.text = "1", "1990"
  Flow.act(s, "birthday_next")
  for _, it in ipairs(Flow.items(s)) do ok(it.kind ~= "field", "no fields on the browser hand-off") end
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
  Flow.answer(s, "name", 400, { error = "reserved" }); eq(s.errors.name, Flow.NAME_ERRORS.reserved); eq(s.view, "name")
  r = Flow.act(s, "reroll", 1234); eq(r.request.body, '{"seed":1234}')
  eq(Flow.answer(s, "name", 200, { name = "Tiny Easel", chosen = false }), "confirm")
  eq(s.view, "menu"); eq(s.notice, "Name saved."); eq(s.name, "Tiny Easel")

  Flow.act(s, "view_password")
  eq(s.view, "account_details"); eq(s.form, "password")
  s.fields.current.text, s.fields.next.text = "old", "short"
  r = Flow.act(s, "submit"); eq(r.request.body, '{"current":"old","next":"short"}')
  Flow.answer(s, "password", 400, { error = "invalid" }); eq(s.errors.current, Flow.PASSWORD_FAILED)
  Flow.act(s, "submit"); Flow.answer(s, "password", 204, nil)
  eq(s.notice, "Password changed."); eq(s.fields.next.text, ""); eq(s.form, nil)

  Flow.act(s, "view_delete")
  s.fields.delete.text = "nope"
  r = Flow.act(s, "submit"); eq(r.request.path, "api/me/delete")
  Flow.answer(s, "delete", 400, { error = "bad_credentials" }); eq(s.errors.delete, Flow.DELETE_FAILED)
  Flow.act(s, "submit"); eq(Flow.answer(s, "delete", 204, nil), "member_changed")
  Flow.set_member(s, { member = nil })
  eq(s.view, "deleted"); eq(s.mode, "sign-in"); ok(s.member == nil)
  eq(Flow.items(s)[1].text, "Your account is deleted")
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
  eq(items[3].kind, "stack"); eq(items[3].items[1].label, "Continue anyway"); eq(items[3].items[2].label, "Cancel")
  Flow.act(s, "cancel_pending"); ok(s.pending == nil)
  eq(Flow.items(s)[2].kind, "pass")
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
  Flow.act(s, "export"); eq(Flow.answer(s, "export", 0, nil), "error"); eq(s.error, Flow.OFFLINE)
end)

test("account: the house's sign-in notice opens the sign-in card", function()
  local s = Flow.new(false, "sign-in", 3398, false, true)
  Flow.set_member(s, { member = nil })
  local items = Flow.items(s)
  eq(items[1].text, "Sign in to get your own room")
  eq(items[2].kind, "note")
  ok(items[2].text:match("cozy corner"))
  eq(items[3].kind, "button"); eq(items[3].label, "Open account"); eq(items[3].action, "open_account")
  eq(items[4].text, "Back to the museum"); eq(items[4].action, "close")
  eq(Flow.act(s, "open_account"), nil)
  eq(s.home, false)
  eq(Flow.items(s)[1].text, "Welcome back")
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

test("help desk: page one is the owner's welcome, then the help guide's own tips", function()
  local Help = require "lua.help_guide"
  local p = Help.pages(true)
  eq(#p, 3)
  eq(p[1].paragraphs[1], "Hi! Welcome to Tiny Museum! I'm Peanut, the visitor guide.")
  eq(p[1].paragraphs[2]:sub(1, 30), "Tiny museum is a place full of")
  eq(p[1].paragraphs[3]:sub(1, 20), "Go ahead and visit t")
  eq(p[2].paragraphs[1], Help.TOUCH_STEPS[1])
  eq(p[2].paragraphs[2], Help.TOUCH_STEPS[2])
  eq(p[3].paragraphs[1], Help.TOUCH_STEPS[3])
  eq(p[3].report, true)
  local q = Help.pages(false)
  eq(q[2].paragraphs[1], Help.POINTER_STEPS[1])
  eq(q[2].paragraphs[2], Help.POINTER_STEPS[2])
end)

test("help desk: the page streams at 30-40 characters a second, with a sentence pause", function()
  local Help = require "lua.help_guide"
  eq(Help.pause("."), Help.SENTENCE_PAUSE)
  eq(Help.pause("!"), Help.SENTENCE_PAUSE)
  eq(Help.pause(","), Help.CLAUSE_PAUSE)
  eq(Help.pause("a"), 0)
  eq(Help.visible("Hé😀", 2), "Hé")
  eq(Help.visible("Hé😀", 0), "")
  local p = Help.pages(true)[1]
  local text = Help.page_text(p)
  local d = Help.duration(p.paragraphs)
  ok(d > #text / 40 and d < #text / 30, ("%d chars in %.2f s"):format(#text, d))
  local counts, done = Help.reveal(p.paragraphs, 0)
  eq(counts[1], 0); eq(counts[2], 0); eq(counts[3], 0); eq(done, false)
  counts, done = Help.reveal(p.paragraphs, 1 / Help.SPEED + 1e-6)
  eq(counts[1], 1); eq(done, false)
  counts, done = Help.reveal(p.paragraphs, d)
  eq(counts[1], #Help.chars(p.paragraphs[1]))
  eq(counts[2], #Help.chars(p.paragraphs[2]))
  eq(counts[3], #Help.chars(p.paragraphs[3]))
  eq(done, true)
  -- A tap while it streams asks for the whole page, and reduced motion asks for it at once.
  counts, done = Help.reveal(p.paragraphs, d)
  eq(done, true)
  counts, done = Help.reveal(p.paragraphs, 0, { instant = true })
  eq(counts[1], #Help.chars(p.paragraphs[1])); eq(done, true)
end)

test("help desk: the 1366x768 mock's card, panel, copy and pills", function()
  local Help = require "lua.help_guide"
  local L = Help.card_layout(1366, 768, Help.pages(false)[1], function() return 3 end)
  eq(L.mode, "landscape")
  box(L.card, 68.3, 122.88, 1229.4, 552.96)
  box(L.panel, 80.3, 134.88, 411.85, 528.96)
  ok(math.abs(L.text.x - 538.15) < 0.6)
  ok(math.abs(L.text.w - 698.4) < 1)
  ok(L.panel.x + L.panel.w < L.text.x)
  -- EXIT sits at the card's top-right and NEXT at its bottom-right, as the mock shows.
  ok(L.exit.x + L.exit.w <= L.card.x + L.card.w - 13)
  ok(math.abs(L.exit.y - 142.88) < 0.6)
  ok(math.abs(L.next.y + L.next.h - (L.card.y + L.card.h - 28)) < 0.6)
  eq(L.exit.label, "EXIT CHAT"); eq(L.next.label, "NEXT >")
  -- The booth keeps its 811:1039 aspect, the guide sits inside its transparent window, the pink label
  -- under it, all inside the darker panel.
  ok(math.abs(L.booth.w / L.booth.h - 811 / 1039) < 1e-9)
  ok(L.booth.x >= L.panel.x and L.booth.x + L.booth.w <= L.panel.x + L.panel.w)
  ok(L.guide.x >= L.booth.x and L.guide.x + L.guide.w <= L.booth.x + L.booth.w)
  ok(L.label.y > L.booth.y + L.booth.h * 0.95)
  ok(L.label.x + L.label.w <= L.panel.x + L.panel.w + 1e-6)
  eq(L.label.text, Help.PEANUT)
  -- The page's three paragraphs are measured once and stacked inside the copy column.
  eq(#L.paragraphs, 3)
  for i, b in ipairs(L.paragraphs) do
    ok(b.x == L.text.x and b.w == L.text.w)
    if i > 1 then ok(b.y >= L.paragraphs[i - 1].y + L.paragraphs[i - 1].h + L.paragraph_gap - 1e-6) end
  end
  local last = L.paragraphs[#L.paragraphs]
  ok(last.y + last.h <= L.text.y + L.text.h + 1e-6)
end)

test("help desk: sideways 844x390 and portrait 390x844, stacked on portrait", function()
  local Help = require "lua.help_guide"
  local page = Help.pages(true)[1]
  local S = Help.card_layout(844, 390, page, function() return 3 end)
  eq(S.mode, "landscape")
  ok(S.card.x > 8 and S.card.y > 8)
  ok(S.card.w > 800 and S.card.h > 350 and S.card.h < 380)
  ok(S.panel.x < S.text.x and S.panel.y == S.card.y + 8)
  ok(S.exit.h <= 30 and S.exit.w <= 100 and S.next.h <= 32)
  ok(S.text.x + S.text.w < S.card.x + S.card.w)
  ok(S.paragraphs[#S.paragraphs].y + S.paragraphs[#S.paragraphs].h <= S.text.y + S.text.h + 1e-6)
  local P = Help.card_layout(390, 844, page, function() return 3 end)
  eq(P.mode, "portrait")
  ok(P.card.x > 8 and P.card.w > 350 and P.card.h > 780)
  -- The booth panel is above the copy, not beside it.
  ok(P.panel.y + P.panel.h < P.text.y)
  ok(P.panel.w > P.card.w - 25)
  ok(P.exit.y < P.panel.y and P.next.y > P.panel.y + P.panel.h)
  ok(P.label.y + P.label.h <= P.panel.y + P.panel.h)
  ok(P.paragraphs[#P.paragraphs].y + P.paragraphs[#P.paragraphs].h <= P.text.y + P.text.h + 1e-6)
  -- A tall phone's copy column is narrower than a desktop's but still a readable card.
  ok(P.text.w > 290 and P.text.w < 340)
  ok(P.font_px >= 14 and P.font_px <= 20)
end)

test("help desk: the portrait turn card yields while the desk is open", function()
  local FirstVisit = require "lua.first_visit"
  FirstVisit.suppress = false
  eq(FirstVisit.upright(390, 844, true), true)
  FirstVisit.suppress = true
  eq(FirstVisit.upright(390, 844, true), false)
  FirstVisit.suppress = false
  eq(FirstVisit.upright(390, 844, true), true)
end)

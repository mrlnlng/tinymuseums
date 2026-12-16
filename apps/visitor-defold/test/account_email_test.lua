-- lua/account_flow.lua's account card: the age gate, the passwordless email -> code flow, the code
-- screen's errors and delete-by-code. The server routes are the email-code contract's.
local Flow = require "lua.account_flow"

local function guest(mode)
  local s = Flow.new(false, mode or "welcome", 7)
  Flow.set_member(s, { member = nil })
  return s
end

local function member(extra)
  local s = Flow.new(false, "sign-in", 7)
  local m = { id = "m1", email = "v@x.y", emailVerified = true, news = false }
  for k, v in pairs(extra or {}) do m[k] = v end
  Flow.set_member(s, { member = m })
  return s
end

local function find(items, kind)
  for _, it in ipairs(items) do
    if it.kind == kind then return it end
    if it.items then local found = find(it.items, kind); if found then return found end end
  end
  return nil
end

local function action(items, name)
  for _, it in ipairs(items) do
    if it.action == name then return it end
    if it.kind == "actions" then for _, b in ipairs(it.buttons) do if b.action == name then return b end end end
    if it.links then for _, l in ipairs(it.links) do if l.action == name then return l end end end
    if it.items then local found = action(it.items, name); if found then return found end end
  end
  return nil
end

local function texts(items)
  local out = {}
  local function walk(list)
    for _, it in ipairs(list) do
      if it.text then out[#out + 1] = it.text end
      if it.runs then for _, r in ipairs(it.runs) do out[#out + 1] = r.text end end
      if it.items then walk(it.items) end
    end
  end
  walk(items)
  return table.concat(out, " ")
end

local function signed_in_guest(mode)
  local s = guest(mode)
  s.fields.month.text, s.fields.year.text = "3", tostring(os.date("*t").year - 30)
  if mode == "create" then Flow.act(s, "birthday_next") end
  return s
end

test("account email: the age gate is neutral and conservative until the birth month has passed", function()
  local today = { year = 2026, month = 12, day = 8 }
  eq(Flow.age_blocked("1", "2013", today), false)
  eq(Flow.age_blocked("12", "2013", today), true)
  eq(Flow.age_blocked("1", "2014", today), true)
  eq(Flow.age_blocked("0", "2013", today), nil)
  eq(Flow.age_blocked("13", "2013", today), nil)
  eq(Flow.age_blocked("", "2013", today), nil)
  eq(Flow.age_blocked("1", "2999", today), nil)
end)

test("account email: an under-13 birthday shows the guest card and keeps no date", function()
  local s = guest("create")
  eq(s.view, "birthday")
  s.fields.month.text, s.fields.year.text = "1", tostring(os.date("*t").year - 5)
  eq(Flow.act(s, "birthday_next"), nil)
  eq(s.view, "too_young")
  eq(s.fields.month.text, "")
  eq(s.fields.year.text, "")
  local items = Flow.items(s)
  eq(items[1].text, "Explore as a guest")
  eq(find(items, "field"), nil)
  eq(action(items, "close").label, "Back to the museum")
  eq(Flow.chrome(s).peek, "bunny")
end)

test("account email: a missing month or year asks for both", function()
  local s = guest("create")
  s.fields.month.text = "3"
  eq(Flow.act(s, "birthday_next"), nil)
  eq(s.errors.pickers, Flow.AGE_CHOOSE)
  local err = find(Flow.items(s), "error")
  ok(err and err.text == Flow.AGE_CHOOSE)
  eq(s.view, "birthday")
end)

test("account email: sign-up asks for a code with adult and news, then shows the code screen", function()
  local s = signed_in_guest("create")
  eq(s.view, "details")
  eq(find(Flow.items(s), "field").name, "email")
  eq(find(Flow.items(s), "field").name ~= "password", true, "no password field")
  eq(Flow.act(s, "toggle_news_opt_in"), nil)
  s.fields.email.text = "grown@example.com"
  local r = Flow.act(s, "submit")
  eq(r.kind, "send_code")
  eq(r.request.method, "POST"); eq(r.request.path, "api/me/code")
  eq(r.request.body, '{"email":"grown@example.com","purpose":"sign_up","adult":true,"news":true}')
  eq(Flow.answer(s, "send_code", 200, { sent = true, resendAfterSeconds = 30 }), "confirm")
  eq(s.view, "code")
  eq(s.email, "grown@example.com")
  local note = find(Flow.items(s), "note_runs")
  ok(note and texts({ note }):find("grown@example.com", 1, true))
  local change
  for _, run in ipairs(note.runs) do if run.action == "change_email_step" then change = run end end
  ok(change and change.text == "Change")
  eq(Flow.chrome(s).peek, "percy")
  eq(Flow.resend_left(s) > 20, true)
end)

test("account email: I already have one asks for a code with purpose sign_in", function()
  local s = guest("sign-in")
  eq(s.view, "signin")
  eq(action(Flow.items(s), "view_forgot"), nil, "no Forgot password")
  eq(action(Flow.items(s), "change_password"), nil, "no Change password")
  s.fields.email.text = "v@x.y"
  local r = Flow.act(s, "submit")
  eq(r.kind, "send_code"); eq(r.request.path, "api/me/code")
  eq(r.request.body, '{"email":"v@x.y","purpose":"sign_in"}')
  eq(Flow.answer(s, "send_code", 200, { resendAfterSeconds = 30 }), "confirm")
  eq(s.view, "code")
end)

test("account email: the code screen offers Change and a resend countdown, and codes keep their digits", function()
  local s = guest("sign-in")
  s.fields.email.text = "v@x.y"
  Flow.act(s, "submit"); Flow.answer(s, "send_code", 200, { resendAfterSeconds = 24 })
  local items = Flow.items(s)
  eq(find(items, "field").name, "code")
  eq(s.fields.code.max, 12)
  local label = action(items, "resend").text
  ok(label == "Send a new code in 24 s" or label == "Send a new code in 23 s", label)
  ok(action(items, "resend").disabled)
  eq(Flow.code_digits("123 456"), "123456")
  eq(Flow.code_digits("12-34-56-78"), "123456")
  eq(Flow.code_digits("12a"), "12")
  s.fields.code.text = "123456"
  eq(Flow.code_ready(s), true)
  s.fields.code.text = "123 456"
  eq(Flow.code_ready(s), false)
  eq(Flow.act(s, "change_email_step"), nil)
  eq(s.view, "signin"); eq(s.fields.email.text, "v@x.y")
end)

test("account email: creating an account and signing in both use the same verify, with created picking the path", function()
  local s = guest("create")
  s.fields.month.text, s.fields.year.text = "3", "1990"
  Flow.act(s, "birthday_next")
  s.fields.email.text = "grown@example.com"
  Flow.act(s, "submit"); Flow.answer(s, "send_code", 200, { resendAfterSeconds = 30 })
  s.fields.code.text = "123456"
  local r = Flow.act(s, "submit")
  eq(r.kind, "verify"); eq(r.request.path, "api/me/code/verify")
  eq(r.request.body, '{"email":"grown@example.com","code":"123456"}')
  eq(Flow.answer(s, "verify", 200, { created = true,
    member = { id = "m1", email = "grown@example.com", emailVerified = true, news = true } }), "member_changed")
  eq(s.view, "menu"); eq(s.notice, Flow.ACCOUNT_READY)
  eq(s.fields.code.text, "")
  s = guest("sign-in")
  s.fields.email.text = "v@x.y"
  Flow.act(s, "submit"); Flow.answer(s, "send_code", 200, {})
  s.fields.code.text = "123456"
  Flow.act(s, "submit")
  eq(Flow.answer(s, "verify", 200, { created = false,
    member = { id = "m1", email = "v@x.y", emailVerified = true } }), "member_changed")
  eq(s.view, "menu"); eq(s.notice, nil)
end)

test("account email: wrong codes say how many tries are left, expired offers a new one and limited waits", function()
  local s = guest("sign-in")
  s.fields.email.text = "v@x.y"
  Flow.act(s, "submit"); Flow.answer(s, "send_code", 200, {})
  s.fields.code.text = "000000"
  Flow.act(s, "submit")
  eq(Flow.answer(s, "verify", 400, { error = "wrong_code", attemptsLeft = 4 }), "error")
  eq(s.errors.code, Flow.CODE_WRONG .. " 4 tries left."); eq(s.fields.code.text, "")
  s.fields.code.text = "000000"; Flow.act(s, "submit")
  Flow.answer(s, "verify", 400, { error = "wrong_code", attemptsLeft = 1 })
  eq(s.errors.code, Flow.CODE_WRONG .. " 1 try left.")
  s.fields.code.text = "000000"; Flow.act(s, "submit")
  eq(Flow.answer(s, "verify", 400, { error = "expired" }), "error")
  eq(s.errors.code, Flow.CODE_EXPIRED)
  local field = find(Flow.items(s), "field")
  eq(field.error, Flow.CODE_EXPIRED); eq(field.error_link, Flow.CODE_LINK); eq(field.error_action, "resend")
  s.fields.code.text = "000000"; Flow.act(s, "submit")
  eq(Flow.answer(s, "verify", 429, { error = "limited", retryAfterSeconds = 20 }), "error")
  eq(s.errors.code, Flow.limited(20)); eq(s.fields.code.text, "")
end)

test("account email: resend uses the same purpose and countdown, and 429 lands under the code field", function()
  local s = guest("sign-in")
  s.fields.email.text = "v@x.y"
  Flow.act(s, "submit"); Flow.answer(s, "send_code", 200, { resendAfterSeconds = 1 })
  s.resend_until = os.time() - 1
  local r = Flow.act(s, "resend")
  eq(r.kind, "resend_code"); eq(r.request.path, "api/me/code")
  eq(r.request.body, '{"email":"v@x.y","purpose":"sign_in"}')
  eq(Flow.answer(s, "resend_code", 200, { resendAfterSeconds = 30 }), "confirm")
  eq(s.notice, Flow.RESEND_SENT); eq(s.fields.code.text, ""); ok(Flow.resend_left(s) > 20)
  s.resend_until = os.time() - 1
  Flow.act(s, "resend")
  eq(Flow.answer(s, "resend_code", 429, { error = "limited", retryAfterSeconds = 10 }), "error")
  eq(s.errors.code, Flow.limited(10)); ok(Flow.resend_left(s) > 5)
  eq(Flow.act(s, "resend"), nil, "the countdown refuses an immediate resend")
end)

test("account email: the server's age and invalid answers sit on the sign-up card", function()
  local s = signed_in_guest("create")
  s.fields.email.text = "grown@example.com"
  Flow.act(s, "submit")
  eq(Flow.answer(s, "send_code", 400, { error = "age" }), "error")
  eq(s.error, Flow.AGE); eq(s.view, "details")
  s.fields.email.text = "bad"
  eq(Flow.act(s, "submit"), nil); eq(s.errors.email, Flow.EMAIL_INVALID)
  s.fields.email.text = "a@b.c"
  Flow.act(s, "submit")
  eq(Flow.answer(s, "send_code", 429, { error = "limited", retryAfterSeconds = 15 }), "error")
  eq(s.errors.email, Flow.limited(15))
end)

test("account email: the menu has no passwords, and the email screen is read only", function()
  local s = member()
  local items = Flow.items(s)
  local rows = nil
  for _, it in ipairs(items) do if it.kind == "stack" then rows = it end end
  ok(rows); eq(rows.items[1].title, "Email"); eq(rows.items[1].desc, "v@x.y")
  ok(not texts(items):find("password", 1, true), "no password on the menu")
  Flow.act(s, "open_details")
  eq(Flow.items(s)[1].text, "Your email")
  eq(find(Flow.items(s), "field"), nil, "no editable email/password form")
  eq(action(Flow.items(s), "change_email"), nil)
  eq(action(Flow.items(s), "change_password"), nil)
  eq(Flow.chrome(s).back, "menu")
end)

test("account email: museum news lives on its own screen", function()
  local s = member()
  eq(Flow.act(s, "open_emails"), nil)
  eq(s.view, "emails")
  local toggle = find(Flow.items(s), "toggle_row")
  ok(toggle); eq(toggle.title, "Museum news"); eq(toggle.on, false)
  local r = Flow.act(s, "toggle_news")
  eq(r.kind, "news"); eq(r.request.method, "PUT"); eq(r.request.path, "api/me/news"); eq(r.request.body, '{"on":true}')
  eq(Flow.answer(s, "news", 409, { error = "unverified" }), "error"); eq(s.errors.news, Flow.NEWS_UNVERIFIED)
  Flow.act(s, "toggle_news"); eq(Flow.answer(s, "news", 200, { news = true }), "confirm"); eq(s.member.news, true)
end)

test("account email: delete asks for a delete code, then POST /api/me/delete with it", function()
  local s = member()
  Flow.act(s, "open_data")
  local r = Flow.act(s, "view_delete")
  eq(r.kind, "delete_code"); eq(r.request.path, "api/me/code"); eq(r.request.body, '{"purpose":"delete"}')
  eq(s.view, "delete")
  eq(Flow.answer(s, "delete_code", 200, { resendAfterSeconds = 30 }), "confirm")
  ok(s.notice:find("delete code", 1, true))
  eq(find(Flow.items(s), "field").name, "delete")
  s.fields.delete.text = "123456"
  r = Flow.act(s, "submit")
  eq(r.kind, "delete"); eq(r.request.path, "api/me/delete"); eq(r.request.body, '{"code":"123456"}')
  eq(Flow.answer(s, "delete", 400, { error = "wrong_code" }), "error")
  eq(s.errors.delete, Flow.DELETE_FAILED); eq(s.fields.delete.text, "")
  s.fields.delete.text = "123456"; Flow.act(s, "submit")
  eq(Flow.answer(s, "delete", 400, { error = "expired" }), "error")
  local field = find(Flow.items(s), "field")
  eq(field.error, Flow.CODE_EXPIRED); eq(field.error_action, "resend_delete")
  s.fields.delete.text = "123456"; Flow.act(s, "submit")
  eq(Flow.answer(s, "delete", 204, nil), "member_changed")
  Flow.set_member(s, { member = nil })
  eq(s.view, "deleted")
end)

test("account email: the unsaved-changes warning guards sign-out and delete by code", function()
  local s = member()
  Flow.answer(s, "name_read", 200, { name = "Mossy" })
  Flow.set_pending(s, 2)
  eq(Flow.act(s, "sign_out"), nil); eq(s.pending.kind, "sign_out")
  Flow.act(s, "cancel_pending"); eq(s.pending, nil)
  Flow.act(s, "view_delete"); Flow.answer(s, "delete_code", 200, {})
  s.fields.delete.text = "123456"
  eq(Flow.act(s, "submit"), nil)
  eq(s.pending.kind, "delete")
  local r = Flow.act(s, "continue_pending")
  eq(r.kind, "delete"); eq(r.request.body, '{"code":"123456"}')
end)

test("account name: suggestions preview a name and Save applies the choice", function()
  local s = member()
  Flow.answer(s, "name_read", 200, { name = "lil_doodle" })
  Flow.act(s, "view_name")
  local request = Flow.act(s, "suggest_names").request
  eq(request.path, "api/me/name")
  eq(request.body, '{"suggest":true}')
  Flow.answer(s, "name_suggestions", 200, { suggestions = { "smol_easel", "its_quill", "mini_ink" } })
  ok(action(Flow.items(s), "suggestion_2"))
  Flow.act(s, "suggestion_2")
  eq(s.fields.name.text, "its_quill")
  eq(s.name, "lil_doodle")
  eq(Flow.act(s, "submit").request.body, '{"name":"its_quill"}')
  eq(Flow.answer(s, "name", 409, { error = "taken" }), "error")
  eq(s.errors.name, Flow.NAME_ERRORS.taken)
end)

test("account email: sign out, export and the name keep their requests", function()
  local s = member()
  eq(Flow.act(s, "sign_out").request.path, "api/me/sign-out")
  eq(Flow.answer(s, "sign_out", 200, nil), "member_changed")
  Flow.set_member(s, { member = nil })
  eq(s.view, "signin")
  s = member()
  local r = Flow.act(s, "export")
  eq(r.kind, "export"); eq(r.request.method, "GET"); eq(r.request.path, "api/me/export")
  eq(Flow.answer(s, "export", 200, nil), "confirm")
  Flow.act(s, "view_name"); s.fields.name.text = "  Bo  "
  r = Flow.act(s, "submit"); eq(r.request.method, "PUT"); eq(r.request.body, '{"name":"Bo"}')
  eq(Flow.answer(s, "name", 200, { name = "Bo" }), "confirm")
  eq(s.view, "menu"); eq(s.notice, "Name saved.")
end)

test("account email: sign out puts a fresh email screen back, not a password one", function()
  local s = member()
  Flow.act(s, "sign_out")
  Flow.answer(s, "sign_out", 200, nil)
  Flow.set_member(s, { member = nil })
  eq(s.view, "signin")
  eq(find(Flow.items(s), "field").name, "email")
end)

test("account email: the welcome card's first sentence is only on the nudge", function()
  local nudge = Flow.new(false, "welcome", 7, false, false, { nudge = true })
  Flow.set_member(nudge, { member = nil })
  local first = find(Flow.items(nudge), "note")
  ok(first.text:find("You've made something lovely.", 1, true))
  local menu = Flow.new(false, "welcome", 7, false, false, { nudge = false })
  Flow.set_member(menu, { member = nil })
  first = find(Flow.items(menu), "note")
  ok(not first.text:find("You've made something lovely.", 1, true))
  eq(first.text:sub(1, 15), "Make an account")
end)

test("account email: the birthday step is a month wheel beside a year wheel", function()
  local s = guest("create")
  local items = Flow.items(s)
  local wheel = find(items, "date_wheel")
  ok(wheel, "the birthday step has the date wheel")
  eq(#wheel.months, 12); eq(wheel.months[1], "January"); eq(wheel.month, nil)
  eq(s.month_pos, 1, "the months open on January")
  eq(wheel.years[1], 1900); eq(wheel.years[#wheel.years], os.date("*t").year)
  eq(wheel.years[s.year_pos], 2005, "the years open on 2005, not at 1900")
  eq(wheel.year, nil)
  eq(find(items, "field"), nil, "no month/year number fields")
  eq(action(items, "birthday_next").disabled, false, "Next stays live before the wheels are turned")
  eq(Flow.act(s, "birthday_next"), nil)
  eq(s.view, "birthday")
  eq(s.errors.pickers, Flow.AGE_CHOOSE, "pressing it early says what is missing")
  Flow.act(s, "month_3")
  items = Flow.items(s)
  Flow.act(s, "birthday_next")
  eq(s.view, "birthday", "a month alone is not enough")
  Flow.act(s, "year_2010")
  items = Flow.items(s)
  eq(action(items, "birthday_next").disabled, false)
  wheel = find(items, "date_wheel")
  eq(wheel.month, 3); eq(s.month_pos, 3); eq(wheel.year, 2010); eq(wheel.years[s.year_pos], 2010)
  Flow.act(s, "birthday_next")
  eq(s.view, "details")
  local today = os.date("*t")
  s = guest("create")
  Flow.act(s, "month_" .. today.month)
  Flow.act(s, "year_" .. (today.year - 13))
  Flow.act(s, "birthday_next")
  eq(s.view, "too_young")
end)

test("account email: the member JSON carries emailVerified, news and an optional memberSince", function()
  local s = member({ emailVerified = true, news = true, memberSince = "2026-12-08" })
  eq(s.member.emailVerified, true); eq(s.member.news, true); eq(s.member.memberSince, "2026-12-08")
  eq(Flow.member_since("2026-12-08"), "December 2026")
  eq(Flow.member_since(nil), nil); eq(Flow.member_since("not a date"), nil)
  Flow.set_member(s, { member = { id = "m1", email = "v@x.y" } })
  eq(s.member.emailVerified, false); eq(s.member.news, false); eq(s.member.memberSince, nil)
end)

test("account email: names from a seed match core's", function()
  eq(Flow.name_from_seed(0), "Velvet Easel")
  eq(Flow.name_from_seed(3398), "Mossy Duckling")
  eq(Flow.name_from_seed(2147483647), "Petite Daisy")
end)

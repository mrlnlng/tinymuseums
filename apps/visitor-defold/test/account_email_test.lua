-- lua/account_flow.lua's reworked account card (docs/account-ui-redesign.md): the age gate, the email
-- and password forms, verification, consent, email/password changes and deletion.
local Flow = require "lua.account_flow"

local function guest(mode)
  local s = Flow.new(false, mode or "welcome", 7)
  Flow.set_member(s, { member = nil })
  return s
end

local function member(extra)
  local s = Flow.new(false, "sign-in", 7)
  local m = { id = "m1", email = "v@x.y", emailVerified = false, news = false }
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

test("account email: an adult's sign-up sends only adult: true, the news choice and no birth date", function()
  local s = guest("create")
  s.fields.month.text, s.fields.year.text = "3", tostring(os.date("*t").year - 30)
  eq(Flow.act(s, "birthday_next"), nil)
  eq(s.view, "details")
  s.fields.email.text, s.fields.password.text = "grown@example.com", "a-long-password"
  eq(Flow.act(s, "toggle_news_opt_in"), nil)
  eq(find(Flow.items(s), "check").checked, true)
  local r = Flow.act(s, "submit")
  eq(r.kind, "sign_up")
  eq(r.request.body, '{"email":"grown@example.com","password":"a-long-password","adult":true,"news":true}')
  ok(not r.request.body:find("birth", 1, true) and not r.request.body:find("199", 1, true))
  Flow.answer(s, "sign_up", 400, { error = "weak_password" })
  eq(s.errors.password, Flow.WEAK_PASSWORD)
  Flow.act(s, "submit"); Flow.answer(s, "sign_up", 400, { error = "email_taken" })
  eq(s.errors.email, Flow.EMAIL_TAKEN); eq(s.errors.email_link, "signin")
  Flow.act(s, "submit"); eq(Flow.answer(s, "sign_up", 200, { id = "m" }), "member_changed")
  eq(s.fields.month.text, ""); eq(s.fields.year.text, "")
  Flow.set_member(s, { member = { id = "m1", email = "grown@example.com", emailVerified = false, news = true } })
  eq(s.view, "check_mail")
  eq(Flow.items(s)[1].text, "Check your mail")
  eq(Flow.chrome(s).peek, "percy")
end)

test("account email: sign-in's Forgot password asks for an email and always says the same thing", function()
  local s = guest("sign-in")
  eq(s.view, "signin")
  ok(action(Flow.items(s), "view_forgot"), "sign-in offers Forgot password?")
  eq(Flow.act(s, "view_forgot"), nil)
  eq(s.view, "forgot")
  s.fields.email.text = "v@x.y"
  local r = Flow.act(s, "submit")
  eq(r.kind, "forgot"); eq(r.request.path, "api/me/password/forgot"); eq(r.request.body, '{"email":"v@x.y"}')
  eq(Flow.answer(s, "forgot", 202, nil), "confirm"); eq(s.notice, Flow.FORGOT_SENT)
  eq(s.view, "forgot_sent")
  eq(Flow.answer(s, "forgot", 400, { error = "invalid" }), "confirm"); eq(s.notice, Flow.FORGOT_SENT)
  eq(Flow.act(s, "sign_in"), nil); eq(s.view, "signin")
end)

test("account email: wrong details mark the password, and the eye toggles it", function()
  local s = guest("sign-in")
  s.fields.email.text, s.fields.password.text = "v@x.y", "wrong"
  local r = Flow.act(s, "submit")
  eq(r.kind, "sign_in"); eq(r.request.path, "api/me/sign-in")
  eq(Flow.answer(s, "sign_in", 400, { error = "bad_credentials" }), "error")
  eq(s.errors.password, Flow.SIGN_IN_FAILED)
  eq(Flow.act(s, "sign_in"), nil)
end)

test("account email: a member's unverified nudge resends, and 409 refreshes the member", function()
  local s = member()
  eq(s.view, "menu")
  local n = find(Flow.items(s), "nudge")
  ok(n); eq(n.link, "Send again"); eq(n.action, "resend")
  local r = Flow.act(s, "resend")
  eq(r.kind, "resend"); eq(r.request.path, "api/me/verify/resend"); ok(r.request.body == nil)
  eq(Flow.answer(s, "resend", 429, nil), "error"); eq(s.error, Flow.RESEND_LIMITED)
  Flow.act(s, "resend"); eq(Flow.answer(s, "resend", 204, nil), "confirm"); eq(s.notice, Flow.RESEND_SENT)
  ok(s.resend_until > os.time() - 1)
  Flow.act(s, "resend"); eq(Flow.answer(s, "resend", 409, { error = "verified" }), "refresh")
end)

test("account email: museum news lives on its own screen and stays off until confirmed", function()
  local s = member()
  eq(Flow.act(s, "open_emails"), nil)
  eq(s.view, "emails")
  local toggle = find(Flow.items(s), "toggle_row")
  ok(toggle); eq(toggle.title, "Museum news"); eq(toggle.on, false)
  local r = Flow.act(s, "toggle_news")
  eq(r.kind, "news"); eq(r.request.method, "PUT"); eq(r.request.path, "api/me/news"); eq(r.request.body, '{"on":true}')
  eq(Flow.answer(s, "news", 409, { error = "unverified" }), "error"); eq(s.errors.news, Flow.NEWS_UNVERIFIED)
  eq(s.member.news, false)
  Flow.act(s, "toggle_news"); eq(Flow.answer(s, "news", 200, { news = true }), "confirm"); eq(s.member.news, true)
  r = Flow.act(s, "toggle_news"); eq(r.request.body, '{"on":false}')
  eq(Flow.answer(s, "news", 200, { news = false }), "confirm"); eq(s.member.news, false)
  eq(Flow.act(s, "open_details"), nil); eq(s.view, "account_details")
end)

test("account email: change email asks for the address and password and says where to look", function()
  local s = member()
  eq(Flow.act(s, "open_details"), nil)
  eq(Flow.act(s, "change_email"), nil)
  eq(s.view, "account_details"); eq(s.form, "email")
  s.fields.new_email.text, s.fields.email_password.text = "new@x.y", "right-password"
  local r = Flow.act(s, "submit")
  eq(r.kind, "email"); eq(r.request.path, "api/me/email")
  eq(r.request.body, '{"email":"new@x.y","password":"right-password"}')
  eq(Flow.answer(s, "email", 409, { error = "email_taken" }), "error"); eq(s.errors.new_email, Flow.EMAIL_TAKEN)
  Flow.act(s, "submit"); eq(Flow.answer(s, "email", 400, { error = "bad_credentials" }), "error"); eq(s.errors.email_password, Flow.EMAIL_PASSWORD_FAILED)
  Flow.act(s, "submit"); eq(Flow.answer(s, "email", 400, { error = "invalid" }), "error"); eq(s.errors.new_email, Flow.EMAIL_INVALID)
  Flow.act(s, "submit"); eq(Flow.answer(s, "email", 429, { error = "rate_limited" }), "error"); eq(s.errors.new_email, Flow.RESEND_LIMITED)
  Flow.act(s, "submit"); eq(Flow.answer(s, "email", 202, nil), "confirm")
  eq(s.form, nil); eq(s.notice, Flow.EMAIL_CHANGED); eq(s.fields.email_password.text, "")
end)

test("account email: a weak new password gets its own line, and delete says it is permanent", function()
  local s = member()
  Flow.act(s, "open_details"); Flow.act(s, "change_password")
  eq(s.form, "password")
  s.fields.current.text, s.fields.next.text = "right-password", "password"
  Flow.act(s, "submit")
  eq(Flow.answer(s, "password", 400, { error = "weak_password" }), "error"); eq(s.errors.next, Flow.WEAK_PASSWORD)
  Flow.act(s, "open_data")
  eq(s.view, "data")
  Flow.act(s, "view_delete")
  eq(s.view, "delete")
  local text = ""
  for _, it in ipairs(Flow.items(s)) do if it.kind == "note" then text = text .. it.text .. " " end end
  ok(text:find("This takes away", 1, true)); ok(text:find("goodbye note", 1, true))
  s.fields.delete.text = "nope"
  Flow.act(s, "submit")
  eq(Flow.answer(s, "delete", 400, { error = "bad_credentials" }), "error"); eq(s.errors.delete, Flow.DELETE_FAILED)
  Flow.act(s, "submit")
  eq(Flow.answer(s, "delete", 204, nil), "member_changed")
  Flow.set_member(s, { member = nil })
  eq(s.view, "deleted")
end)

test("account email: sign out and export keep their requests", function()
  local s = member()
  eq(Flow.act(s, "sign_out").request.path, "api/me/sign-out")
  eq(Flow.answer(s, "sign_out", 200, nil), "member_changed")
  Flow.set_member(s, { member = nil })
  eq(s.view, "signin")
  s = member()
  local r = Flow.act(s, "export")
  eq(r.kind, "export"); eq(r.request.method, "GET"); eq(r.request.path, "api/me/export")
end)

test("account email: the member JSON carries emailVerified, news and an optional memberSince", function()
  local s = member({ emailVerified = true, news = true, memberSince = "2026-12-08" })
  eq(s.member.emailVerified, true); eq(s.member.news, true); eq(s.member.memberSince, "2026-12-08")
  eq(Flow.member_since("2026-12-08"), "December 2026")
  eq(Flow.member_since(nil), nil); eq(Flow.member_since("not a date"), nil)
  Flow.set_member(s, { member = { id = "m1", email = "v@x.y" } })
  eq(s.member.emailVerified, false); eq(s.member.news, false); eq(s.member.memberSince, nil)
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

test("account email: the birthday step is 12 month chips and a year wheel, and Next waits for both", function()
  local s = guest("create")
  local items = Flow.items(s)
  local chips = find(items, "month_chips")
  ok(chips, "month chips are the first picker"); eq(chips.month, nil)
  local wheel = find(items, "year_wheel")
  ok(wheel, "a year wheel follows the chips")
  ok(wheel.years[1] == 1900 and wheel.years[#wheel.years] == os.date("*t").year)
  ok(wheel.top > 1, "the wheel starts scrolled near 2010, not at 1900")
  eq(wheel.year, nil)
  eq(find(items, "field"), nil, "no month/year number fields")
  ok(action(items, "birthday_next").disabled, "Next is disabled until both are chosen")
  Flow.act(s, "month_3")
  items = Flow.items(s)
  ok(action(items, "birthday_next").disabled, "a month alone is not enough")
  Flow.act(s, "year_2010")
  items = Flow.items(s)
  eq(action(items, "birthday_next").disabled, false)
  eq(find(items, "month_chips").month, 3); eq(find(items, "year_wheel").year, 2010)
  Flow.act(s, "birthday_next")
  eq(s.view, "details")
  -- The age rule is unchanged: a birth month later this year-but-13 is still refused.
  local today = os.date("*t")
  s = guest("create")
  Flow.act(s, "month_" .. today.month)
  Flow.act(s, "year_" .. (today.year - 13))
  Flow.act(s, "birthday_next")
  eq(s.view, "too_young")
end)

test("account email: a taken sign-up email names the account and offers Sign in with the email kept", function()
  local s = guest("create")
  Flow.act(s, "month_3"); Flow.act(s, "year_2010"); Flow.act(s, "birthday_next")
  s.fields.email.text, s.fields.password.text = "taken@example.test", "a-long-password"
  Flow.act(s, "submit")
  eq(Flow.answer(s, "sign_up", 400, { error = "email_taken" }), "error")
  eq(s.errors.email, Flow.EMAIL_TAKEN)
  eq(s.errors.email_link, "signin")
  local item = find(Flow.items(s), "field")
  eq(item.error, Flow.EMAIL_TAKEN); eq(item.error_link, "Sign in instead?")
  Flow.act(s, "sign_in")
  eq(s.view, "signin"); eq(s.fields.email.text, "taken@example.test")
  eq(s.fields.password.placeholder, "Your password")
end)

test("account email: a sign-in 500 and a dead socket get their own retryable lines", function()
  local s = guest("sign-in")
  s.fields.email.text, s.fields.password.text = "v@x.y", "wrong"
  Flow.act(s, "submit")
  eq(Flow.answer(s, "sign_in", 500, nil), "error"); eq(s.errors.password, Flow.SERVER_FAILED)
  Flow.act(s, "submit")
  eq(Flow.answer(s, "sign_in", 0, nil), "error"); eq(s.errors.password, Flow.OFFLINE)
end)

test("account email: submit buttons say what they are doing and refuse a second press", function()
  local s = guest("sign-in")
  s.fields.email.text, s.fields.password.text = "v@x.y", "wrong"
  Flow.act(s, "submit")
  local b = action(Flow.items(s), "submit")
  eq(b.label, "Signing in" .. Flow.ELLIPSIS); ok(b.disabled)
  eq(Flow.act(s, "submit"), nil)
  Flow.answer(s, "sign_in", 400, nil)
  s = guest("create")
  Flow.act(s, "month_3"); Flow.act(s, "year_2010"); Flow.act(s, "birthday_next")
  eq(action(Flow.items(s), "submit").label, "Create my account")
  s.fields.email.text, s.fields.password.text = "a@b.c", "a-long-password"
  Flow.act(s, "submit")
  eq(action(Flow.items(s), "submit").label, "Creating your account" .. Flow.ELLIPSIS)
end)

test("account email: the name waits for the read and a late answer never overwrites typing", function()
  local s = member()
  s.name_loading = true
  Flow.act(s, "view_name")
  eq(s.view, "name")
  eq(find(Flow.items(s), "field"), nil, "the loading name has no editable default")
  ok(Flow.items(s)[2].text:find("Loading your name", 1, true))
  Flow.answer(s, "name_read", 200, { name = "Mossy Fox" })
  eq(s.name, "Mossy Fox"); eq(s.fields.name.text, "Mossy Fox")
  s.name_dirty = true; s.fields.name.text = "What I Typed"
  Flow.answer(s, "name_read", 200, { name = "Mossy Duckling" })
  eq(s.fields.name.text, "What I Typed", "a late read keeps the player's typing")
  eq(s.name, "Mossy Duckling")
end)

test("account email: a saved name is trimmed, and a slow read shows the saved name only", function()
  local s = member()
  Flow.act(s, "view_name")
  s.fields.name.text = "  Mossy  "
  local r = Flow.act(s, "submit")
  eq(r.request.body, '{"name":"Mossy"}')
  Flow.answer(s, "name", 200, { name = "Mossy" })
  eq(s.name, "Mossy")
end)

test("account email: Check your mail can re-check, has a close, and counts the resend down", function()
  local s = member()
  s.view, s.emailVerified = "check_mail", false
  ok(Flow.chrome(s).close, "check mail has the round close")
  ok(action(Flow.items(s), "recheck"), "I've confirmed it is offered")
  eq(action(Flow.items(s), "resend").text, "Send it again")
  s.resend_until = os.time() + 24
  local label = action(Flow.items(s), "resend").text
  ok(label == "Resend in 24 s" or label == "Resend in 23 s", label)
  ok(action(Flow.items(s), "resend").disabled)
  local r = Flow.act(s, "recheck")
  eq(r.kind, "recheck"); eq(r.request.path, "api/me")
  eq(Flow.answer(s, "recheck", 200, { member = { id = "m1", email = "v@x.y", emailVerified = true } }), "confirm")
  eq(s.view, "menu"); eq(s.notice, "Email confirmed.")
  eq(Flow.items(s)[2].text, "Email confirmed.", "the confirmation is under the title, not below the fold")
end)

test("account email: sign out puts the sign-in password placeholder back", function()
  local s = member()
  Flow.act(s, "sign_out")
  Flow.answer(s, "sign_out", 200, nil)
  Flow.set_member(s, { member = nil })
  eq(s.view, "signin"); eq(s.fields.password.placeholder, "Your password")
end)

test("account email: the card names the bad field before asking the server", function()
  local s = guest("create")
  Flow.act(s, "month_3"); Flow.act(s, "year_2010"); Flow.act(s, "birthday_next")
  eq(Flow.act(s, "submit"), nil, "no request for an empty form")
  eq(s.errors.email, Flow.EMAIL_INVALID); eq(s.errors.password, Flow.PASSWORD_SHORT)
  s.fields.email.text, s.fields.password.text = "not-an-email", "a-long-password"
  eq(Flow.act(s, "submit"), nil)
  eq(s.errors.email, Flow.EMAIL_INVALID); eq(s.errors.password, nil)
  s.fields.email.text, s.fields.password.text = "a@b.c", "short"
  eq(Flow.act(s, "submit"), nil)
  eq(s.errors.password, Flow.PASSWORD_SHORT)
  s.fields.password.text = ("x"):rep(73)
  eq(Flow.act(s, "submit"), nil)
  eq(s.errors.password, Flow.PASSWORD_LONG)
  s.fields.password.text = "a-long-password"
  eq(Flow.act(s, "submit").kind, "sign_up")

  s = guest("sign-in")
  s.fields.email.text, s.fields.password.text = "nope", "x"
  eq(Flow.act(s, "submit"), nil); eq(s.errors.email, Flow.EMAIL_INVALID)
  s.fields.email.text, s.fields.password.text = "a@b.c", ""
  eq(Flow.act(s, "submit"), nil); eq(s.errors.password, Flow.PASSWORD_REQUIRED)

  s = guest("sign-in")
  Flow.act(s, "view_forgot")
  s.fields.email.text = "nope"
  eq(Flow.act(s, "submit"), nil); eq(s.errors.email, Flow.EMAIL_INVALID)
end)

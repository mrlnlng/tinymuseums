-- lua/account_flow.lua's email-account cards: the age gate, password reset request, verification,
-- news consent, email change and the account answer handling (docs/email-accounts-plan.md).
local Flow = require "lua.account_flow"

local function guest(mode)
  local s = Flow.new(false, mode or "sign-in", 7)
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

local function has(items, kind)
  for _, it in ipairs(items) do
    if it.kind == kind then return it end
    if it.items then local found = has(it.items, kind); if found then return found end end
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

test("account email: under 13 makes no request, keeps no birth date and offers the guest card", function()
  local s = guest("create")
  s.fields.email.text, s.fields.password.text = "kid@example.com", "a-password"
  s.fields.month.text, s.fields.year.text = "1", tostring(os.date("*t").year - 5)
  eq(Flow.act(s, "submit"), nil)
  eq(s.view, "too_young")
  eq(s.fields.month.text, "")
  eq(s.fields.year.text, "")
  local items = Flow.items(s)
  eq(items[1].text, "You can keep exploring as a guest")
  ok(has(items, "input") == nil, "no form on the guest card")
  eq(items[#items].buttons[1].action, "close")
end)

test("account email: an adult's sign-up sends only adult: true, the news choice and no birth date", function()
  local s = guest("create")
  s.fields.email.text, s.fields.password.text = "grown@example.com", "a-long-password"
  s.fields.month.text, s.fields.year.text = "3", tostring(os.date("*t").year - 30)
  eq(Flow.act(s, "toggle_news_opt_in"), nil)
  eq(Flow.items(s)[5].kind, "row")
  local legal
  for _, it in ipairs(Flow.items(s)) do if it.legal then legal = it end end
  ok(legal and legal.kind == "note")
  eq(Flow.act(s, "privacy").link, "/privacy")
  eq(Flow.act(s, "terms").link, "/terms")
  local r = Flow.act(s, "submit")
  eq(r.kind, "sign_up")
  eq(r.request.body, '{"email":"grown@example.com","password":"a-long-password","adult":true,"news":true}')
  ok(not r.request.body:find("birth", 1, true) and not r.request.body:find("199", 1, true))
  Flow.answer(s, "sign_up", 400, { error = "weak_password" }); eq(s.error, Flow.WEAK_PASSWORD)
  Flow.act(s, "submit"); Flow.answer(s, "sign_up", 400, { error = "age" }); eq(s.error, Flow.AGE)
  Flow.act(s, "submit"); eq(Flow.answer(s, "sign_up", 200, { id = "m" }), "member_changed")
  eq(s.fields.month.text, ""); eq(s.fields.year.text, "")
end)

test("account email: sign-in's Forgot password asks for an email and always says the same thing", function()
  local s = guest()
  local forgot
  for _, it in ipairs(Flow.items(s)) do if it.kind == "switch" and it.action == "view_forgot" then forgot = it end end
  ok(forgot, "sign-in offers Forgot password?")
  eq(Flow.act(s, "view_forgot"), nil)
  eq(Flow.items(s)[1].text, "Reset your password")
  s.fields.email.text = "v@x.y"
  local r = Flow.act(s, "submit")
  eq(r.kind, "forgot"); eq(r.request.path, "api/me/password/forgot"); eq(r.request.body, '{"email":"v@x.y"}')
  eq(Flow.answer(s, "forgot", 202, nil), "confirm"); eq(s.notice, Flow.FORGOT_SENT)
  eq(Flow.answer(s, "forgot", 400, { error = "invalid" }), "confirm"); eq(s.notice, Flow.FORGOT_SENT)
  eq(Flow.act(s, "sign_in"), nil); eq(s.view, "menu"); eq(s.mode, "sign-in")
end)

test("account email: a member's unverified line resends, and 409 refreshes the member", function()
  local s = member()
  local verify = has(Flow.items(s), "verify")
  ok(verify); eq(verify.link, "Send again"); eq(verify.action, "resend")
  local r = Flow.act(s, "resend")
  eq(r.kind, "resend"); eq(r.request.path, "api/me/verify/resend"); ok(r.request.body == nil)
  eq(Flow.answer(s, "resend", 429, nil), "error"); eq(s.error, Flow.RESEND_LIMITED)
  Flow.act(s, "resend"); eq(Flow.answer(s, "resend", 204, nil), "confirm"); eq(s.notice, Flow.RESEND_SENT)
  Flow.act(s, "resend"); eq(Flow.answer(s, "resend", 409, { error = "verified" }), "refresh")
end)

test("account email: museum news stays off until the email is confirmed", function()
  local s = member()
  local toggle = has(Flow.items(s), "toggle")
  ok(toggle); eq(toggle.text, "Museum news emails"); eq(toggle.on, false)
  local r = Flow.act(s, "toggle_news")
  eq(r.kind, "news"); eq(r.request.method, "PUT"); eq(r.request.path, "api/me/news"); eq(r.request.body, '{"on":true}')
  eq(Flow.answer(s, "news", 409, { error = "unverified" }), "error"); eq(s.error, Flow.NEWS_UNVERIFIED)
  eq(s.member.news, false)
  Flow.act(s, "toggle_news"); eq(Flow.answer(s, "news", 200, { news = true }), "confirm"); eq(s.member.news, true)
  r = Flow.act(s, "toggle_news"); eq(r.request.body, '{"on":false}')
  eq(Flow.answer(s, "news", 200, { news = false }), "confirm"); eq(s.member.news, false)
end)

test("account email: change email asks for the address and password and says where to look", function()
  local s = member()
  eq(Flow.act(s, "view_email"), nil)
  eq(Flow.items(s)[1].text, "Your account")
  s.fields.new_email.text, s.fields.email_password.text = "new@x.y", "right-password"
  local r = Flow.act(s, "submit")
  eq(r.kind, "email"); eq(r.request.path, "api/me/email")
  eq(r.request.body, '{"email":"new@x.y","password":"right-password"}')
  eq(Flow.answer(s, "email", 409, { error = "email_taken" }), "error"); eq(s.error, Flow.EMAIL_TAKEN)
  Flow.act(s, "submit"); eq(Flow.answer(s, "email", 400, { error = "bad_credentials" }), "error"); eq(s.error, Flow.EMAIL_PASSWORD_FAILED)
  Flow.act(s, "submit"); eq(Flow.answer(s, "email", 400, { error = "invalid" }), "error"); eq(s.error, Flow.EMAIL_INVALID)
  Flow.act(s, "submit"); eq(Flow.answer(s, "email", 202, nil), "confirm")
  eq(s.view, "menu"); eq(s.notice, Flow.EMAIL_CHANGED); eq(s.fields.email_password.text, "")
end)

test("account email: a weak new password gets its own line, and delete says it is permanent", function()
  local s = member()
  Flow.act(s, "view_password")
  s.fields.current.text, s.fields.next.text = "right-password", "password"
  Flow.act(s, "submit")
  eq(Flow.answer(s, "password", 400, { error = "weak_password" }), "error"); eq(s.error, Flow.WEAK_PASSWORD)
  Flow.act(s, "view_delete")
  local text = has(Flow.items(s), "note").text
  ok(text:find("permanently deletes", 1, true)); ok(text:find("confirmation email", 1, true))
  s.fields.delete.text = "right-password"
  local r = Flow.act(s, "submit")
  eq(r.kind, "delete"); eq(r.request.body, '{"password":"right-password"}')
  eq(Flow.answer(s, "delete", 204, nil), "member_changed")
end)

test("account email: the member JSON carries emailVerified and news", function()
  local s = member({ emailVerified = true, news = true })
  eq(s.member.emailVerified, true); eq(s.member.news, true)
  Flow.set_member(s, { member = { id = "m1", email = "v@x.y" } })
  eq(s.member.emailVerified, false); eq(s.member.news, false)
end)

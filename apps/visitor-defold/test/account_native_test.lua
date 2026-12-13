-- The installed app signs in and up inside the app (no browser hand-off): the same email -> code steps as
-- the web, the verify answer's token read by Flow.native_session. No Defold calls.
local Flow = require "lua.account_flow"

local function guest(mode)
  local s = Flow.new(true, mode or "sign-in", 7)
  Flow.set_member(s, { member = nil })
  return s
end

local function has_field(items, name)
  for _, it in ipairs(items) do if it.kind == "field" and it.name == name then return true end end
  return false
end

test("native: sign-in shows the email field and sends a code request", function()
  local s = guest()
  ok(has_field(Flow.items(s), "email"), "email field")
  s.fields.email.text = "a@b.co"
  local r = Flow.act(s, "submit")
  eq(r.kind, "send_code")
  eq(r.request.path, "api/me/code")
  eq(r.request.body, '{"email":"a@b.co","purpose":"sign_in"}')
  eq(Flow.answer(s, "send_code", 200, { resendAfterSeconds = 30 }), "confirm")
  eq(s.view, "code")
  ok(has_field(Flow.items(s), "code"), "code field")
end)

test("native: sign-up runs birthday -> email -> code with adult and news", function()
  local s = guest()
  Flow.act(s, "begin_create")
  eq(s.view, "birthday")
  s.fields.month.text, s.fields.year.text = "1", "1990"
  Flow.act(s, "birthday_next")
  eq(s.view, "details")
  ok(has_field(Flow.items(s), "email"), "email field")
  s.fields.email.text = "n@b.co"
  Flow.act(s, "toggle_news_opt_in")
  local r = Flow.act(s, "submit")
  eq(r.request.body, '{"email":"n@b.co","purpose":"sign_up","adult":true,"news":true}')
  Flow.answer(s, "send_code", 200, {})
  s.fields.code.text = "123456"
  local v = Flow.act(s, "submit")
  eq(v.kind, "verify")
  eq(v.request.path, "api/me/code/verify")
  eq(v.request.body, '{"email":"n@b.co","code":"123456"}')
  local body = { id = "m1", email = "n@b.co", created = true, token = "tok", expiresAt = "x" }
  eq(Flow.answer(s, "verify", 200, body), "member_changed")
  eq(s.member.id, "m1")
  eq(s.notice, Flow.ACCOUNT_READY)
end)

test("native: too-young birthday still blocks", function()
  local s = guest()
  Flow.act(s, "begin_create")
  s.fields.month.text, s.fields.year.text = "1", tostring(os.date("*t").year - 5)
  Flow.act(s, "birthday_next")
  eq(s.view, "too_young")
end)

test("native: no browser hand-off remains", function()
  eq(Flow.IN_BROWSER, nil)
  local s = guest()
  s.fields.email.text = "a@b.co"
  eq(Flow.act(s, "submit").browser, nil)
end)

test("native: native_session reads the token and member id", function()
  local t, id = Flow.native_session({ id = "m1", token = "tok" })
  eq(t, "tok"); eq(id, "m1")
  t, id = Flow.native_session({ member = { id = "m2" }, token = "t2" })
  eq(t, "t2"); eq(id, "m2")
  eq(Flow.native_session({ id = "m1" }), nil)
  eq(Flow.native_session({ token = "t" }), nil)
  eq(Flow.native_session(nil), nil)
end)

test("native: sign out of a native member goes to the account script", function()
  local s = Flow.new(true, "sign-in", 7)
  Flow.set_member(s, { member = { id = "m1", email = "a@b.co" } })
  eq(Flow.act(s, "sign_out").sign_out, true)
  eq(s.busy, false)
end)

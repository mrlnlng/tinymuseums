-- lua/account_flow.lua's phone-field behaviour: pasted codes and the once-per-code verify guard.
-- The delete-never-on-Enter case is not here yet: it conflicts with test/account_email_test.lua's
-- delete tests, which still call Flow.act(s, "submit") for the Delete button (reported in A2a).
local Flow = require "lua.account_flow"

local function guest()
  local s = Flow.new(false, "sign-in", 7)
  Flow.set_member(s, { member = nil })
  return s
end

-- A guest on the code screen, as if "Send code" had answered.
local function code_screen()
  local s = guest()
  s.fields.email.text = "v@x.y"
  eq(Flow.act(s, "submit").kind, "send_code")
  eq(Flow.answer(s, "send_code", 200, { resendAfterSeconds = 30 }), "confirm")
  return s
end

test("account flow: a pasted or autofilled code keeps its six digits and becomes ready", function()
  eq(Flow.code_digits("123 456"), "123456")
  eq(Flow.code_digits("123-456"), "123456")
  eq(Flow.code_digits(" 123 456 789 "), "123456")
  local s = code_screen()
  -- The page layer hands up raw text; the flow normalises it before it is ever ready.
  s.fields.code.text = "123 456"
  eq(Flow.code_ready(s), false)
  s.fields.code.text = Flow.code_digits("123-456")
  eq(s.fields.code.text, "123456")
  eq(Flow.code_ready(s), true)
  -- The input accepts a >6-character paste and the field caps it after normalising.
  eq(s.fields.code.max, 12)
end)

test("account flow: a code is verified once even when auto-submit and Enter both arrive", function()
  local s = code_screen()
  s.fields.code.text = "123456"
  local r = Flow.act(s, "submit")
  eq(r.kind, "verify")
  eq(r.request.path, "api/me/code/verify")
  eq(s.verify_code, "123456")
  -- The second key while the verify is in flight builds nothing.
  eq(Flow.act(s, "submit"), nil)
  -- Even a redraw that lost busy must not send this code again.
  s.busy = false
  eq(Flow.act(s, "submit"), nil)
  eq(s.busy_kind, "verify")
  -- A different code is a new verification.
  s.fields.code.text = "654321"
  eq(Flow.act(s, "submit").kind, "verify")
end)

test("account flow: a verify that fails offline is resent only by the button, never automatically", function()
  local s = code_screen()
  s.fields.code.text = "123456"
  eq(Flow.act(s, "submit").kind, "verify")
  eq(Flow.answer(s, "verify", 0, nil), "error")
  -- The field still holds the code after a network failure, so the page must not auto-submit it.
  eq(s.fields.code.text, "123456")
  eq(Flow.code_ready(s), false)
  -- The Verify button may resend them (the sixth-digit auto-submit stays off).
  eq(Flow.act(s, "submit").kind, "verify")
  eq(Flow.answer(s, "verify", 0, nil), "error")
  s.fields.code.text = "654321"
  eq(Flow.act(s, "submit").kind, "verify")
end)

test("year picker: the arrows turn one decade at a time and stop at 1900 and this decade", function()
  local today = { year = 2026, month = 12, day = 10 }
  eq(Flow.year_decade(nil, today), 2000)
  eq(Flow.year_decade(1995, today), 1990)
  eq(Flow.year_decade(1850, today), 1900)
  eq(Flow.year_decade(2040, today), 2020)
  local years = Flow.decade_years(2020, today)
  eq(years[1], 2020); eq(years[#years], 2026); eq(#years, 7)
  eq(#Flow.decade_years(1990, today), 10)

  local s = Flow.new(false, "create", 7)
  Flow.set_member(s, { member = nil })
  local function grid()
    for _, it in ipairs(Flow.items(s)) do if it.kind == "year_grid" then return it end end
  end
  eq(grid().decade, 2000)
  Flow.act(s, "decade_prev")
  eq(grid().decade, 1990); eq(grid().years[1], 1990); eq(grid().years[10], 1999)
  -- 1995 is three taps from the start: back a decade, then the year.
  Flow.act(s, "year_1995")
  eq(grid().year, 1995); eq(grid().decade, 1990)
  for _ = 1, 20 do Flow.act(s, "decade_prev") end
  eq(grid().decade, 1900)
  for _ = 1, 20 do Flow.act(s, "decade_next") end
  eq(grid().decade, math.floor(os.date("*t").year / 10) * 10)
  -- The pick stays while browsing other decades.
  eq(grid().year, 1995)
end)

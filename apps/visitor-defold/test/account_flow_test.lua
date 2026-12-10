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

test("account flow: a verify that fails offline is not retried by the same six digits", function()
  local s = code_screen()
  s.fields.code.text = "123456"
  eq(Flow.act(s, "submit").kind, "verify")
  eq(Flow.answer(s, "verify", 0, nil), "error")
  -- The field still holds the code after a network failure, so the page must not auto-submit it.
  eq(s.fields.code.text, "123456")
  eq(Flow.code_ready(s), false)
  eq(Flow.act(s, "submit"), nil)
  s.fields.code.text = "654321"
  eq(Flow.act(s, "submit").kind, "verify")
end)

-- BLOCKED (A2a conflict): the Delete button still uses the "submit" action, and Enter reaches the
-- same Flow.act(s, "submit"). The desired case is:
--   s.fields.delete.text = "123456"
--   eq(Flow.act(s, "submit"), nil)          -- Enter/Done builds nothing
--   eq(Flow.act(s, "delete").kind, "delete") -- only the Delete button sends
-- It needs the button action and the act branch below moved to "delete", plus
-- test/account_email_test.lua's delete cases (lines 263-272, 286) updated to call "delete" too.
-- That file is outside this worker's allowed files; see the A2a report instead of choosing.

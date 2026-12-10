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

test("year wheel: slow drags add up, the same both ways, and stay in range", function()
  local pitch = 34
  -- Eight touch moves of 8.5 px down: two rows, where each move on its own is under a row.
  local anchor, total = 100, 0
  for i = 1, 8 do
    local rows
    rows, anchor = Flow.wheel_rows(anchor, 100 + i * 8.5, pitch)
    total = total + rows
  end
  eq(total, 2)
  -- The same moves up turn it two rows the other way, not one row per move.
  anchor, total = 100, 0
  for i = 1, 8 do
    local rows
    rows, anchor = Flow.wheel_rows(anchor, 100 - i * 8.5, pitch)
    total = total + rows
  end
  eq(total, -2)
  -- Down shows earlier years; the top row never leaves the list.
  local years = Flow.birth_years({ year = 2026 })
  local top = Flow.year_top(years)
  eq(years[Flow.wheel_top(top, 3, #years)], years[top] - 3)
  eq(Flow.wheel_top(top, 500, #years), 1)
  eq(Flow.wheel_top(top, -500, #years), #years - Flow.WHEEL_ROWS + 1)
end)

test("year wheel: a flick turns it on, slows down and stops", function()
  local samples = { { t = 0, y = 300 }, { t = 0.016, y = 280 }, { t = 0.033, y = 255 }, { t = 0.05, y = 230 } }
  local v = Flow.fling_speed(samples, 0.06)
  ok(v and v < -1000, "an upward flick gives a fast upward speed")
  -- A finger that stopped before letting go, a slow drag, or moves all in one frame: no flick.
  eq(Flow.fling_speed(samples, 0.3), nil)
  eq(Flow.fling_speed({ { t = 0, y = 300 }, { t = 0.1, y = 295 } }, 0.1), nil)
  eq(Flow.fling_speed({ { t = 0.2, y = 300 }, { t = 0.2, y = 200 } }, 0.2), nil)
  -- 1500 px/s turns the wheel about 1500 / DECAY px (~11 rows) and then stops.
  local f, total, frames, going = Flow.fling_new(1500), 0, 0, true
  while going and frames < 600 do
    local rows
    rows, going = Flow.fling_step(f, 1 / 60, 34)
    total, frames = total + rows, frames + 1
  end
  ok(not going, "the flick ends")
  ok(total >= 9 and total <= 12, "a 1500 px/s flick turns about 11 rows, got " .. total)
  ok(frames < 120, "and settles within two seconds, took " .. frames .. " frames")
end)

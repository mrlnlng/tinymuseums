-- lua/account_flow.lua's phone-field behaviour: pasted codes and the once-per-code verify guard.
-- The delete-never-on-Enter case is not here yet: it conflicts with test/account_email_test.lua's
-- delete tests, which still call Flow.act(s, "submit") for the Delete button (reported in A2a).
local Flow = require "lua.account_flow"
local YearWheel = require "lua.year_wheel"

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

test("date wheel: it opens on January 2005 (or the picks) and a pick moves its column to it", function()
  local s = Flow.new(false, "create", 7)
  Flow.set_member(s, { member = nil })
  local function wheel()
    for _, it in ipairs(Flow.items(s)) do if it.kind == "date_wheel" then return it end end
  end
  local w = wheel()
  eq(w.years[1], 1900); eq(w.years[#w.years], os.date("*t").year)
  eq(w.year, nil); eq(w.month, nil)
  eq(w.years[s.year_pos], 2005); eq(s.month_pos, 1)
  Flow.act(s, "year_1995")
  eq(wheel().year, 1995); eq(wheel().years[s.year_pos], 1995)
  Flow.act(s, "month_9")
  eq(wheel().month, 9); eq(s.month_pos, 9)
  Flow.act(s, "month_13")
  eq(wheel().month, 9, "no 13th month")
  -- A redraw mid-glide keeps the wheels where they are.
  s.year_pos, s.month_pos = 50.4, 3.7
  eq(wheel().year, 1995); eq(s.year_pos, 50.4); eq(s.month_pos, 3.7)
end)

test("year wheel: a drag follows the finger 1:1 and stretches past the ends", function()
  local R = YearWheel.ROW
  near(YearWheel.drag_pos(10, 300, 300 - R, 100), 11, 1e-9)     -- finger up one row: one year later
  near(YearWheel.drag_pos(10, 300, 300 + 2 * R, 100), 8, 1e-9)  -- finger down two rows: two earlier
  near(YearWheel.drag_pos(10, 300, 300 + 3.5 * R, 100), 6.5, 1e-9) -- no rounding while dragging
  -- 3 rows past the first year moves only a fraction of that.
  local past = YearWheel.drag_pos(1, 300, 300 + 3 * R, 100)
  ok(past < 1 and past > -2, "stretches above the first year, less than the finger moved")
  near(past, 1 - 3 * YearWheel.STRETCH, 1e-9)
  ok(YearWheel.drag_pos(100, 300, 300 - 3 * R, 100) > 100, "stretches below the last year")
end)

test("year wheel: release speed comes from the last tenth of a second and is 0 once the finger stops", function()
  local R = YearWheel.ROW
  -- Finger moving up 10 rows per second: the list moves toward later years at 10 rows/s.
  local samples = {}
  for k = 0, 10 do samples[#samples + 1] = { t = k * 0.02, y = 500 - k * 0.02 * 10 * R } end
  near(YearWheel.speed(samples, 0.2), 10, 1e-6)
  -- Held still before letting go: no glide.
  eq(YearWheel.speed(samples, 0.2 + YearWheel.STALE + 0.01), 0)
  -- Every sample in one frame: no speed to read.
  eq(YearWheel.speed({ { t = 1, y = 0 }, { t = 1, y = 80 } }, 1), 0)
  -- A huge flick is capped.
  eq(YearWheel.speed({ { t = 0, y = 0 }, { t = 0.01, y = 4000 } }, 0.01), -YearWheel.MAX_SPEED)
end)

test("year wheel: a slow release snaps to the nearest row, a flick glides on and lands on a row", function()
  local t, rate = YearWheel.release(10.4, 1, 127)
  eq(t, 10); eq(rate, YearWheel.SNAP_RATE)
  t = YearWheel.release(10.6, 0, 127)
  eq(t, 11)
  -- 20 rows/s glides 7 rows on, starting at the release speed.
  t, rate = YearWheel.release(10, 20, 127)
  eq(t, 10 + math.floor(20 * YearWheel.PROJECT + 0.5))
  near((t - 10) * rate, 20, 1.5)
  t = YearWheel.release(10, -20, 127)
  eq(t, 10 - math.floor(20 * YearWheel.PROJECT + 0.5))
  -- A hard flick stops at the first and last years, and a stretched end springs back.
  eq(YearWheel.release(10, -YearWheel.MAX_SPEED, 127), 1)
  eq(YearWheel.release(120, YearWheel.MAX_SPEED, 127), 127)
  eq(YearWheel.release(0.3, 0, 127), 1)
  -- The glide eases in and arrives exactly on its row.
  local pos, done = 10, false
  for _ = 1, 600 do
    pos, done = YearWheel.step(pos, 17, YearWheel.SNAP_RATE, 1 / 60)
    ok(pos <= 17)
    if done then break end
  end
  ok(done); eq(pos, 17)
end)

test("year wheel: a tap picks the row under the finger, and the edge rows fade", function()
  local R = YearWheel.ROW
  eq(YearWheel.tapped(50, 0, 127), 50)
  eq(YearWheel.tapped(50, R, 127), 51)
  eq(YearWheel.tapped(50, -2 * R, 127), 48)
  eq(YearWheel.tapped(1, -2 * R, 127), 1)
  local rows = YearWheel.visible(50, 127)
  eq(#rows, 5); eq(rows[1].i, 48); eq(rows[5].i, 52)
  eq(#YearWheel.visible(50.5, 127), 6)
  eq(#YearWheel.visible(1, 127), 3)
  eq(YearWheel.alpha(0), 1)
  ok(YearWheel.alpha(1) > YearWheel.alpha(2) and YearWheel.alpha(2) > 0)
end)

test("account flow: the name field stops at the server's 20 characters and says so before Save", function()
  local s = guest()
  eq(s.fields.name.max, 20)
  for seed = 0, 64 * 64 - 1 do ok(#Flow.name_from_seed(seed) <= s.fields.name.max, Flow.name_from_seed(seed)) end
end)

-- The native account flow survives a close (lua/account_flow.lua snapshot/keep/revive). No Defold calls.
local Flow = require "lua.account_flow"

local function code_flow()
  local s = Flow.new(true, "sign-in", 7)
  Flow.set_member(s, { member = nil })
  s.fields.email.text = "a@b.co"
  Flow.act(s, "submit")
  Flow.answer(s, "send_code", 200, { resendAfterSeconds = 30 })
  s.fields.code.text = "123"
  return s
end

test("a half-done flow is kept and reused within 15 minutes", function()
  local s = code_flow()
  local saved = Flow.snapshot(s, 1000, 4)
  ok(saved, "snapshot")
  ok(Flow.keep(saved, 1000 + 899, 4, nil, false), "kept")
  ok(Flow.keep(saved, 1000 + 900, 4, "sign-in", false), "same mode kept at 15 min")
  eq(saved.state.view, "code")
  eq(saved.state.fields.code.text, "123")
end)

test("discarded when old, session moved, mode conflicts, or from_home differs", function()
  local saved = Flow.snapshot(code_flow(), 1000, 4)
  ok(not Flow.keep(saved, 1000 + 901, 4), "old")
  ok(not Flow.keep(saved, 999, 4), "clock back")
  ok(not Flow.keep(saved, 1001, 5), "version moved")
  ok(not Flow.keep(saved, 1001, 4, "create"), "mode conflict")
  ok(not Flow.keep(saved, 1001, 4, nil, true), "from_home differs")
  ok(not Flow.keep(nil, 1001, 4), "nothing held")
end)

test("a signed-in or finished flow is not held", function()
  local s = code_flow()
  Flow.set_member(s, { member = { id = "m1", email = "a@b.co" } })
  eq(Flow.snapshot(s, 1, 1), nil)
  local d = Flow.new(true, "sign-in", 7); d.deleted = true
  eq(Flow.snapshot(d, 1, 1), nil)
  local saved = { state = code_flow(), at = 1, version = 1 }
  saved.state.member = { id = "x" }
  ok(not Flow.keep(saved, 2, 1), "member appeared")
end)

test("revive clears busy and pending", function()
  local s = code_flow()
  s.busy, s.busy_kind, s.pending = true, "verify", { kind = "delete" }
  Flow.revive(s)
  eq(s.busy, false); eq(s.busy_kind, nil); eq(s.pending, nil)
  eq(s.fields.code.text, "123")
end)

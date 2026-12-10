local Voice = require "lua.voice"

test("a line babbles in order, at least a gap apart, and stops at the limit", function()
  local plan = Voice.plan("bram", string.rep("Welcome to Tiny Museum! ", 20))
  assert(#plan > 5)
  for i = 2, #plan do assert(plan[i].at - plan[i - 1].at >= Voice.GAP) end
  assert(plan[#plan].at <= Voice.LIMIT)
  assert(Voice.plan("bram", string.rep("hello ", 100), 4)[#plan + 1])
end)

test("punctuation and spaces are silent, and a sentence end is a pause", function()
  eq(#Voice.plan("bram", " ... !? "), 0)
  local plan = Voice.plan("bram", "no. no")
  assert(plan[2].at - plan[1].at > 0.2)
end)

test("each speaker has a steady pitch of their own", function()
  assert(Voice.pitch("bun") > Voice.pitch("moss"))
  eq(Voice.pitch("someone"), Voice.pitch("someone"))
  assert(Voice.pitch("someone") >= 0.85 and Voice.pitch("someone") <= 1.35)
end)

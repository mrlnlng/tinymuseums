-- lua/text_input.lua: TextInput.kb_lift, how far the card is lifted above the native keyboard.
local TextInput = require "lua.text_input"

test("kb_lift: a field that already clears the keyboard needs no lift", function()
  eq(TextInput.kb_lift(100, 300, 16, 50, 0), 0)
  eq(TextInput.kb_lift(284, 300, 16, 50, 0), 0) -- exactly the margin
end)

test("kb_lift: lifts so the field bottom is margin above the keyboard", function()
  eq(TextInput.kb_lift(350, 300, 16, 100, 0), 66)
end)

test("kb_lift: the card top is not pushed above the safe top", function()
  eq(TextInput.kb_lift(310, 300, 16, 40, 20), 20) -- wants 26, card top allows 20
end)

test("kb_lift: the field stays visible when the card top has to give way", function()
  eq(TextInput.kb_lift(350, 300, 16, 10, 10), 50)
  eq(TextInput.kb_lift(350, 300, 16, 5, 20), 50)
end)

test("kb_lift: inside the margin but below the keyboard line, the clamp may shrink the lift", function()
  eq(TextInput.kb_lift(295, 300, 16, 10, 10), 0)
end)

test("kb_lift: missing numbers give no lift", function()
  eq(TextInput.kb_lift(nil, 300, 16, 50, 0), 0)
  eq(TextInput.kb_lift(100, nil, 16, 50, 0), 0)
end)

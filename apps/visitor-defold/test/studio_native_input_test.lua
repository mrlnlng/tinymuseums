-- The installed app's Studio text fields: the pure helpers in lua/text_input.lua that studio.gui_script's
-- native path uses (append, backspace, length limit, Return, the read shape, what a field shows).
package.path = "./?.lua;" .. package.path
local TextInput = require "lua.text_input"
local Focus = require "lua.studio_focus"
local Doors = require "lua.studio_doors"

local FIELDS = Focus.SIGNIN_FIELDS
local email, password = FIELDS[1], FIELDS[2]
local title = Focus.PAINTING_FIELDS[1]
local lines = Doors.FIELDS[2]

test("typing appends to the field's value and Backspace removes one character", function()
  local v = {}
  TextInput.native_edit(v, email, "text", "ab")
  TextInput.native_edit(v, email, "text", "c")
  eq(v.email, "abc")
  TextInput.native_edit(v, email, "backspace")
  eq(v.email, "ab")
  TextInput.native_edit(v, email, "backspace"); TextInput.native_edit(v, email, "backspace")
  TextInput.native_edit(v, email, "backspace")
  eq(v.email, "", "Backspace on an empty field does nothing")
end)

test("a field stops at its max length, counting characters not bytes", function()
  local v = {}
  TextInput.native_edit(v, title, "text", ("x"):rep(119))
  TextInput.native_edit(v, title, "text", "\195\169\195\169\195\169") -- three é
  eq(#TextInput.chars(v.title), 120)
  eq(v.title:sub(-2), "\195\169")
  TextInput.native_edit(v, title, "text", "more")
  eq(#TextInput.chars(v.title), 120, "full field takes nothing")
end)

test("control characters are dropped like the web's text path", function()
  local v = {}
  TextInput.native_edit(v, email, "text", "a\nb\t\0c")
  eq(v.email, "abc")
end)

test("Return submits a one-line field and is a newline in a textarea", function()
  local v = { email = "a@b.c", lines = "one" }
  eq(TextInput.native_edit(v, email, "enter"), true)
  eq(v.email, "a@b.c")
  eq(TextInput.native_edit(v, lines, "enter"), false)
  eq(v.lines, "one\n")
  TextInput.native_edit(v, lines, "text", "two")
  eq(v.lines, "one\ntwo")
end)

test("the native read has the web read's shape: every field, '' when empty, and a key", function()
  local v = { email = "me@x.com" }
  local values, key = TextInput.native_read(FIELDS, v, "")
  eq(values.email, "me@x.com")
  eq(values.password, "")
  eq(key, "")
  local web, web_key = TextInput.parse_read(FIELDS, { "me@x.com", "", "" })
  eq(web.email, values.email); eq(web.password, values.password); eq(web_key, key)
  local none = TextInput.native_read(FIELDS, nil, nil)
  eq(none.email, ""); eq(none.password, "")
end)

test("seeding takes strings only, cut to max, keeping newlines", function()
  local v = TextInput.native_seed(Doors.FIELDS, { label = ("a"):rep(60), lines = "one\ntwo", junk = "x" })
  eq(#v.label, 40)
  eq(v.lines, "one\ntwo")
  local e = TextInput.native_seed(FIELDS, { email = 5 })
  eq(e.email, ""); eq(e.password, "")
end)

test("the keyboard kind follows the field", function()
  eq(TextInput.native_kind(email), "email")
  eq(TextInput.native_kind(password), "password")
  eq(TextInput.native_kind(title), "default")
  eq(TextInput.native_kind({ id = "n", keyboard = "number" }), "number")
  local g = { KEYBOARD_TYPE_DEFAULT = 1, KEYBOARD_TYPE_EMAIL = 2, KEYBOARD_TYPE_PASSWORD = 3, KEYBOARD_TYPE_NUMBER = 4 }
  eq(TextInput.keyboard_type(email, g), 2)
  eq(TextInput.keyboard_type(password, g), 3)
  eq(TextInput.keyboard_type(title, g), 1)
end)

test("what a field shows: placeholder, dots, the end of a long line, a caret", function()
  local w = function(s) return #TextInput.chars(s) * 10 end
  local s, hint = TextInput.native_shown(email, "", false, 100, w)
  eq(s, "Email"); eq(hint, true)
  s, hint = TextInput.native_shown(email, "", true, 100, w)
  eq(s, "|"); eq(hint, false)
  s = TextInput.native_shown(password, "abc", false, 100, w)
  eq(s, "\226\128\162\226\128\162\226\128\162")
  s = TextInput.native_shown(email, "abcdefghijklmnop", true, 100, w)
  eq(s, "hijklmnop|")
  s = TextInput.native_shown(lines, "one\ntwo", true, 100, w)
  eq(s, "one\ntwo|")
end)

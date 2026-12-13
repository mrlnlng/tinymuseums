-- Pure clipboard parsing for the native paste helpers. No Defold calls.
local Flow = require "lua.account_flow"

test("clipboard_code: plain, spaced, dashed and embedded in a mail", function()
  eq(Flow.clipboard_code("123456"), "123456")
  eq(Flow.clipboard_code("123 456"), "123456")
  eq(Flow.clipboard_code("123-456"), "123456")
  eq(Flow.clipboard_code("Your code is 123 456. It expires soon."), "123456")
  eq(Flow.clipboard_code("Your code is 654321"), "654321")
end)

test("clipboard_code: first of several wins, non-codes are nil", function()
  eq(Flow.clipboard_code("111111 then 222222"), "111111")
  eq(Flow.clipboard_code("order 12345678 and 12345"), nil)
  eq(Flow.clipboard_code("12 345 6"), nil)
  eq(Flow.clipboard_code(""), nil)
  eq(Flow.clipboard_code(nil), nil)
  eq(Flow.clipboard_code("no digits"), nil)
  eq(Flow.clipboard_code("order 12345678 code 424242"), "424242")
end)

test("clipboard_email: trimmed single address or nil", function()
  eq(Flow.clipboard_email("  a@b.co \n"), "a@b.co")
  eq(Flow.clipboard_email("Me@Example.com"), "Me@Example.com")
  eq(Flow.clipboard_email("a@b.co c@d.co"), nil)
  eq(Flow.clipboard_email("hello"), nil)
  eq(Flow.clipboard_email(""), nil)
  eq(Flow.clipboard_email(nil), nil)
end)

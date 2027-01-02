package.path = "./?.lua;" .. package.path
local N = require "lua.art_notes"

test("art notes format sale details and queue valid notes", function()
  local sold = N.view({ kind = "sold", body = { paintingTitle = "Blue Morning", price = 120, payout = 108 } })
  assert(sold.paragraphs[1]:find("Blue Morning", 1, true) and sold.paragraphs[1]:find("120 stamps", 1, true))
  assert(sold.paragraphs[2]:find("108 stamps", 1, true))
  assert(sold.title == "Blue Morning found a home" and sold.button == "Lovely, thank you")
  assert(#sold.card == 3 and sold.card[2].label:find("(10%)", 1, true) and sold.card[2].value == "-12" and sold.card[3].value == "+108")
  assert(N.view({ kind = "unsold", body = { paintingTitle = "Blue Morning" } }).card[1].value == "No fee")
  assert(N.view({ kind = "sold", body = { price = 1, payout = 0 } }).paragraphs[2]:find("allowance", 1, true))
  assert(N.view({ kind = "unsold", body = {} }).paragraphs[1]:find("your painting", 1, true))
  assert(#N.view({ kind = "mystery" }).paragraphs == 1 and #N.view(nil).paragraphs == 1)

  local q = N.queue({ notes = { { id = "b", kind = "sold" }, { id = "a", kind = "unsold" }, { kind = "sold" }, "x" } })
  assert(#q == 2 and q[1].id == "a" and q[2].id == "b", "oldest first, bad rows dropped")
  assert(N.find(q, "b").kind == "sold" and N.find(q, "zz") == nil and #N.queue(nil) == 0)
end)

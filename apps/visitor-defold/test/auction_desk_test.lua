package.path = "./?.lua;" .. package.path
local D = require "lua.auction_desk"
assert(D.range({ low = 80, high = 100 }) == "about 80-100 stamps" and D.range(nil) == "")
assert(D.lot_line({ status = "sold", price = 120, payout = 108 }) == "Sold for 120 stamps · 108 to you")
assert(D.lot_line({ status = "open" }) == "On show" and D.lot_line({ status = "unsold" }):find("No buyer", 1, true))
assert(D.error_text("hung"):find("wall", 1, true) and D.error_text("???"):find("didn't go through", 1, true))
local s = D.state({ allowanceLeft = 900, lots = { { id = "a", status = "open" }, { id = "b", status = "sold" }, "x" },
  paintings = { { id = "p" }, {} } })
assert(#s.lots == 2 and #s.paintings == 1 and s.allowance == 900 and D.open_count(s) == 1)
assert(D.state("x") == nil and #D.RESERVES == 4)
local n, word = D.stars({ low = 90, high = 130 })
assert(n == 4 and word == "Lovely" and D.stars(nil) == 0)
assert(D.reserve_line("fair", { low = 90, high = 130 }):find("about 94", 1, true) and D.reserve_line("none"):find("best offer", 1, true))
assert(D.reserve_name({ reserve = 93, appraisal = { low = 90, high = 130 } }) == "Fair")
print("auction_desk ok")

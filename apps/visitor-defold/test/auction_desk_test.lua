package.path = "./?.lua;" .. package.path
local Desk = require "lua.auction_desk"

test("auction desk validates state and formats dialogue", function()
  local state = assert(Desk.state({ price = 50, paintings = { { id = "a", title = "Sunny Hills" }, { id = "b" }, {} } }))
  assert(state.price == 50 and #state.paintings == 2 and state.paintings[2].title == "Untitled")
  assert(Desk.state({ paintings = {} }) == nil)
  assert(Desk.speech("pick", nil, state) == "Hello, artist! Which painting would you like to sell to me?")
  assert(Desk.speech("offer", state.paintings[1], state) == "Thank you for bringing me Sunny Hills! I can give you 50 stamps for it.")
  assert(Desk.speech("sold") == "Thank you! It will look wonderful in my gallery.")
  assert(Desk.speech("pick", nil, { paintings = {} }) == "Bring me a painting when you finish one!")
end)

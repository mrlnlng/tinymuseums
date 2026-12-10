-- lua/quest_route.lua: a letter's quest goes to the room that can answer it, or has no clean route.
local Route = require "lua.quest_route"
local Letters = require "lua.letters"

test("quest route: every letter has Wally's label, and a room when one is mapped", function()
  for _, letter in ipairs(Letters.LETTERS) do
    local room, label = Route.route(letter)
    local kind = letter.condition.kind
    eq(label, Letters.QUEST_LABEL[kind] or letter.title)
    if room then
      ok(room == "personal" or room == "hall" or room == "atelier" or room == "pond", kind .. " routes to " .. tostring(room))
    end
  end
  -- The gallery and pond quests route to the rooms that answer them; account creation has no room.
end)

test("quest route: furniture, cleaning and the calendar are personal; art and games are the hall", function()
  eq(Route.room("room-clean"), "personal")
  eq(Route.room("place-decoration"), "personal")
  eq(Route.room("calendar-claim"), "personal")
  eq(Route.room("view-artwork"), "hall")
  eq(Route.room("finish-minigame"), "hall")
  eq(Route.room("color-recall"), "hall")
  eq(Route.room("seasonal-item"), "hall")
  eq(Route.room("seasonal-items"), "hall")
  eq(Route.room("change-outfit"), "atelier")
  eq(Route.room("fish-caught"), "pond")
  eq(Route.room("account-created"), nil)
  eq(Route.room("email-signup"), nil)
  eq(Route.room("nonsense"), nil)
end)

test("quest route: labels and missing letters are safe", function()
  local letter = { title = "The wardrobe", condition = { kind = "change-outfit" } }
  eq(Route.label(letter), "Try on an outfit")
  eq(Route.label({ title = "Another letter", condition = { kind = "nonsense" } }), "Another letter")
  eq(Route.label(nil), nil)
  eq(Route.route(nil), nil)
end)

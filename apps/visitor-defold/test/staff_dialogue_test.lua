-- lua/staff_dialogue.lua: the new staff's branching lines (docs/staff-storyline.md), as data nodes
-- the GUI can step through. Actions are strings; context supplies letters, furniture, junk and tires.
local D = require "lua.staff_dialogue"

local function labels(node)
  local out = {}
  for i, c in ipairs(node.choices) do out[i] = c.label end
  return table.concat(out, "|")
end

local function choice(node, label)
  for i, c in ipairs(node.choices) do
    if c.label == label then return i, c end
  end
  error("no choice: " .. label)
end

test("staff dialogue: Percy delivers every letter, then offers the route or the mailbox", function()
  local LETTERS = {
    [0] = { "Special delivery! You must be the new owner. I'm Percy, the museum's mail pigeon.",
      "Every letter comes through me. Come find me anytime!" },
    [1] = { "Special delivery! Hmm, this one's sealed extra tight.",
      "I never read the mail, but you look curious. Go find out!" },
    [2] = { "Special delivery! Is that… glitter on the envelope?",
      "Have fun! I'd join you, but nothing ever fits a pigeon." },
    [3] = { "Special delivery! Brr, this one came in with the snow.",
      "Good luck out there! Bundle up." },
    [4] = { "Special delivery! Something jingles inside this one.",
      "Sounds like something exciting is waiting for you!" },
    [5] = { "Special delivery! Your very first letter upstairs.",
      "From now on, I'll keep your letters safe in your mailbox." },
    [6] = { "Special delivery! This envelope's a little lumpy. Something's tucked inside.",
      "Looks like you've got something new to do. Off you go!" },
    [7] = { "Special delivery! This one smells a little like pond water.",
      "Good luck out there! Mind the lily pads." },
    [8] = { "Special delivery! This one feels… important.",
      "I can't wait to see what comes next!" },
  }
  for letter_id = 0, 8 do
    local ctx = { letter_id = letter_id }
    local first = D.start("percy", ctx)
    eq(first.speaker, "Percy")
    eq(first.text, LETTERS[letter_id][1], "letter " .. letter_id .. " delivery")
    eq(labels(first), "Tap the envelope to open")
    eq(first.choices[1].action, "open_letter")

    local after = D.choose(first, 1, ctx)
    eq(after.speaker, "Percy")
    eq(after.text, LETTERS[letter_id][2], "letter " .. letter_id .. " after-reading")
    eq(labels(after), "Let's go!|Later")
    eq(after.choices[1].action, "route_quest")
    eq(after.choices[2].action, nil)

    local lets_go = D.choose(after, 1, ctx)
    eq(lets_go.text, "Wonderful! I'll fly ahead and show you the way.")
    eq(#lets_go.choices, 0, "Let's go shows the line, then routes")

    local member_later = D.choose(after, 2, { letter_id = letter_id, guest = false })
    eq(member_later.text, "No problem. It'll be waiting in your mailbox.")
    eq(#member_later.choices, 0, "Later ends the talk")

    local guest_later = D.choose(after, 2, { letter_id = letter_id, guest = true })
    eq(guest_later.text, "No problem. Come find me when you're ready.")
    local default_later = D.choose(after, 2, { letter_id = letter_id })
    if letter_id <= 4 then
      eq(default_later.text, "No problem. Come find me when you're ready.",
        "a demo letter with no account never mentions a mailbox")
    else
      eq(default_later.text, "No problem. It'll be waiting in your mailbox.")
    end
  end
  eq(D.start("percy", {}).text, LETTERS[0][1], "an unspecified letter is the first one")
end)

test("staff dialogue: Gus builds, sends on the quest, or just says hi", function()
  local start = D.start("gus", { quest_label = "Clean up your room" })
  eq(start.speaker, "Gus")
  eq(start.text, "Welcome back! (bows politely) How may I help you today?")
  eq(labels(start), "Build furniture|Help with a task|Just saying hi")
  eq(start.choices[1].action, "open_shop")
  eq(D.choose(start, 1, { quest_label = "Clean up your room" }), nil, "the shop takes over")

  eq(start.choices[2].action, "route_quest")
  local help = D.choose(start, 2, { quest_label = "Clean up your room" })
  eq(help.text, "Right this way! Clean up your room")
  eq(#help.choices, 0, "the route is already on its way")

  local hi = D.choose(start, 3, {})
  eq(hi.text, "Always a pleasure. Enjoy the museum!")
  eq(#hi.choices, 0)

  local built = D.gus_built("reading chair")
  eq(built.speaker, "Gus")
  eq(built.text, "Ned! Juno! We have a reading chair order! (tiny hammering) Ta-da! Built with five-star care. I do hope it's just what you wanted.")
  eq(#built.choices, 0)
  eq(D.gus_held().text, "Of course. I'll hold your order until you're ready.")
end)

test("staff dialogue: Ned and Juno each say their line and wave goodbye", function()
  local ned = D.start("ned", {})
  eq(ned.speaker, "Ned")
  eq(ned.text, "I carried a whole button today. By myself. Small but mighty!")
  eq(labels(ned), "Bye")
  eq(ned.choices[1].action, "close")

  local juno = D.start("juno", {})
  eq(juno.speaker, "Juno")
  eq(juno.text, "Tricky knot? Tiny screw? Leave it to Juno!")
  eq(labels(juno), "Bye")
  eq(juno.choices[1].action, "close")
end)

test("staff dialogue: Wade fishes, trades junk, and hides the old-tire branch", function()
  local ctx = {
    junk = { { id = "boot", label = "a boot", count = 1 }, { id = "tin-can", label = "a tin can", count = 2 } },
    has_tire = false,
  }
  local start = D.start("wade", ctx)
  eq(start.speaker, "Wade")
  eq(start.text, "Well hey there, friend! Come to fish, or come to trade?")
  eq(labels(start), "Fish|Trade|Bye")
  eq(start.choices[1].action, "open_fishing")
  eq(start.choices[2].action, "open_trade")
  local fish = D.choose(start, 1, ctx)
  eq(fish.text, "Grab a rod! Oh, and if you see a big golden fish down there… that one's mine.")
  eq(#fish.choices, 0)

  local trade = D.choose(start, 2, ctx)
  eq(trade.text, "Got some fish for me? I'll trade you stamps for them!")
  eq(labels(trade), "Trade a boot|Trade a tin can|No thanks")
  eq(trade.choices[1].action, "trade_junk:boot")
  eq(trade.choices[2].action, "trade_junk:tin-can")
  eq(trade.choices[3].action, nil)
  local traded = D.choose(trade, 1, ctx)
  eq(traded.text, "Pleasure doing business! Here are your stamps.")
  eq(#traded.choices, 0)

  local no_thanks = D.choose(trade, 3, ctx)
  eq(no_thanks.text, "No worries. Come back when your bucket's full!")

  local empty = D.choose(start, 2, { junk = {} })
  eq(empty.text, "No worries. Come back when your bucket's full!")
  eq(#empty.choices, 0)

  local with_tire = D.choose(start, 2, { junk = {}, has_tire = true })
  eq(labels(with_tire), "Trade old tire|No thanks")
  eq(with_tire.choices[1].action, "trade_tire")
  local tire = D.choose(with_tire, 1, { has_tire = true })
  eq(tire.text, "Whoa… is that a tire? (looks around) Shh. I know just the thing. (hands over a tire swing) Don't tell anyone where you got it!")
  eq(#tire.choices, 0)

  local plain = D.start("wade", { junk = {}, has_tire = false })
  eq(#D.choose(plain, 2, { junk = {}, has_tire = false }).choices, 0, "no tire, no secret")
  eq(D.choose(plain, 3, {}).text, "See ya, friend! Don't let the big one get away.")
  eq(D.wade_empty().text, "No worries. Come back when your bucket's full!")
  eq(D.wade_traded().text, "Pleasure doing business! Here are your stamps.")
  ok(D.wade_tire().text:find("tire swing", 1, true) ~= nil)
end)

test("staff dialogue: every node is speaker, filled text and choices; bad ids are data bugs", function()
  local nodes = {
    D.start("percy", { letter_id = 3 }), D.start("gus", { quest_label = "Visit the paintings" }),
    D.start("ned", {}), D.start("juno", {}), D.start("wade", {}), D.gus_built("a shelf"), D.gus_held(),
  }
  for _, node in ipairs(nodes) do
    ok(type(node.speaker) == "string" and #node.speaker > 0)
    ok(type(node.text) == "string" and #node.text > 0)
    ok(type(node.choices) == "table")
    ok(not node.text:find("{", 1, true), "placeholder left in " .. node.text)
    for _, c in ipairs(node.choices) do
      ok(type(c.label) == "string" and #c.label > 0)
      if c.action then ok(type(c.action) == "string") end
    end
  end
  eq(D.choose(D.start("ned", {}), 9, {}), nil, "an empty choice index ends")
  ok(not pcall(D.start, "nobody", {}), "unknown NPC errors")
  ok(not pcall(D.start, "percy", { letter_id = 99 }), "unknown letter errors")
end)

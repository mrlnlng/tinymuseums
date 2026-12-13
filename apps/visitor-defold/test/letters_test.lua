-- Vectors from docs/storyline/01 Quest Flow.md and 03 Staff Storyline.md, plus the slot rules the
-- member sync still shares with packages/core/src/slots/letters.test.ts.
local L = require "lua.letters"
local S = L

local function same(a, b)
  if a == b then return true end
  if type(a) ~= "table" or type(b) ~= "table" then return false end
  for k, v in pairs(a) do if not same(v, b[k]) then return false end end
  for k in pairs(b) do if a[k] == nil then return false end end
  return true
end

local function doc(overrides)
  local d = S.empty_slot()
  for k, v in pairs(overrides) do d[k] = v end
  return d
end

local function seq(n, f)
  local out = {}
  for i = 0, n - 1 do out[#out + 1] = f(i) end
  return out
end

local function ids_of(letters)
  local out = {}
  for i = 1, #letters do out[i] = letters[i].id end
  return out
end

local function welcome(account)
  return L.record_event(L.start_progress(account), "welcome")
end

local function through_letter_3(account)
  local p = welcome(account)
  for _, piece in ipairs({ "a", "b", "c" }) do p = L.record_event(p, "view-artwork", piece) end
  p = L.record_event(p, "color-recall", L.VALUES.score)
  p = L.record_event(p, "change-outfit")
  for _, item in ipairs({ "tree", "wreath", "star" }) do p = L.record_event(p, "seasonal-item", item) end
  return p
end

test("letters: all ten letters are data, with the demo/account split and the chain explicit", function()
  eq(#L.LETTERS, 10)
  local ids = { 0, 1, 2, 3, 4, 9, 5, 6, 7, 8 }
  same(ids_of(L.LETTERS), ids)
  for i = 1, #ids do eq(L.LETTERS[i].id, ids[i]) end
  same(seq(10, function(i) return L.LETTERS[i + 1].version end),
    { "demo", "demo", "demo", "demo", "demo", "account", "account", "account", "account", "account" })
  same(seq(10, function(i) return L.LETTERS[i + 1].title end), {
    "Visit the Permanent Collection", "Play a mini-game", "Try on an outfit or character",
    "Find the seasonal items", "Your room is waiting", "Paint something",
    "Clean up your room", "Place your first decoration", "Catch the fish of the day", "More doors",
  })
  for i = 1, #L.LETTERS do
    local letter = L.LETTERS[i]
    ok(letter.body:find("[Name]", 1, true), letter.id .. " body names the visitor")
    eq(letter.body:sub(-6), "\nWally")
    ok(#letter.title > 0)
    eq(letter.trigger.kind == "welcome" or letter.trigger.kind == "letter-complete", true)
  end
  for id = 1, 8 do
    if id ~= 5 then eq(L.letter_by_id(id).trigger.letter, id - 1) end
  end
  eq(L.letter_by_id(9).trigger.letter, 4)
  eq(L.letter_by_id(5).trigger.letter, 9)
  eq(L.letter_by_id(4).next, 9)
  eq(L.letter_by_id(9).next, 5)
  eq(L.letter_by_id(8).next, nil)
  eq(L.letter_by_id(8).condition.kind, "none")
  eq(L.letter_by_id(99), nil)
end)

test("letters: values are named config, not baked into the final copy", function()
  eq(L.VALUES.score, 5)
  eq(L.VALUES["fish of the day"], "crab")
  local one = L.letter_by_id(1).body
  local seven = L.letter_by_id(7).body
  ok(one:find("{score}", 1, true) ~= nil)
  ok(seven:find("{fish of the day}", 1, true) ~= nil)
  eq(L.fill_values("{score} and {fish of the day}"), "5 and crab")
  eq(L.fill_name("{score}, [Name]!", "Ada"), "5, Ada!")
  for _, letter in ipairs(L.LETTERS) do
    local filled = L.fill_name(letter.body, "Ada")
    ok(filled:find("[Name]", 1, true) == nil, "name left in letter " .. letter.id)
    ok(filled:find("{score}", 1, true) == nil, "score left in letter " .. letter.id)
    ok(filled:find("{fish of the day}", 1, true) == nil, "fish left in letter " .. letter.id)
  end
end)

test("letters: letter 0 waits for Peanut's welcome event", function()
  local progress = L.start_progress()
  same(progress.delivered, {})
  eq(L.current_letter(progress), nil)
  progress = L.record_event(progress, "welcome")
  same(progress.delivered, { 0 })
  same(progress.completed, {})
  eq(L.current_letter(progress).id, 0)
end)

test("letters: three distinct artwork info cards complete letter 0 and deliver letter 1", function()
  local progress = welcome()
  progress = L.record_event(progress, "view-artwork", "piece-a")
  progress = L.record_event(progress, "view-artwork", "piece-b")
  progress = L.record_event(progress, "view-artwork", "piece-a") -- same card again
  same(progress.completed, {})
  eq(progress.counters["view-artwork"], 2)
  local view = L.quest_view(progress, L.letter_by_id(0))
  eq(view.done, 2)
  eq(view.count, 3)
  eq(view.text, "view-artwork")
  eq(view.completed, false)

  progress = L.record_event(progress, "view-artwork", "piece-c")
  same(progress.completed, { 0 })
  same(progress.delivered, { 0, 1 })
  eq(L.quest_view(progress, L.letter_by_id(0)).done, 3)
  eq(L.quest_view(progress, L.letter_by_id(0)).completed, true)
end)

test("letters: any finished mini-game completes letter 1", function()
  for _, kind in ipairs({ "color-recall", "finish-minigame" }) do
    local progress = welcome()
    for _, piece in ipairs({ "a", "b", "c" }) do progress = L.record_event(progress, "view-artwork", piece) end
    progress = L.record_event(progress, kind, 0)
    same(progress.completed, { 0, 1 })
    same(progress.delivered, { 0, 1, 2 })
    ok(L.record_event(progress, kind, 9) == progress)
  end
end)

test("letters: an outfit change completes letter 2 and three distinct seasonal items complete 3", function()
  local progress = welcome()
  for _, piece in ipairs({ "a", "b", "c" }) do progress = L.record_event(progress, "view-artwork", piece) end
  progress = L.record_event(progress, "color-recall", L.VALUES.score)
  progress = L.record_event(progress, "change-outfit")
  same(progress.completed, { 0, 1, 2 })
  same(progress.delivered, { 0, 1, 2, 3 })

  progress = L.record_event(progress, "seasonal-item", "tree")
  progress = L.record_event(progress, "seasonal-item", "tree")
  same(progress.completed, { 0, 1, 2 })
  eq(progress.counters["seasonal-item"], 1)
  progress = L.record_event(progress, "seasonal-item", "wreath")
  progress = L.record_event(progress, "seasonal-item", "star")
  same(progress.completed, { 0, 1, 2, 3 })
  same(progress.delivered, { 0, 1, 2, 3, 4 })
end)

test("letters: a guest finishing the demo keeps letter 4, and letter 9 waits for the account", function()
  local guest = through_letter_3(false)
  same(guest.delivered, { 0, 1, 2, 3, 4 })
  guest = L.record_event(guest, "account-created")
  same(guest.completed, { 0, 1, 2, 3, 4 })
  same(guest.delivered, { 0, 1, 2, 3, 4 }, "account-only letters are not delivered to guests")

  local member = L.settle(L.from_slot(L.merge_slot(L.empty_slot(), L.to_slot(guest))))
  same(member.delivered, { 0, 1, 2, 3, 4, 9 })
  same(member.completed, { 0, 1, 2, 3, 4 })
  eq(L.current_letter(member).id, 9)
end)

test("letters: a guest who completes letter 4 gets letter 9 next, not 5", function()
  local guest = through_letter_3(false)
  guest = L.record_event(guest, "account-created")
  same(guest.completed, { 0, 1, 2, 3, 4 })
  local member = L.settle(L.from_slot(L.merge_slot(L.empty_slot(), L.to_slot(guest))))
  same(member.delivered, { 0, 1, 2, 3, 4, 9 })
  eq(L.current_letter(member).id, 9)
end)

test("letters: an account made earlier makes letter 4 complete as soon as it is delivered", function()
  local progress = welcome(true)
  for _, piece in ipairs({ "a", "b", "c" }) do progress = L.record_event(progress, "view-artwork", piece) end
  progress = L.record_event(progress, "account-created")
  same(progress.completed, { 0 })
  progress = L.record_event(progress, "color-recall", L.VALUES.score)
  progress = L.record_event(progress, "change-outfit")
  for _, item in ipairs({ "tree", "wreath", "star" }) do progress = L.record_event(progress, "seasonal-item", item) end
  same(progress.completed, { 0, 1, 2, 3, 4 })
  same(progress.delivered, { 0, 1, 2, 3, 4, 9 })
end)

test("letters: the account is offered only once letter 4 has arrived", function()
  local progress = welcome()
  eq(L.account_invite_ready(progress), false)
  for _, piece in ipairs({ "a", "b", "c" }) do progress = L.record_event(progress, "view-artwork", piece) end
  progress = L.record_event(progress, "color-recall", L.VALUES.score)
  progress = L.record_event(progress, "change-outfit")
  for _, item in ipairs({ "tree", "wreath" }) do progress = L.record_event(progress, "seasonal-item", item) end
  eq(L.account_invite_ready(progress), false, "still before the third seasonal item")
  progress = L.record_event(progress, "seasonal-item", "star")
  eq(L.account_invite_ready(progress), true, "letter 4 has arrived")
end)

test("letters: room cleaning is free only while letter 5 is the active quest", function()
  local progress = through_letter_3(true)
  progress = L.record_event(progress, "account-created")
  progress = L.record_event(progress, "paint-signed")
  eq(L.current_letter(progress).id, 5)
  eq(L.room_cleaning_free(progress), true)
  progress = L.record_event(progress, "room-clean")
  same(progress.completed, { 0, 1, 2, 3, 4, 9, 5 })
  same(progress.delivered, { 0, 1, 2, 3, 4, 9, 5, 6 })
  eq(L.room_cleaning_free(progress), false)
  eq(L.room_cleaning_free(welcome()), false)
end)

test("letters: placing a decoration then only the configured fish completes 6 and 7", function()
  local progress = through_letter_3(true)
  progress = L.record_event(progress, "account-created")
  progress = L.record_event(progress, "paint-signed")
  progress = L.record_event(progress, "room-clean")
  progress = L.record_event(progress, "place-decoration")
  same(progress.completed, { 0, 1, 2, 3, 4, 9, 5, 6 })
  same(progress.delivered, { 0, 1, 2, 3, 4, 9, 5, 6, 7 })

  local wrong = L.record_event(progress, "fish-caught", "golden fish")
  ok(wrong == progress, "Wade's golden fish is not the fish of the day")
  progress = L.record_event(progress, "fish-caught", L.VALUES["fish of the day"])
  same(progress.completed, { 0, 1, 2, 3, 4, 9, 5, 6, 7 })
  same(progress.delivered, { 0, 1, 2, 3, 4, 9, 5, 6, 7, 8 })
  eq(L.current_letter(progress).id, 8)
  eq(L.quest_view(progress, L.letter_by_id(8)).done, 0)
end)

test("letters: a repeated event is idempotent, counted and plain alike", function()
  local cleaned = L.record_event(welcome(), "welcome")
  ok(L.record_event(cleaned, "welcome") == cleaned)

  local progress = welcome()
  for _, piece in ipairs({ "a", "b", "c" }) do progress = L.record_event(progress, "view-artwork", piece) end
  progress = L.record_event(progress, "color-recall", L.VALUES.score)
  progress = L.record_event(progress, "change-outfit")
  local before = progress
  ok(L.record_event(progress, "change-outfit") == before)
  ok(L.record_event(progress, "view-artwork", "a") == before)
end)

test("letters: unknown kinds and malformed details change nothing", function()
  local progress = welcome()
  ok(L.record_event(progress, "not-a-kind") == progress)
  ok(L.record_event(progress, "view-artwork") == progress)
  ok(L.record_event(progress, "fish-caught", "bass") == progress)
end)

test("letters: opening a letter is recorded once and does not invent a next letter", function()
  local progress = welcome()
  progress = L.open_letter_progress(progress, 0)
  same(progress.opened, { 0 })
  ok(L.open_letter_progress(progress, 0) == progress)
  ok(L.open_letter_progress(progress, 3) == progress)
  same(ids_of(L.unopened_letters(progress)), {})
  same(progress.delivered, { 0 })
end)

test("letters: empty progress has no delivered letters", function()
  same(L.empty_progress().delivered, {})
  eq(L.empty_progress().account, false)
  eq(L.current_letter(L.empty_progress()), nil)
  same(L.unopened_letters(L.empty_progress()), {})
end)

test("letters: a member's local letters become a slot doc the server accepts, and come back the same", function()
  local local_progress = {
    version = 1,
    account = true,
    delivered = { 1, 0 },
    opened = { 0 },
    completed = { 0 },
    counters = { ["view-artwork"] = 3, ["color-recall"] = 1 },
    seen = { ["view-artwork"] = { "b2", "a1", "a1" } },
  }
  local slot = S.to_slot(local_progress)
  ok(S.parse_slot(slot) ~= nil)
  same(slot.delivered, { 0, 1 })
  same(slot.seen["view-artwork"], { "b2", "a1" })
  local back = S.from_slot(S.merge_slot(S.empty_slot(), slot))
  same(back.delivered, { 0, 1 })
  same(back.counters, { ["view-artwork"] = 3, ["color-recall"] = 1 })
  same(back.seen, { ["view-artwork"] = { "a1", "b2" } })
  eq(back.account, true)
end)

test("letters: to_slot drops invalid kinds and counts, sorts ids and de-duplicates seen", function()
  local progress = S.empty_progress()
  progress.delivered = { 2, 0, 2 }
  progress.counters = { ["room-clean"] = 1, ["Bad Kind"] = 2, ["view-artwork"] = "x" }
  progress.seen = { ["view-artwork"] = { "b", "a", "b" }, ["Bad Kind"] = { "x" }, ["seasonal-item"] = "no" }
  local slot = S.to_slot(progress)
  same(slot.delivered, { 0, 2 })
  same(slot.counters, { ["room-clean"] = 1 })
  same(slot.seen, { ["view-artwork"] = { "b", "a" } })
  ok(S.parse_slot(slot) ~= nil)
end)

test("letters: the upload is idempotent: merging the same local progress twice changes nothing", function()
  local local_progress = {
    version = 1,
    account = true,
    delivered = { 0, 1 },
    opened = { 0, 1 },
    completed = { 0 },
    counters = { ["view-artwork"] = 3 },
    seen = { ["view-artwork"] = { "a", "b", "c" } },
  }
  local once = S.merge_slot(S.empty_slot(), S.to_slot(local_progress))
  same(S.merge_slot(once, S.to_slot(local_progress)), once)
end)

test("letters: letters this build does not know stay in the slot but are not shown", function()
  local slot = S.empty_slot()
  slot.delivered = { 0, 200 }
  same(S.from_slot(slot).delivered, { 0 })
end)

test("letters: a letter opened or completed on any device stays so, and counters keep the higher value", function()
  local phone = doc({
    delivered = { 0, 1 },
    opened = { 0, 1 },
    completed = { 0 },
    counters = { ["view-artwork"] = 3, ["color-recall"] = 1 },
  })
  local laptop = doc({
    delivered = { 0, 2, 1 },
    opened = { 0 },
    completed = { 0, 1 },
    counters = { ["view-artwork"] = 1, ["change-outfit"] = 1 },
  })
  same(S.merge_slot(phone, laptop), {
    delivered = { 0, 1, 2 },
    opened = { 0, 1 },
    completed = { 0, 1 },
    counters = { ["change-outfit"] = 1, ["color-recall"] = 1, ["view-artwork"] = 3 },
    seen = {},
  })
end)

test("letters: repeating an upload changes nothing", function()
  for i = 1, #S.SAMPLES do
    local sample = S.SAMPLES[i]
    local once = S.merge_slot(S.empty_slot(), sample)
    same(S.merge_slot(once, sample), once)
  end
end)

test("letters: seen details are a sorted union, capped so the slot stays small", function()
  local function many(prefix)
    local out = {}
    for i = 0, S.SEEN_CAP - 1 do out[#out + 1] = prefix .. string.format("%02d", i) end
    return out
  end
  local merged = S.merge_slot(
    doc({ seen = { ["view-artwork"] = many("a") } }),
    doc({ seen = { ["view-artwork"] = many("b") } })
  )
  eq(#merged.seen["view-artwork"], S.SEEN_CAP)
  same(merged.seen["view-artwork"], many("a"))
  ok(S.parse_slot(merged) ~= nil)
end)

test("letters: parse refuses what the slot cannot hold", function()
  ok(S.parse_slot(S.empty_slot()) ~= nil)
  eq(S.parse_slot(doc({ extra = 1 })), nil)
  eq(S.parse_slot({ {}, {}, {}, {}, {} }), nil)
  local missing = S.empty_slot()
  missing.delivered = nil
  eq(S.parse_slot(missing), nil)
  eq(S.parse_slot(doc({ delivered = { 0, 0 } })), nil)
  eq(S.parse_slot(doc({ delivered = { -1 } })), nil)
  eq(S.parse_slot(doc({ opened = { 1.5 } })), nil)
  eq(S.parse_slot(doc({ completed = { 256 } })), nil)
  eq(S.parse_slot(doc({ delivered = { [1] = 0, [3] = 1 } })), nil)
  eq(S.parse_slot(doc({ counters = { ["Bad Kind"] = 1 } })), nil)
  eq(S.parse_slot(doc({ counters = { ["room-clean"] = -1 } })), nil)
  eq(S.parse_slot(doc({ counters = { ["room-clean"] = 1.5 } })), nil)
  eq(S.parse_slot(doc({ counters = { ["room-clean"] = 1000001 } })), nil)
  eq(S.parse_slot(doc({ counters = { 1, 2 } })), nil)
  eq(S.parse_slot(doc({ seen = { ["view-artwork"] = { "a", "a" } } })), nil)
  eq(S.parse_slot(doc({ seen = { ["view-artwork"] = { "" } } })), nil)
  eq(S.parse_slot(doc({ seen = { ["view-artwork"] = { string.rep("x", 49) } } })), nil)
  eq(S.parse_slot(doc({ seen = { ["view-artwork"] = "a" } })), nil)
end)

test("letters: parse enforces the slot's caps", function()
  local ids = seq(65, function(i) return i end)
  eq(S.parse_slot(doc({ delivered = ids })), nil)
  eq(S.parse_slot(doc({ delivered = seq(64, function(i) return i end) })) ~= nil, true)

  local counters = {}
  for i = 1, 17 do counters["kind-" .. string.char(96 + i)] = 1 end
  eq(S.parse_slot(doc({ counters = counters })), nil)
  local seen = {}
  for i = 1, 5 do seen["kind-" .. string.char(96 + i)] = { "x" } end
  eq(S.parse_slot(doc({ seen = seen })), nil)
  local details = {}
  for i = 1, 17 do details[#details + 1] = "d" .. i end
  eq(S.parse_slot(doc({ seen = { ["view-artwork"] = details } })), nil)
  local long_kind = "a" .. string.rep("b", 31)
  ok(S.parse_slot(doc({ counters = { [long_kind] = 1 } })) ~= nil)
  eq(S.parse_slot(doc({ counters = { [long_kind .. "b"] = 1 } })), nil)
end)

test("letters: merging caps ids at the slot limit", function()
  local a_ids, b_ids = {}, {}
  for i = 0, 63 do
    a_ids[#a_ids + 1] = i * 2
    b_ids[#b_ids + 1] = i * 2 + 1
  end
  local merged = S.merge_slot(doc({ delivered = a_ids }), doc({ delivered = b_ids }))
  eq(#merged.delivered, S.MAX_LETTERS)
  same(merged.delivered, seq(64, function(i) return i end))
end)

test("letters: the largest doc parse accepts fits the slot after merging", function()
  local letters = "abcdefghijklmnop"
  local counters = {}
  for i = 1, 16 do counters["kind-" .. letters:sub(i, i)] = 1000000 end
  local seen = {}
  for i = 1, 4 do
    local key = "kind-" .. ("abcd"):sub(i, i)
    local list = {}
    for j = 0, S.SEEN_CAP - 1 do
      list[#list + 1] = string.rep("x", 46) .. string.format("%02d", j)
    end
    seen[key] = list
  end
  local big = doc({
    delivered = seq(64, function(i) return i * 3 end),
    opened = seq(64, function(i) return i * 3 + 1 end),
    completed = seq(64, function(i) return i * 3 + 2 end),
    counters = counters,
    seen = seen,
  })
  ok(S.parse_slot(big) ~= nil)
  local merged = S.merge_slot(big, big)
  ok(#S.encode_slot(merged) <= S.MAX_BYTES)
end)

test("letters: encode_slot writes empty maps as objects and escapes JSON strings", function()
  local json = S.encode_slot(S.to_slot(S.empty_progress()))
  ok(json:find('"delivered":[]', 1, true))
  ok(json:find('"counters":{}', 1, true))
  ok(json:find('"seen":{}', 1, true))
  eq(json:find('"counters":[]', 1, true), nil)

  local progress = S.empty_progress()
  progress.counters["room-clean"] = 1
  progress.seen["view-artwork"] = { 'a"b\\c\nd\te\1' }
  local encoded = S.encode_slot(S.to_slot(progress))
  ok(encoded:find('"counters":{"room-clean":1}', 1, true))
  ok(encoded:find('"seen":{"view-artwork":["a\\"b\\\\c\\nd\\te\\u0001"]}', 1, true))
end)

test("letters: the room's start message no longer delivers letter 0 by itself", function()
  local p = L.ensure_started(L.empty_progress())
  same(p.delivered, {})
  p = L.record_event(p, "welcome")
  p = L.ensure_started(p)
  eq(p.delivered[1], 0)
end)

test("letters: a slot read back is settled, as memberProgress does", function()
  local doc = {
    delivered = { 0 },
    opened = {},
    completed = {},
    counters = { ["view-artwork"] = 3 },
    seen = { ["view-artwork"] = { "a", "b", "c" } },
  }
  local p = L.settle(L.from_slot(doc))
  same(p.completed, { 0 })
  eq(p.delivered[2], 1)
end)

test("letters: a guest's device record keeps the active letter and counters, and is not an account", function()
  local p = welcome()
  p = L.record_event(p, "view-artwork", "piece-a")
  p = L.record_event(p, "view-artwork", "piece-b")
  p = L.open_letter_progress(p, 0)
  local doc = L.to_guest_slot(p)
  eq(doc.version, 1)
  eq(doc.account, nil)

  local back = L.parse_guest(doc)
  ok(back ~= nil)
  eq(back.account, false)
  same(back.delivered, p.delivered)
  same(back.opened, p.opened)
  same(back.counters, p.counters)
  same(back.seen, p.seen)
  eq(L.current_letter(back).id, 0)
  eq(L.quest_view(back, L.letter_by_id(0)).done, 2)

  -- The web's guest record carries a version too; an unknown version or a malformed slot is refused.
  local web = { version = 1, delivered = p.delivered, opened = p.opened, completed = p.completed,
    counters = p.counters, seen = p.seen }
  ok(L.parse_guest(web) ~= nil)
  eq(L.parse_guest({ version = 2, delivered = {}, opened = {}, completed = {}, counters = {}, seen = {} }), nil)
  eq(L.parse_guest({ delivered = {} }), nil)
  eq(L.parse_guest(nil), nil)
end)

test("letters: a member skips letter 4 (the account letter) and gets letter 9", function()
  local p = through_letter_3(true)
  local waiting = L.unopened_letters(p)
  for _, l in ipairs(waiting) do ok(l.id ~= 4, "letter 4 must not wait for a member") end
  same(p.completed, { 0, 1, 2, 3, 4 })
  same(p.delivered, { 0, 1, 2, 3, 4, 9 })
  eq(L.current_letter(p).id, 9)
end)

test("letters: signing a painting completes letter 9 and delivers letter 5", function()
  local p = through_letter_3(true)
  p = L.record_event(p, "paint-signed")
  same(p.completed, { 0, 1, 2, 3, 4, 9 })
  same(p.delivered, { 0, 1, 2, 3, 4, 9, 5 })
  eq(L.current_letter(p).id, 5)
  eq(L.quest_view(p, L.letter_by_id(9)).completed, true)
end)

test("letters: paint-signed is an accepted event and its counter round-trips through a slot", function()
  local p = L.record_event(welcome(), "paint-signed")
  eq(p.counters["paint-signed"], 1)
  ok(L.record_event(p, "paint-signed") == p)
  local slot = S.to_slot(p)
  same(slot.counters, { ["paint-signed"] = 1 })
  ok(S.parse_slot(slot) ~= nil)
  local back = S.from_slot(slot)
  same(back.counters, { ["paint-signed"] = 1 })
end)

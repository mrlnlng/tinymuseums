-- Vectors from apps/web/src/features/rooms/personal/letters.test.ts,
-- apps/web/src/features/letters/sync.test.ts and packages/core/src/slots/letters.test.ts.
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

local function has_value(list, value)
  for i = 1, #list do if list[i] == value then return true end end
  return false
end

test("letters: all eight letters are data, available flags and chain are explicit", function()
  eq(#L.LETTERS, 8)
  same(ids_of(L.LETTERS), { 0, 1, 2, 3, 4, 5, 6, 7 })
  same(seq(8, function(i) return L.LETTERS[i + 1].available end),
    { true, true, true, true, true, false, false, false })
  for i = 1, #L.LETTERS do
    local letter = L.LETTERS[i]
    ok(letter.body:find("[Name]", 1, true), letter.id .. " body names the visitor")
    eq(letter.body:sub(-6), "\nWally")
    ok(#letter.title > 0)
  end
  eq(L.letter_by_id(0).next, 1)
  eq(L.letter_by_id(4).next, 5)
  eq(L.letter_by_id(7).next, nil)
  eq(L.letter_by_id(99), nil)
  local one = L.letter_by_id(1)
  eq(L.fill_name(one.body, "Ada"), (one.body:gsub("%[Name%]", "Ada", 1)))
  eq(L.fill_name("[Name] and [Name]", "Ada"), "Ada and Ada")
end)

test("letters: letter 0 arrives at the start, before any quest event", function()
  local progress = L.start_progress()
  same(progress.delivered, { 0 })
  same(progress.completed, {})
  same(ids_of(L.unopened_letters(progress)), { 0 })
  eq(L.current_letter(progress).id, 0)
end)

test("letters: cleaning the room completes letter 0 and hands over letter 1", function()
  local progress = L.record_event(L.start_progress(), "room-clean")
  same(progress.completed, { 0 })
  same(progress.delivered, { 0, 1 })
  eq(L.current_letter(progress).id, 1)
  same(ids_of(L.unopened_letters(progress)), { 0, 1 })
end)

test("letters: placing a decoration completes letter 1 and hands over letter 2", function()
  local cleaned = L.record_event(L.start_progress(), "room-clean")
  local decorated = L.record_event(cleaned, "place-decoration")
  same(decorated.completed, { 0, 1 })
  same(decorated.delivered, { 0, 1, 2 })
end)

test("letters: viewing artwork counts distinct pieces and needs three", function()
  local progress = L.record_event(L.start_progress(), "room-clean")
  progress = L.record_event(progress, "place-decoration")
  progress = L.record_event(progress, "view-artwork", "piece-a")
  progress = L.record_event(progress, "view-artwork", "piece-b")
  same(progress.completed, { 0, 1 })
  eq(progress.counters["view-artwork"], 2)
  local view = L.quest_view(progress, L.letter_by_id(2))
  eq(view.done, 2)
  eq(view.count, 3)
  eq(view.text, "view-artwork")
  eq(view.completed, false)

  progress = L.record_event(progress, "view-artwork", "piece-c")
  same(progress.completed, { 0, 1, 2 })
  same(progress.delivered, { 0, 1, 2, 3 })
  eq(L.quest_view(progress, L.letter_by_id(2)).done, 3)
  eq(L.quest_view(progress, L.letter_by_id(2)).completed, true)
end)

test("letters: a plain quest view caps at one", function()
  local progress = L.start_progress()
  eq(L.quest_view(progress, L.letter_by_id(0)).done, 0)
  eq(L.quest_view(progress, L.letter_by_id(0)).count, nil)
  progress = L.record_event(progress, "room-clean")
  eq(L.quest_view(progress, L.letter_by_id(0)).done, 1)
end)

test("letters: the chain stops at the first unavailable letter", function()
  local progress = L.start_progress()
  progress = L.record_event(progress, "room-clean")
  progress = L.record_event(progress, "place-decoration")
  for _, piece in ipairs({ "a", "b", "c" }) do
    progress = L.record_event(progress, "view-artwork", piece)
  end
  progress = L.record_event(progress, "finish-minigame")
  progress = L.record_event(progress, "change-outfit")
  same(progress.completed, { 0, 1, 2, 3, 4 })
  same(progress.delivered, { 0, 1, 2, 3, 4 })
  eq(has_value(progress.delivered, 5), false)
end)

test("letters: a repeated event is idempotent, counted and plain alike", function()
  local cleaned = L.record_event(L.start_progress(), "room-clean")
  local again = L.record_event(cleaned, "room-clean")
  ok(again == cleaned)

  local progress = L.record_event(L.start_progress(), "room-clean")
  progress = L.record_event(progress, "place-decoration")
  progress = L.record_event(progress, "view-artwork", "piece-a")
  local duplicate = L.record_event(progress, "view-artwork", "piece-a")
  ok(duplicate == progress)
  eq(duplicate.counters["view-artwork"], 1)
end)

test("letters: an early event is kept and completes as soon as its letter arrives", function()
  local progress = L.record_event(L.start_progress(), "place-decoration")
  same(progress.delivered, { 0 })
  progress = L.record_event(progress, "room-clean")
  same(progress.completed, { 0, 1 })
  same(progress.delivered, { 0, 1, 2 })
end)

test("letters: opening a letter is recorded once and does not invent an unavailable next letter", function()
  local progress = L.start_progress()
  progress = L.open_letter_progress(progress, 0)
  same(progress.opened, { 0 })
  ok(L.open_letter_progress(progress, 0) == progress)
  ok(L.open_letter_progress(progress, 3) == progress)
  same(ids_of(L.unopened_letters(progress)), { 1 })
end)

test("letters: empty progress has no delivered letters", function()
  same(L.empty_progress().delivered, {})
  eq(L.current_letter(L.empty_progress()), nil)
  same(L.unopened_letters(L.empty_progress()), {})
end)

test("letters: a member's local letters become a slot doc the server accepts, and come back the same", function()
  local local_progress = {
    version = 1,
    delivered = { 1, 0 },
    opened = { 0 },
    completed = { 0 },
    counters = { ["room-clean"] = 1, ["view-artwork"] = 2 },
    seen = { ["view-artwork"] = { "b2", "a1", "a1" } },
  }
  local slot = S.to_slot(local_progress)
  ok(S.parse_slot(slot) ~= nil)
  same(slot.delivered, { 0, 1 })
  same(slot.seen["view-artwork"], { "b2", "a1" })
  local back = S.from_slot(S.merge_slot(S.empty_slot(), slot))
  same(back.delivered, { 0, 1 })
  same(back.counters, { ["room-clean"] = 1, ["view-artwork"] = 2 })
  same(back.seen, { ["view-artwork"] = { "a1", "b2" } })
end)

test("letters: to_slot drops invalid kinds and counts, sorts ids and de-duplicates seen", function()
  local progress = S.empty_progress()
  progress.delivered = { 2, 0, 2 }
  progress.counters = { ["room-clean"] = 1, ["Bad Kind"] = 2, ["view-artwork"] = "x" }
  progress.seen = { ["view-artwork"] = { "b", "a", "b" }, ["Bad Kind"] = { "x" }, ["seasonal-items"] = "no" }
  local slot = S.to_slot(progress)
  same(slot.delivered, { 0, 2 })
  same(slot.counters, { ["room-clean"] = 1 })
  same(slot.seen, { ["view-artwork"] = { "b", "a" } })
  ok(S.parse_slot(slot) ~= nil)
end)

test("letters: the upload is idempotent: merging the same local progress twice changes nothing", function()
  local local_progress = {
    version = 1,
    delivered = { 0, 1 },
    opened = { 0, 1 },
    completed = { 0 },
    counters = { ["room-clean"] = 1 },
    seen = {},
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
    counters = { ["room-clean"] = 1, ["view-artwork"] = 3 },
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
    counters = { ["change-outfit"] = 1, ["room-clean"] = 1, ["view-artwork"] = 3 },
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

test("letters: the first visit delivers letter 0 once", function()
  local Letters = require "lua.letters"
  local p = Letters.ensure_started(Letters.empty_progress())
  eq(p.delivered[1], 0)
  local again = Letters.ensure_started(p)
  eq(#again.delivered, #p.delivered)
end)

test("letters: a slot read back is settled, as memberProgress does", function()
  local doc = { delivered = { 0 }, opened = {}, completed = {}, counters = { ["room-clean"] = 1 }, seen = {} }
  local p = L.settle(L.from_slot(doc))
  eq(#p.completed, 1)
  eq(p.delivered[2], 1)
end)

-- The Curator Letters ported from apps/web/src/features/letters: data, pure progress rules,
-- slot conversion/merge and JSON encoding. No Defold calls.
local M = {}

M.VERSION = 1
M.MAX_BYTES = 8192
M.MAX_LETTERS = 64
M.MAX_KINDS = 16
M.MAX_SEEN_KINDS = 4
M.SEEN_CAP = 16

M.QUEST_LABEL = {
  ["room-clean"] = "Clean up your room",
  ["place-decoration"] = "Put out a decoration",
  ["view-artwork"] = "Visit the paintings",
  ["finish-minigame"] = "Play a mini-game",
  ["change-outfit"] = "Try on an outfit",
  ["seasonal-items"] = "Find the seasonal things",
  ["calendar-claim"] = "Open the daily calendar",
  ["email-signup"] = "Leave Wally somewhere to write",
}

M.LETTERS = {
  {
    id = 0,
    title = "Clean up your room",
    body = [[Dear [Name],
I heard you bought my museum! I honestly didn't think anyone would, so you've made my whole week. The room upstairs is all yours now and I'm sorry it's such a mess, I kept meaning to clear out those boxes and just never got around to it. Give it a good clean and I promise it'll start feeling like home.
Wally]],
    trigger = { kind = "game-start" },
    condition = { kind = "room-clean" },
    reward = { kind = "none" },
    next = 1,
    available = true,
  },
  {
    id = 1,
    title = "Make it yours",
    body = [[Dear [Name],
Now that the room's cleaned up you should put a few of your own things out, because a room doesn't really feel like yours until you do. I lived with bare walls for three years when I first moved in and my sister still teases me about it! I left you a little something to get you started, so go have a look.
Wally]],
    trigger = { kind = "letter-complete", letter = 0 },
    condition = { kind = "place-decoration" },
    reward = { kind = "starter-decoration", itemId = "prop:plant", label = "a potted plant" },
    next = 2,
    available = true,
  },
  {
    id = 2,
    title = "The east gallery",
    body = [[Dear [Name],
Okay, now for the fun part! Head downstairs and take a look at the east gallery. I had to close it a while back once my knees stopped putting up with the stairs, but all the paintings are still in there and I think they'd love to have someone visit again.
Wally]],
    trigger = { kind = "letter-complete", letter = 1 },
    condition = { kind = "view-artwork", count = 3 },
    reward = { kind = "none" },
    next = 3,
    available = true,
    unlocks = {
      {
        area = "east-gallery",
        enforced = false,
        note = "v1 does not lock the east gallery; this records the intended unlock only.",
      },
    },
  },
  {
    id = 3,
    title = "The paintings like to play",
    body = [[Dear [Name],
I'm going to tell you something I never told the tour groups, which is that the paintings like to play. I know that sounds a bit silly, but try standing in front of one for a while and see what happens, and if nothing does then we'll just pretend I never said anything.
Wally]],
    trigger = { kind = "letter-complete", letter = 2 },
    condition = { kind = "finish-minigame" },
    reward = { kind = "none" },
    next = 4,
    available = true,
  },
  {
    id = 4,
    title = "The wardrobe",
    body = [[Dear [Name],
I completely forgot to tell you about the wardrobe in the hallway! It's full of costumes from the dress-up nights we used to throw at the museum, so help yourself to anything you like. Fair warning though, the hat with the feather is a lot.
Wally]],
    trigger = { kind = "letter-complete", letter = 3 },
    condition = { kind = "change-outfit" },
    reward = { kind = "none" },
    next = 5,
    available = true,
    unlocks = {
      {
        area = "wardrobe",
        enforced = false,
        note = "v1 does not lock the hallway wardrobe; this records the intended unlock only.",
      },
    },
  },
  {
    id = 5,
    title = "Winter decorations",
    body = [[Dear [Name],
Winter was always my favourite time at the museum, and every year I'd hide little decorations around the galleries for the kids to find. I was never very good at remembering where I put them, so there are probably still a few lying around. See how many you can find and keep any you like!
Wally]],
    trigger = { kind = "letter-complete", letter = 4 },
    condition = { kind = "seasonal-items", count = 3 },
    reward = { kind = "none" },
    next = 6,
    available = false,
  },
  {
    id = 6,
    title = "A gift each day",
    body = [[Dear [Name],
There's one more tradition I was hoping you'd keep going. Every December I'd leave out a small gift each day, so I put a calendar up on your wall for you. Check it whenever you're around, and don't worry if you miss a few days, I always did too.
Wally]],
    trigger = { kind = "letter-complete", letter = 5 },
    condition = { kind = "calendar-claim" },
    reward = { kind = "none" },
    next = 7,
    available = false,
    unlocks = {
      {
        area = "calendar",
        enforced = false,
        note = "The calendar object does not exist yet; this records the intended unlock only.",
      },
    },
  },
  {
    id = 7,
    title = "The door in the west hall",
    body = [[Dear [Name],
You've done more with this place in a few weeks than I managed in ten years, and I'm honestly a little jealous! There's one thing I haven't told you about yet, which is the door at the very end of the west hall. I never opened it myself because I don't think I was ever brave enough. I'll write to you again once I've figured out how to explain it, so leave me somewhere to send the next letter?
Wally]],
    trigger = { kind = "letter-opened", letter = 6 },
    condition = { kind = "email-signup" },
    reward = { kind = "none" },
    next = nil,
    available = false,
    unlocks = {
      {
        area = "west-hall-door",
        enforced = false,
        note = "The west hall door stays locked in v1, as the hook for the next chapter.",
      },
    },
  },
}

local BY_ID = {}
for _, letter in ipairs(M.LETTERS) do BY_ID[letter.id] = letter end

local COUNTED = { ["view-artwork"] = true, ["seasonal-items"] = true }

function M.letter_by_id(id)
  if type(id) ~= "number" or id ~= id then return nil end
  return BY_ID[id]
end

function M.is_letter_id(value)
  return type(value) == "number" and value == value and BY_ID[value] ~= nil
end

function M.fill_name(body, name)
  return (body:gsub("%[Name%]", function() return name end))
end

local function contains(list, value)
  for i = 1, #list do if list[i] == value then return true end end
  return false
end

local function append(list, value)
  local out = {}
  for i = 1, #list do out[i] = list[i] end
  out[#out + 1] = value
  return out
end

local function copy_map(map)
  local out = {}
  for k, v in pairs(map) do out[k] = v end
  return out
end

local function unique_append(list, value)
  local out, seen = {}, {}
  for i = 1, #list do
    local v = list[i]
    if seen[v] == nil then
      seen[v] = true
      out[#out + 1] = v
    end
  end
  if seen[value] == nil then out[#out + 1] = value end
  return out
end

local function is_complete(progress, id) return contains(progress.completed, id) end
local function condition_count(letter) return letter.condition.count or 1 end

local function condition_met(progress, letter)
  return (progress.counters[letter.condition.kind] or 0) >= condition_count(letter)
end

local function trigger_met(progress, letter)
  local trigger = letter.trigger
  if trigger.kind == "game-start" then return true end
  if trigger.kind == "letter-complete" then return is_complete(progress, trigger.letter) end
  return contains(progress.opened, trigger.letter)
end

local function try_deliver(progress, letter)
  if not letter.available or contains(progress.delivered, letter.id) or not trigger_met(progress, letter) then
    return progress
  end
  return {
    version = 1,
    delivered = append(progress.delivered, letter.id),
    opened = progress.opened,
    completed = progress.completed,
    counters = progress.counters,
    seen = progress.seen,
  }
end

local function settle(progress)
  local changed = true
  while changed do
    changed = false
    for i = 1, #M.LETTERS do
      local letter = M.LETTERS[i]
      if contains(progress.delivered, letter.id) and not is_complete(progress, letter.id)
        and condition_met(progress, letter) then
        progress = {
          version = 1,
          delivered = progress.delivered,
          opened = progress.opened,
          completed = append(progress.completed, letter.id),
          counters = progress.counters,
          seen = progress.seen,
        }
        changed = true
        if letter.next ~= nil then
          local following = M.letter_by_id(letter.next)
          if following then
            local delivered = try_deliver(progress, following)
            if delivered ~= progress then
              progress = delivered
              changed = true
            end
          end
        end
      end
    end
  end
  return progress
end

M.settle = settle

function M.empty_progress()
  return { version = 1, delivered = {}, opened = {}, completed = {}, counters = {}, seen = {} }
end

function M.start_progress()
  local progress = M.empty_progress()
  local first = M.letter_by_id(0)
  if first then progress = try_deliver(progress, first) end
  return settle(progress)
end

-- progress.ts ensureLettersStarted: letter 0 arrives on the first visit to the personal room. The
-- caller merges the result into the slot, so counters kept there survive a fresh start.
function M.ensure_started(progress)
  if contains(progress.delivered, 0) then return settle(progress) end
  return M.start_progress()
end

function M.record_event(progress, kind, detail)
  local counted = COUNTED[kind] == true
  local already
  if counted and detail ~= nil then
    already = contains(progress.seen[kind] or {}, detail)
  else
    already = (progress.counters[kind] or 0) > 0
  end
  if already then return progress end

  local counters = copy_map(progress.counters)
  counters[kind] = (counters[kind] or 0) + 1
  local seen = copy_map(progress.seen)
  if counted and detail ~= nil then
    seen[kind] = unique_append(seen[kind] or {}, detail)
  end
  return settle({
    version = 1,
    delivered = progress.delivered,
    opened = progress.opened,
    completed = progress.completed,
    counters = counters,
    seen = seen,
  })
end

function M.open_letter_progress(progress, id)
  if not contains(progress.delivered, id) or contains(progress.opened, id) then return progress end
  local next_progress = {
    version = 1,
    delivered = progress.delivered,
    opened = append(progress.opened, id),
    completed = progress.completed,
    counters = progress.counters,
    seen = progress.seen,
  }
  local letter = M.letter_by_id(id)
  if letter and letter.next ~= nil then
    local following = M.letter_by_id(letter.next)
    if following and following.trigger.kind == "letter-opened" and following.trigger.letter == id then
      next_progress = try_deliver(next_progress, following)
    end
  end
  return settle(next_progress)
end

function M.unopened_letters(progress)
  local ids = {}
  for i = 1, #progress.delivered do
    local id = progress.delivered[i]
    if not contains(progress.opened, id) then ids[#ids + 1] = id end
  end
  table.sort(ids)
  local out = {}
  for i = 1, #ids do
    local letter = M.letter_by_id(ids[i])
    if letter then out[#out + 1] = letter end
  end
  return out
end

function M.current_letter(progress)
  local latest = nil
  for i = 1, #progress.delivered do
    local id = progress.delivered[i]
    if latest == nil or id > latest then latest = id end
  end
  if latest == nil then return nil end
  return M.letter_by_id(latest)
end

function M.quest_view(progress, letter)
  local count = letter.condition.count
  local raw = progress.counters[letter.condition.kind] or 0
  local done = count == nil and math.min(1, raw) or math.min(count, raw)
  return {
    text = letter.condition.kind,
    count = count,
    done = done,
    completed = is_complete(progress, letter.id),
  }
end

local function is_kind(value)
  return type(value) == "string" and #value <= 32 and value:match("^[a-z][a-z-]*$") ~= nil
end

local function count(t)
  local n = 0
  for _ in pairs(t) do n = n + 1 end
  return n
end

local function is_array(t)
  if type(t) ~= "table" then return false end
  local n, entries = 0, 0
  for k in pairs(t) do
    if type(k) ~= "number" or k < 1 or k ~= math.floor(k) then return false end
    entries = entries + 1
    if k > n then n = k end
  end
  return entries == n
end

local function is_record(t)
  return type(t) == "table" and (count(t) == 0 or not is_array(t))
end

local function is_letter_slot_id(v)
  return type(v) == "number" and v == math.floor(v) and v >= 0 and v <= 255
end

local function is_count(v)
  return type(v) == "number" and v == math.floor(v) and v >= 0 and v <= 1000000
end

local function is_detail(v)
  return type(v) == "string" and #v > 0 and #v <= 48
end

local function distinct(list)
  local seen = {}
  for i = 1, #list do
    if seen[list[i]] ~= nil then return false end
    seen[list[i]] = true
  end
  return true
end

local function id_list(v)
  if not is_array(v) or #v > M.MAX_LETTERS then return false end
  for i = 1, #v do if not is_letter_slot_id(v[i]) then return false end end
  return distinct(v)
end

function M.parse_slot(raw)
  if not is_record(raw) or count(raw) ~= 5 then return nil end
  local delivered, opened, completed = raw.delivered, raw.opened, raw.completed
  local counters, seen = raw.counters, raw.seen
  if not id_list(delivered) or not id_list(opened) or not id_list(completed) then return nil end
  if not is_record(counters) or count(counters) > M.MAX_KINDS then return nil end
  for kind, n in pairs(counters) do
    if not is_kind(kind) or not is_count(n) then return nil end
  end
  if not is_record(seen) or count(seen) > M.MAX_SEEN_KINDS then return nil end
  for kind, list in pairs(seen) do
    if not is_kind(kind) or not is_array(list) or #list > M.SEEN_CAP or not distinct(list) then return nil end
    for i = 1, #list do if not is_detail(list[i]) then return nil end end
  end
  return raw
end

function M.empty_slot()
  return { delivered = {}, opened = {}, completed = {}, counters = {}, seen = {} }
end

local function merge_ids(a, b)
  local set = {}
  for i = 1, #a do set[a[i]] = true end
  for i = 1, #b do set[b[i]] = true end
  local out = {}
  for id in pairs(set) do out[#out + 1] = id end
  table.sort(out)
  while #out > M.MAX_LETTERS do out[#out] = nil end
  return out
end

local function sorted_keys(a, b)
  local set, keys = {}, {}
  for k in pairs(a) do set[k] = true end
  for k in pairs(b) do set[k] = true end
  for k in pairs(set) do keys[#keys + 1] = k end
  table.sort(keys)
  return keys
end

local function maxima(a, b)
  local out = {}
  local keys = sorted_keys(a, b)
  for i = 1, math.min(#keys, M.MAX_KINDS) do
    local k = keys[i]
    out[k] = math.max(rawget(a, k) or 0, rawget(b, k) or 0)
  end
  return out
end

local function unions(a, b)
  local out = {}
  local keys = sorted_keys(a, b)
  for i = 1, math.min(#keys, M.MAX_SEEN_KINDS) do
    local k = keys[i]
    local set, list = {}, {}
    for _, value in ipairs(rawget(a, k) or {}) do set[value] = true end
    for _, value in ipairs(rawget(b, k) or {}) do set[value] = true end
    for value in pairs(set) do list[#list + 1] = value end
    table.sort(list)
    while #list > M.SEEN_CAP do list[#list] = nil end
    out[k] = list
  end
  return out
end

function M.merge_slot(a, b)
  return {
    delivered = merge_ids(a.delivered, b.delivered),
    opened = merge_ids(a.opened, b.opened),
    completed = merge_ids(a.completed, b.completed),
    counters = maxima(a.counters, b.counters),
    seen = unions(a.seen, b.seen),
  }
end

M.SAMPLES = {
  M.empty_slot(),
  { delivered = { 0 }, opened = {}, completed = {}, counters = { ["room-clean"] = 1 }, seen = {} },
  {
    delivered = { 0, 1 },
    opened = { 0 },
    completed = { 0 },
    counters = { ["room-clean"] = 2, ["view-artwork"] = 2 },
    seen = { ["view-artwork"] = { "a1", "b2" } },
  },
  {
    delivered = { 0, 1, 2 },
    opened = { 0, 1 },
    completed = { 0, 1 },
    counters = { ["view-artwork"] = 3, ["change-outfit"] = 1 },
    seen = { ["view-artwork"] = { "a1", "c3", "d4" } },
  },
  {
    delivered = { 0, 1, 2, 3 },
    opened = { 0, 1, 2, 3 },
    completed = { 0, 1, 2 },
    counters = { ["seasonal-items"] = 1 },
    seen = { ["seasonal-items"] = { "tree" } },
  },
}

local function unique_list(list)
  local out, seen = {}, {}
  for i = 1, #list do
    local v = list[i]
    if seen[v] == nil then
      seen[v] = true
      out[#out + 1] = v
    end
  end
  return out
end

-- Callers must encode counters/seen as JSON objects; M.encode_slot does so even when empty,
-- because Defold turns an empty Lua table into [].
function M.to_slot(progress)
  local counters = {}
  for kind, n in pairs(progress.counters) do
    if is_kind(kind) and type(n) == "number" then counters[kind] = n end
  end
  local seen = {}
  for kind, list in pairs(progress.seen) do
    if is_kind(kind) and is_array(list) then seen[kind] = unique_list(list) end
  end
  local function ids(list)
    local out = unique_list(list)
    table.sort(out)
    return out
  end
  return {
    delivered = ids(progress.delivered),
    opened = ids(progress.opened),
    completed = ids(progress.completed),
    counters = counters,
    seen = seen,
  }
end

function M.from_slot(doc)
  local function known(list)
    local out = {}
    for i = 1, #list do if M.is_letter_id(list[i]) then out[#out + 1] = list[i] end end
    return out
  end
  local seen = {}
  for kind, list in pairs(doc.seen) do
    local copy = {}
    for i = 1, #list do copy[i] = list[i] end
    seen[kind] = copy
  end
  return {
    version = 1,
    delivered = known(doc.delivered),
    opened = known(doc.opened),
    completed = known(doc.completed),
    counters = copy_map(doc.counters),
    seen = seen,
  }
end

local ESCAPES = {
  ['"'] = '\\"',
  ["\\"] = "\\\\",
  ["\b"] = "\\b",
  ["\f"] = "\\f",
  ["\n"] = "\\n",
  ["\r"] = "\\r",
  ["\t"] = "\\t",
}

local function quote(value)
  return '"' .. value:gsub('[%c"\\]', function(c)
    return ESCAPES[c] or string.format("\\u%04x", string.byte(c))
  end) .. '"'
end

local function encode_array(list)
  local parts = {}
  for i = 1, #list do
    local v = list[i]
    parts[#parts + 1] = type(v) == "number" and tostring(v) or quote(v)
  end
  return "[" .. table.concat(parts, ",") .. "]"
end

local function encode_map(map, encode_value)
  local keys = {}
  for k in pairs(map) do keys[#keys + 1] = k end
  table.sort(keys)
  local parts = {}
  for i = 1, #keys do
    local k = keys[i]
    parts[#parts + 1] = quote(k) .. ":" .. encode_value(map[k])
  end
  return "{" .. table.concat(parts, ",") .. "}"
end

function M.encode_slot(doc)
  local parts = {
    '"delivered":' .. encode_array(doc.delivered or {}),
    '"opened":' .. encode_array(doc.opened or {}),
    '"completed":' .. encode_array(doc.completed or {}),
    '"counters":' .. encode_map(doc.counters or {}, tostring),
    '"seen":' .. encode_map(doc.seen or {}, encode_array),
  }
  return "{" .. table.concat(parts, ",") .. "}"
end

return M

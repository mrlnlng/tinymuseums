-- Wally's nine letters (docs/storyline/01 Quest Flow.md): data, pure progress rules, slot
-- conversion/merge and JSON encoding. No Defold calls.
--
-- Event kinds a feature reports through lua/quests.lua. Counted kinds need a detail (a distinct
-- artwork or seasonal-item id). `color-recall` (and `finish-minigame`, its alias) means a mini-game
-- was finished, at any score; `fish-caught` carries the species and only counts the configured
-- {fish of the day}. Emitted today:
--   view-artwork      main/gui/viewer.gui_script:807
--   change-outfit     main/atelier/atelier.script:684, :689
--   room-clean        main/room/decor.lua:527, main/room/room.script:674
--   place-decoration  main/room/decor.lua:199
--   welcome           main/gui/guidetalk.gui_script, after Peanut's first-visit welcome
--   color-recall      lua/colorgame.lua's run result; also finish-minigame from Sketch Guess, Odyssey Dash and fishing
--   seasonal-item     main/gui/seasonal.gui_script, with the item's id
--   fish-caught       main/pond/fishing.gui_script, with the fish species
--   account-created   lua/quests.lua, when a member's letters slot is read
--   paint-signed      the easel, when a painting is signed (not wired yet)
local M = {}

M.VERSION = 1
M.MAX_BYTES = 8192
M.MAX_LETTERS = 64
M.MAX_KINDS = 16
M.MAX_SEEN_KINDS = 4
M.SEEN_CAP = 16

-- Wally's numbers, kept here as named values so the letter text can stay final copy.
M.VALUES = {
  score = 5,
  ["fish of the day"] = "crab",
}
M.VALUES.fish_of_the_day = M.VALUES["fish of the day"] -- the same value, easier to read in code

M.QUEST_LABEL = {
  ["room-clean"] = "Clean up your room",
  ["place-decoration"] = "Put out a decoration",
  ["view-artwork"] = "Visit the paintings",
  ["color-recall"] = "Play a mini-game",
  ["change-outfit"] = "Try on an outfit",
  ["seasonal-item"] = "Find the seasonal things",
  ["account-created"] = "Make an account",
  ["fish-caught"] = "Catch the fish of the day",
  ["paint-signed"] = "Paint something",
}

-- Every kind record_event accepts. `welcome` is a trigger, never a completion.
M.EVENTS = {
  ["welcome"] = {},
  ["view-artwork"] = { counted = true },
  ["color-recall"] = { scored = true },
  ["change-outfit"] = {},
  ["seasonal-item"] = { counted = true },
  ["account-created"] = {},
  ["room-clean"] = {},
  ["place-decoration"] = {},
  ["fish-caught"] = { fish = true },
  ["paint-signed"] = {},
}

M.LETTERS = {
  {
    id = 0,
    title = "Visit the Permanent Collection",
    version = "demo",
    body = [[Dear [Name],
I heard you bought my museum! I honestly didn't think anyone would, so you've made my whole week. Why don't you start by visiting the Permanent Collection in the main hall? I had to close it down a while back once the visitors stopped trickling in, but all the paintings are still in there and I think they'd love to have someone visit again.
Wally]],
    trigger = { kind = "welcome" },
    condition = { kind = "view-artwork", count = 3 },
    reward = { kind = "none" },
    next = 1,
  },
  {
    id = 1,
    title = "Play a mini-game",
    version = "demo",
    body = [[Dear [Name],
Now that you've said hello to the paintings, it's time for something fun! Head over to the Fun Zone. Visitors used to love playing the games in there, and I think you will too. See if you can beat my best score of {score}!
Wally]],
    trigger = { kind = "letter-complete", letter = 0 },
    condition = { kind = "color-recall", min_score = M.VALUES.score },
    reward = { kind = "none" },
    next = 2,
  },
  {
    id = 2,
    title = "Try on an outfit or character",
    version = "demo",
    body = [[Dear [Name],
I completely forgot to tell you about the Costume Gallery! Over the years, some very famous designers have shown their work in there, and you might even recognize a few gowns worn by celebrities. Go ahead and try something on. I won't tell!
Wally]],
    trigger = { kind = "letter-complete", letter = 1 },
    condition = { kind = "change-outfit" },
    reward = { kind = "none" },
    next = 3,
    unlocks = {
      {
        area = "costume-gallery",
        enforced = false,
        note = "v1 does not lock the Costume Gallery; this records the intended unlock only.",
      },
    },
  },
  {
    id = 3,
    title = "Find the seasonal items",
    version = "demo",
    body = [[Dear [Name],
Winter was always my favourite time at the museum, and every year I'd hide little decorations around the galleries for the kids to find. I was never very good at remembering where I put them, so there are probably still a few lying around. See how many you can find!
Wally]],
    trigger = { kind = "letter-complete", letter = 2 },
    condition = { kind = "seasonal-item", count = 3 },
    reward = { kind = "none" },
    next = 4,
  },
  {
    id = 4,
    title = "Your room is waiting",
    version = "demo",
    body = [[Dear [Name],
You've been busy! The paintings already seem happier. I saved the best part for last: there's an empty gallery upstairs that's all yours now. It's a bit of a mess, I'm sorry to say. Make yourself an account so I know where to send the key, and it'll be waiting for you.
Wally]],
    trigger = { kind = "letter-complete", letter = 3 },
    condition = { kind = "account-created" },
    reward = { kind = "none" },
    next = 9,
    shows = "account-creation",
  },
  {
    id = 9,
    title = "Paint something",
    version = "account",
    body = [[Dear [Name],
Gus tells me you've got a room worth filling, and I have an idea. I've left an easel and a little paint kit for you.
The paint seller by the gift shop has more colours, and if you mix two together you may be surprised. Paint something small and sign it, and I'll hang it myself if you like.
Wally]],
    trigger = { kind = "letter-complete", letter = 4 },
    condition = { kind = "paint-signed" },
    reward = { kind = "none" },
    next = 5,
  },
  {
    id = 5,
    title = "Clean up your room",
    version = "account",
    body = [[Dear [Name],
You made it upstairs! I'm sorry the room is such a mess. There's dust everywhere and the walls and floor are all torn up, and I never got around to fixing any of it. Sweep up the dust and mend the damaged spots and I promise it'll start feeling like home.
Wally]],
    trigger = { kind = "letter-complete", letter = 9 },
    condition = { kind = "room-clean" },
    reward = { kind = "none" },
    next = 6,
    unlocks = {
      {
        area = "player-room",
        enforced = false,
        note = "The account owns the room and personal mailbox; this records the intended unlock only.",
      },
    },
  },
  {
    id = 6,
    title = "Place your first decoration",
    version = "account",
    body = [[Dear [Name],
Now that the room's cleaned up you should put a few of your own things out, because a room doesn't really feel like yours until you do. I lived with bare walls for three years when I first moved in and my sister still teases me about it! I left you a little something to get you started, and Gus can build you anything else you need.
Wally]],
    trigger = { kind = "letter-complete", letter = 5 },
    condition = { kind = "place-decoration" },
    reward = { kind = "starter-decoration", itemId = "prop:plant", label = "a potted plant" },
    next = 7,
  },
  {
    id = 7,
    title = "Catch the fish of the day",
    version = "account",
    body = [[Dear [Name],
Have you met Wade down at Monet's Pond? He told me there's a {fish of the day} in there that nobody has caught in years. I'd love to know if it's still around. Grab a rod and see if you can find it, and while you're there, Wade will happily trade you stamps for anything else you catch.
Wally]],
    trigger = { kind = "letter-complete", letter = 6 },
    condition = { kind = "fish-caught", fish = M.VALUES.fish_of_the_day },
    reward = { kind = "none" },
    next = 8,
  },
  {
    id = 8,
    title = "More doors",
    version = "account",
    body = [[Dear [Name],
You've done more with this place in a few weeks than I managed in ten years, and I'm honestly a little jealous! I haven't told you everything yet, though. There are a few doors in this museum that even I haven't opened in a long time. Keep doing what you're doing, and I'll write to you about them soon.
Wally]],
    trigger = { kind = "letter-complete", letter = 7 },
    condition = { kind = "none" },
    reward = { kind = "none" },
    next = nil,
    sets_up = "next-chapter",
  },
}

local BY_ID = {}
local POSITION = {}
for i, letter in ipairs(M.LETTERS) do
  BY_ID[letter.id] = letter
  POSITION[letter.id] = i
end

function M.letter_by_id(id)
  if type(id) ~= "number" or id ~= id then return nil end
  return BY_ID[id]
end

function M.is_letter_id(value)
  return type(value) == "number" and value == value and BY_ID[value] ~= nil
end

-- Fills {score}, {fish of the day} (or any named value) without touching the stored copy.
function M.fill_values(text, values)
  values = values or M.VALUES
  return (text:gsub("{(%w[%w ]*)}", function(key)
    local value = values[key]
    if type(value) == "string" or type(value) == "number" then return tostring(value) end
    return "{" .. key .. "}"
  end))
end

-- [Name] is the player's name at runtime; Wally's numbers come from M.VALUES.
function M.fill_name(body, name)
  return M.fill_values((body:gsub("%[Name%]", function() return name end)))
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

-- account is in memory only: it marks a member's progress, whose slot may deliver letters 5-8.
local function copy_progress(progress, changes)
  local out = {
    version = 1,
    account = progress.account == true,
    delivered = progress.delivered,
    opened = progress.opened,
    completed = progress.completed,
    counters = progress.counters,
    seen = progress.seen,
  }
  for k, v in pairs(changes or {}) do out[k] = v end
  return out
end

local function is_complete(progress, id) return contains(progress.completed, id) end
local function condition_count(letter) return letter.condition.count or 1 end

local function condition_met(progress, letter)
  local condition = letter.condition or {}
  if condition.kind == nil or condition.kind == "none" then return false end
  return (progress.counters[condition.kind] or 0) >= condition_count(letter)
end

local function trigger_met(progress, letter)
  local trigger = letter.trigger
  if trigger.kind == "welcome" then return (progress.counters.welcome or 0) > 0 end
  if trigger.kind == "letter-complete" then return is_complete(progress, trigger.letter) end
  return contains(progress.opened, trigger.letter)
end

local function unlocked(progress, letter)
  return letter.version ~= "account" or progress.account == true
end

local function try_deliver(progress, letter)
  if not unlocked(progress, letter) or contains(progress.delivered, letter.id) or not trigger_met(progress, letter) then
    return progress
  end
  if progress.account == true and letter.shows == "account-creation" then
    -- Owner's call (QA #10): a member already has the account letter 4 asks for, so it is skipped:
    -- delivered, read and complete at once, and letter 5 follows.
    return copy_progress(progress, {
      delivered = append(progress.delivered, letter.id),
      opened = contains(progress.opened, letter.id) and progress.opened or append(progress.opened, letter.id),
      completed = contains(progress.completed, letter.id) and progress.completed or append(progress.completed, letter.id),
    })
  end
  return copy_progress(progress, { delivered = append(progress.delivered, letter.id) })
end

local function settle(progress)
  local changed = true
  while changed do
    changed = false
    -- A trigger on its own can make a letter due (welcome, or a letter completed before this build).
    for i = 1, #M.LETTERS do
      local delivered = try_deliver(progress, M.LETTERS[i])
      if delivered ~= progress then
        progress = delivered
        changed = true
      end
    end
    for i = 1, #M.LETTERS do
      local letter = M.LETTERS[i]
      if contains(progress.delivered, letter.id) and not is_complete(progress, letter.id)
        and condition_met(progress, letter) then
        progress = copy_progress(progress, { completed = append(progress.completed, letter.id) })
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

function M.empty_progress(account)
  return { version = 1, account = account == true, delivered = {}, opened = {}, completed = {}, counters = {}, seen = {} }
end

function M.start_progress(account)
  return settle(M.empty_progress(account))
end

-- Kept for the quests recorder's `start` message: letter 0 now waits for the welcome event, so a
-- first visit to the room only settles whatever was already recorded.
function M.ensure_started(progress)
  return settle(progress)
end

local function event_detail(kind, detail)
  if kind == "color-recall" then
    return true -- owner's call (QA #9): any finished mini-game counts, whatever its score
  elseif kind == "fish-caught" then
    if detail ~= M.VALUES.fish_of_the_day then return nil end
    return true
  elseif M.EVENTS[kind].counted then
    if type(detail) ~= "string" or detail == "" then return nil end
    return detail
  end
  return true
end

function M.record_event(progress, kind, detail)
  if kind == "finish-minigame" then kind = "color-recall" end -- every mini-game reports the one "played a mini-game" event
  local event = M.EVENTS[kind]
  if not event then return progress end
  local seen_detail = event_detail(kind, detail)
  if seen_detail == nil then return progress end

  local counted = event.counted == true
  local already
  if counted then
    already = contains(progress.seen[kind] or {}, seen_detail)
  else
    already = (progress.counters[kind] or 0) > 0
  end
  if already then return progress end

  local counters = copy_map(progress.counters)
  counters[kind] = (counters[kind] or 0) + 1
  local seen = copy_map(progress.seen)
  if counted then seen[kind] = unique_append(seen[kind] or {}, seen_detail) end
  return settle(copy_progress(progress, { counters = counters, seen = seen }))
end

function M.open_letter_progress(progress, id)
  if not contains(progress.delivered, id) or contains(progress.opened, id) then return progress end
  local next_progress = copy_progress(progress, { opened = append(progress.opened, id) })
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
  -- Reading order, not id order: letter 9 is read before letter 5 even though its id is higher.
  local latest, latest_position = nil, nil
  for i = 1, #progress.delivered do
    local id = progress.delivered[i]
    local position = POSITION[id]
    if position ~= nil and (latest_position == nil or position > latest_position) then
      latest, latest_position = id, position
    end
  end
  if latest == nil then return nil end
  return M.letter_by_id(latest)
end

-- True once letter 4 has arrived: the demo is over, so an account may be offered. Before that the
-- guest screens keep their locks quiet and never ask for a sign-up.
function M.account_invite_ready(progress)
  return type(progress) == "table" and contains(progress.delivered or {}, 4)
end
M.account_ask_ready = M.account_invite_ready

-- True while letter 5 is the active quest: cleaning is free then, and paid otherwise.
function M.room_cleaning_free(progress)
  local letter = M.current_letter(progress)
  return letter ~= nil and letter.id == 5 and not is_complete(progress, 5)
end
M.is_room_cleaning_free = M.room_cleaning_free

function M.quest_view(progress, letter)
  local condition = letter.condition or {}
  local kind = condition.kind
  if kind == nil or kind == "none" then
    return { text = kind, count = nil, done = 0, completed = is_complete(progress, letter.id) }
  end
  local count = condition.count
  local raw = progress.counters[kind] or 0
  local done = count == nil and math.min(1, raw) or math.min(count, raw)
  return {
    text = kind,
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
  { delivered = { 0 }, opened = {}, completed = {}, counters = { ["view-artwork"] = 1 }, seen = { ["view-artwork"] = { "piece-a" } } },
  {
    delivered = { 0, 1 },
    opened = { 0 },
    completed = { 0 },
    counters = { ["view-artwork"] = 3, ["color-recall"] = 1 },
    seen = { ["view-artwork"] = { "a1", "b2", "c3" } },
  },
  {
    delivered = { 0, 1, 2, 3 },
    opened = { 0, 1, 2 },
    completed = { 0, 1, 2 },
    counters = { ["seasonal-item"] = 2, ["account-created"] = 1 },
    seen = { ["seasonal-item"] = { "tree", "wreath" } },
  },
  {
    delivered = { 0, 1, 2, 3, 4, 5, 6 },
    opened = { 0, 1, 2, 3, 4, 5, 6 },
    completed = { 0, 1, 2, 3, 4, 5 },
    counters = { ["room-clean"] = 1, ["place-decoration"] = 1 },
    seen = {},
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

-- account defaults to true: a member's server slot is the usual caller. The guest's device record
-- passes false, so signing in later still merges it into the account instead of being treated as one.
function M.from_slot(doc, account)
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
    account = account ~= false,
    delivered = known(doc.delivered),
    opened = known(doc.opened),
    completed = known(doc.completed),
    counters = copy_map(doc.counters),
    seen = seen,
  }
end

-- The web's guest record (apps/web/src/features/letters/progress.ts, key tm:letters:guest) carries
-- `version` as well; the slot doc does not. Accept both, but only the five slot fields.
function M.parse_guest(doc)
  if type(doc) ~= "table" then return nil end
  local raw = doc
  if doc.version ~= nil then
    if doc.version ~= 1 then return nil end
    raw = {
      delivered = doc.delivered, opened = doc.opened, completed = doc.completed,
      counters = doc.counters, seen = doc.seen,
    }
  end
  if not M.parse_slot(raw) then return nil end
  return M.from_slot(raw, false)
end

-- What a guest keeps on this device: the same five fields the slot uses, plus the web's version.
function M.to_guest_slot(progress)
  local slot = M.to_slot(progress)
  slot.version = 1
  return slot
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

local Catalog = require "lua.bakery_catalog"
local Tuning = require "lua.bakery_tuning"

local M = { VERSION = 4 }
local phases = { morning = true, open = true, piping = true,
  closed = true, finale = true, ["table"] = true, practice = true }
local max_integer = 2^53 - 1

local function number(value, lo, hi)
  assert(type(value) == "number" and value >= lo and value <= hi)
  return value
end

local function integer(value, lo, hi)
  number(value, lo, hi or max_integer)
  assert(value == math.floor(value))
  return value
end

local function list(value, limit)
  assert(type(value) == "table" and #value <= limit)
  return value
end

local function text(value)
  assert(type(value) == "string" and #value <= 256)
  return value
end

local function flags(value, keys)
  local out = {}
  if type(value) == "table" then
    for _, id in ipairs(keys) do
      if value[id] == true then out[id] = true end
    end
  end
  return out
end

-- Whoever played before there were lessons needs none.
local function taught(raw)
  if type(raw.taught) == "table" then return flags(raw.taught, { "order", "topping" }) end
  local played = raw.day ~= 1 or raw.served ~= 0 or type(raw.book) == "table" and next(raw.book) ~= nil
  return played and { order = true, topping = true } or {}
end

local function strokes(value, old)
  local out = {}
  if value == nil and old then return out end
  local last = 1
  for i = 1, #list(value, Tuning.segments) do
    local seg = value[i]
    assert(type(seg) == "table")
    local stroke = integer(seg[5], last)
    local x1, y1 = number(seg[1], -Tuning.surface, Tuning.surface), number(seg[2], -Tuning.surface, Tuning.surface)
    local x2, y2 = number(seg[3], -Tuning.surface, Tuning.surface), number(seg[4], -Tuning.surface, Tuning.surface)
    assert((x2-x1)^2 + (y2-y1)^2 <= (Tuning.pointer_step + 1e-8)^2)
    out[i] = { x1, y1, x2, y2, stroke }
    last = stroke
  end
  return out
end

local function pick(value, from)
  if value == nil then return nil end
  assert(from[value])
  return value
end

local function bits(value)
  local out = {}
  for i = 1, #list(value or {}, Tuning.toppings) do
    local b = value[i]
    out[i] = { pick(b[1], Catalog.TOPPINGS), number(b[2], -Tuning.surface, Tuning.surface), number(b[3], -Tuning.surface, Tuning.surface) }
    assert(out[i][1])
  end
  return out
end

local function work(w)
  local design = w.design
  assert(design == nil or Catalog.get(design))
  assert(design or not w.strokes)
  return { base = pick(w.base, Catalog.FAMILIES), design = design, frosting = pick(w.frosting, Catalog.FROSTINGS),
    bits = bits(w.bits), scraped = w.scraped == true or nil, strokes = w.strokes and strokes(w.strokes, false) }
end

local function ticket(t, s)
  local motif, person = Catalog.get(t.motif), Catalog.REGULARS[t.regular]
  assert(motif and person and Catalog.FAMILIES[t.family] and Catalog.FROSTINGS[t.frosting])
  local patience_max = number(t.patience_max, 1, Tuning.first_patience)
  return { id = integer(t.id, 1, s.next_id - 1), regular = person.id, name = person.name,
    motif = motif.id, family = t.family, frosting = t.frosting, topping = pick(t.topping, Catalog.TOPPINGS),
    patience = number(t.patience, 0, patience_max),
    patience_max = patience_max, line = text(t.line), work = work(t.work) }
end

local function piece(value, old)
  return { accuracy = number(value.accuracy, 0, 100), strokes = strokes(value.strokes, old),
    family = pick(value.family, Catalog.FAMILIES), frosting = pick(value.frosting, Catalog.FROSTINGS), bits = bits(value.bits) }
end

local function first(value, old)
  return { motif = value.motif, strokes = strokes(value.strokes, old), family = pick(value.family, Catalog.FAMILIES),
    frosting = pick(value.frosting, Catalog.FROSTINGS), bits = bits(value.bits) }
end

local function read(raw, old)
  assert(type(raw) == "table" and phases[raw.phase])
  local s = {
    phase = raw.phase, day = integer(raw.day, 1), coins = integer(raw.coins, 0),
    clock = number(raw.clock, 0, math.huge), rng = integer(raw.rng, 0, 4294967295),
    next_id = integer(raw.next_id, 1), shift_coins = integer(raw.shift_coins, 0),
    served = integer(raw.served, 0, 8), walkouts = integer(raw.walkouts, 0, 8),
    owned = flags(raw.owned, { "nozzle", "pip", "scraper" }),
    visits = flags(raw.visits, Catalog.REGULAR_ORDER),
    missed_greetings = flags(raw.missed_greetings, Catalog.REGULAR_ORDER),
    settings = flags(raw.settings, { "mute", "reduced_motion", "high_contrast" }),
    pip_greeted = raw.pip_greeted == true, taught = taught(raw),
    queue = {}, plan = {}, book = {}, missed = {}, gone = {},
  }
  assert(s.clock < math.huge)
  for _, id in ipairs(Catalog.REGULAR_ORDER) do
    local at = type(raw.gone) == "table" and raw.gone[id]
    if at then s.gone[id] = number(at, 0, s.clock) end
  end
  for _, setting in ipairs({ "mute", "reduced_motion", "high_contrast" }) do
    s.settings[setting] = s.settings[setting] == true
  end

  local eligible = {}
  local unlocked = {}
  for _, id in ipairs(Catalog.unlocked(s.day)) do unlocked[id] = true end
  s.menu = {}
  for i = 1, #list(raw.menu, Tuning.designs) do
    local id = raw.menu[i]
    assert(unlocked[id])
    s.menu[i], eligible[id] = id, true
  end
  local at, planned = 0, {}
  for i = 1, #list(raw.plan, 8) do
    local p = raw.plan[i]
    assert(eligible[p.motif] and Catalog.FAMILIES[p.family] and Catalog.FROSTINGS[p.frosting])
    local family = p.family
    planned[family] = (planned[family] or 0) + 1
    assert(planned[family] <= Tuning.most[family])
    at = number(p.at, at, 240)
    s.plan[i] = { at = at, motif = p.motif, family = family, frosting = p.frosting, topping = pick(p.topping, Catalog.TOPPINGS) }
  end
  assert(#s.plan >= 6)
  s.next_arrival = integer(raw.next_arrival, 1, #s.plan + 1)

  local regulars, tickets = {}, {}
  for i = 1, #list(raw.queue, #Catalog.REGULAR_ORDER) do
    local t = ticket(raw.queue[i], s)
    assert(eligible[t.motif] and not regulars[t.regular] and not tickets[t.id])
    regulars[t.regular], tickets[t.id] = true, true
    s.queue[i] = t
  end

  if raw.finale then
    assert(s.day >= 7)
    s.finale = piece(raw.finale, old)
  end
  if s.day >= 8 then assert(s.finale) end
  if s.phase == "table" then assert(s.day == 7 and s.finale) end
  if s.phase == "finale" then assert(s.day == 7 and not s.finale) end

  if s.phase == "piping" or s.phase == "practice" then
    local a = raw.active
    assert(type(a) == "table")
    if s.phase == "practice" then
      local design = Catalog.get(a.motif)
      assert(s.finale and design and (a.return_phase == "morning" or a.return_phase == "closed"))
      s.active = { motif = a.motif, family = design.family, return_phase = a.return_phase }
    elseif a.finale == true then
      assert(s.day == 7 and not s.finale and a.motif == "doorway" and a.family == "cake")
      s.active = { motif = "doorway", family = "cake", finale = true }
    else
      s.active = ticket(a, s)
      assert(eligible[a.motif] and not regulars[a.regular] and not tickets[a.id])
    end
    if not s.active.work then
      s.active.work = work(a.work)
      assert(s.active.work.design == s.active.motif and s.active.work.base == s.active.family)
    end
  end
  local accepted = s.phase == "piping" and not s.active.finale and 1 or 0
  assert(s.next_arrival - 1 == s.walkouts + s.served + #s.queue + accepted)
  local origin = s.phase == "practice" and s.active.return_phase or s.phase
  if origin == "morning" then
    assert(s.next_arrival == 1 and s.clock == 0 and #s.queue == 0)
  elseif origin == "closed" or origin == "finale" or origin == "table" or (s.active and s.active.finale) then
    assert(s.next_arrival == #s.plan + 1 and #s.queue == 0)
    if origin == "closed" and s.day == 7 then assert(s.finale) end
  end

  for i = 1, #list(raw.missed, #Catalog.REGULAR_ORDER) do
    local id = raw.missed[i]
    assert(Catalog.REGULARS[id])
    s.missed[i] = id
  end
  if origin == "closed" then
    local missed = {}
    for i, id in ipairs(s.missed) do missed[i] = id end
    s.summary = { day = s.day, coins = s.shift_coins, served = s.served, walkouts = s.walkouts, missed = missed }
  end
  if raw.first_piece then
    assert(Catalog.get(raw.first_piece.motif))
    s.first_piece = first(raw.first_piece, old)
  end
  if type(raw.book) == "table" then
    for _, id in ipairs(Catalog.ORDER) do
      if raw.book[id] then s.book[id] = piece(raw.book[id], old) end
    end
  end
  return s
end

-- A record that no longer adds up must not cost the player their week: keep each part that still reads.
local function rescue(raw, old)
  local kept = {}
  if type(raw) ~= "table" then return kept end
  local function keep(key, fn)
    local good, value = pcall(fn)
    if good then kept[key] = value end
  end
  keep("day", function() return integer(raw.day, 1) end)
  keep("coins", function() return integer(raw.coins, 0) end)
  kept.owned = flags(raw.owned, { "nozzle", "pip", "scraper" })
  kept.visits, kept.taught = flags(raw.visits, Catalog.REGULAR_ORDER), taught(raw)
  local settings = flags(raw.settings, { "mute", "reduced_motion", "high_contrast" })
  kept.settings = { mute = settings.mute == true, reduced_motion = settings.reduced_motion == true,
    high_contrast = settings.high_contrast == true }
  keep("first_piece", function()
    assert(Catalog.get(raw.first_piece.motif))
    return first(raw.first_piece, old)
  end)
  if raw.finale then keep("finale", function() return piece(raw.finale, old) end) end
  kept.book = {}
  for _, id in ipairs(Catalog.ORDER) do
    local good, best = pcall(function() return piece(raw.book[id], old) end)
    if good then kept.book[id] = best end
  end
  -- Open days follow the celebration cake; without it the player bakes it again.
  if kept.day and kept.day > 7 and not kept.finale then kept.day = 7 end
  if kept.day == 7 and kept.finale or not kept.day and kept.finale then kept.day = 8 end
  if (kept.day or 1) < 7 then kept.finale = nil end
  return kept
end

function M.pack(game)
  return { version = M.VERSION, state = game:snapshot() }
end

-- The state, or nil and what could be rescued (both go to Game.new).
function M.unpack(value)
  if type(value) ~= "table" then return nil end
  -- Orders have changed since older records, so their day starts over; everything earned is kept.
  if value.version ~= M.VERSION then return nil, rescue(value.state, true) end
  local valid, state = pcall(read, value.state, false)
  if valid then return state end
  return nil, rescue(value.state, false)
end

return M

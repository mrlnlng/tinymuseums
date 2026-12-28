local Catalog = require "lua.bakery_catalog"
local Tuning = require "lua.bakery_tuning"
local Icing = require "lua.bakery_icing"

local M, Game = {}, {}
Game.__index = Game

local live = { open = true, piping = true }
local shopping = { open = true, piping = true, closed = true, practice = true }

local function copy(value)
  if type(value) ~= "table" then return value end
  local out = {}
  for k, v in pairs(value) do out[k] = copy(v) end
  return out
end

local function random(s, lo, hi)
  -- The multiplication stays within Lua's exact integer range.
  s.rng = (1664525 * s.rng + 1013904223) % 4294967296
  return lo + math.floor(s.rng / 4294967296 * (hi - lo + 1))
end

local function plan(s)
  local day = s.day
  local unlocked = Catalog.unlocked(day)
  local remaining = copy(Tuning.stock)
  local special = Tuning.specials[day] or {}
  local count = special.count or random(s, unpack(Tuning.arrivals))
  local orders, planned = {}, {}
  local function add(id)
    local family = Catalog.get(id).family
    remaining[family] = remaining[family] - 1
    orders[#orders + 1] = { motif = id }
    planned[id] = true
  end
  -- Allocate the introductions before filling any spaces from the random pool.
  for _, id in ipairs(unlocked) do
    if Catalog.get(id).day == day then add(id) end
  end
  while #orders < count do
    local eligible, unfiled = {}, {}
    for _, id in ipairs(unlocked) do
      if remaining[Catalog.get(id).family] > 0 then
        eligible[#eligible + 1] = id
        if special.favor_unfiled and not s.book[id] and not planned[id] then unfiled[#unfiled + 1] = id end
      end
    end
    local pool = #unfiled > 0 and unfiled or eligible
    add(pool[random(s, 1, #pool)])
  end
  local at = 0
  for i, order in ipairs(orders) do
    if i > 1 then
      local gap = special.gaps and special.gaps[i]
      gap = gap or (i % 2 == 0 and (special.short_gap or Tuning.short_gap)
        or (special.long_gap or Tuning.long_gap))
      at = at + random(s, unpack(gap))
    end
    order.at = at
  end
  return orders
end

local function morning(s)
  s.phase, s.clock, s.next_arrival = "morning", 0, 1
  s.stock, s.reserved, s.queue = copy(Tuning.stock), { cookie = 0, tart = 0, cake = 0 }, {}
  s.active, s.summary = nil, nil
  s.shift_coins, s.served, s.walkouts, s.missed, s.gone = 0, 0, 0, {}, {}
  s.pip_greeted = false
  s.plan = plan(s)
end

-- `kept` is what bakery_save.lua could rescue from a damaged record: that day starts over with it.
function M.new(saved_state, seed, kept)
  local s = copy(saved_state)
  if not s then
    s = {
      day = 1, coins = 0, rng = math.floor(seed or 1) % 4294967296, next_id = 1,
      owned = {}, book = {}, visits = {}, missed_greetings = {},
      settings = { mute = false, reduced_motion = false, high_contrast = false },
    }
    for k, v in pairs(kept or {}) do s[k] = copy(v) end
    morning(s)
  end
  local g = setmetatable({ s = s, events = {}, paused = false }, Game)
  if s.active then
    g.trace = Icing.new(s.active.motif, s.active.wide)
    g.trace:import(s.active.strokes)
    s.active.strokes = nil
  end
  return g
end

function Game:snapshot()
  local s = copy(self.s)
  if self.trace then s.active.strokes = self.trace:export() end
  return s
end

local function emit(g, kind, data)
  local e = data or {}
  e.kind = kind
  g.events[#g.events + 1] = e
end

function Game:take_events()
  local events = self.events
  self.events = {}
  return events
end

local function pick_regular(g, motif)
  local s, last = g.s, g.last
  local busy, available, fresh = {}, {}, {}
  if s.active and s.active.regular then busy[s.active.regular] = true end
  if last and s.clock - last.at < Tuning.farewell then busy[last.regular] = true end
  for _, ticket in ipairs(s.queue) do busy[ticket.regular] = true end
  for _, id in ipairs(Catalog.REGULAR_ORDER) do
    local gone = s.gone[id]
    if not busy[id] and not (gone and s.clock - gone < Tuning.back_after) then
      if not gone and Catalog.REGULARS[id].favorite == motif then return id end
      available[#available + 1] = id
      if not gone then fresh[#fresh + 1] = id end
    end
  end
  -- Someone who gave up today comes back only when nobody else can.
  if #fresh > 0 then available = fresh end
  if #available == 0 then return end
  return available[random(s, 1, #available)]
end

-- A quick baker would only ever see one customer: while the line is short, the next ones come sooner.
local function hurry(s, special)
  local nxt = s.plan[s.next_arrival]
  if not nxt or s.next_arrival == (special and special.lull)
    or #s.queue >= (Tuning.line[s.day] or Tuning.line_after) then return end
  local early = nxt.at - (s.clock + Tuning.hurry)
  if early <= 0 then return end
  for i = s.next_arrival, #s.plan do s.plan[i].at = s.plan[i].at - early end
end

local function arrive(g)
  local s = g.s
  local special = Tuning.specials[s.day]
  hurry(s, special)
  while s.plan[s.next_arrival] and s.plan[s.next_arrival].at <= s.clock do
    local order = s.plan[s.next_arrival]
    local regular = pick_regular(g, order.motif)
    if not regular then return end
    local person, family = Catalog.REGULARS[regular], Catalog.get(order.motif).family
    local patience = s.next_arrival == 1 and Tuning.first_patience or random(s, unpack(Tuning.patience))
    local line = s.missed_greetings[regular] and person.missed
      or s.visits[regular] and person.again or person.first
    if special and special.pip_line and s.owned.pip and not s.pip_greeted
      and not s.missed_greetings[regular] then
      line, s.pip_greeted = special.pip_line, true
    end
    local ticket = { id = s.next_id, regular = regular, name = person.name, motif = order.motif,
      family = family, patience = patience, patience_max = patience, line = line }
    s.missed_greetings[regular], s.visits[regular] = nil, true
    s.next_id, s.next_arrival = s.next_id + 1, s.next_arrival + 1
    s.reserved[family] = s.reserved[family] + 1
    s.queue[#s.queue + 1] = ticket
    emit(g, "arrive", { id = ticket.id })
  end
end

local function close(g)
  local s = g.s
  s.summary = { day = s.day, coins = s.shift_coins, served = s.served,
    walkouts = s.walkouts, missed = copy(s.missed) }
  s.phase = "closed"
  emit(g, "closed")
end

local function close_when_done(g)
  local s = g.s
  -- The last customer is seen off before the sign is turned.
  if g.last and s.clock - g.last.at < Tuning.farewell then return end
  if s.phase == "open" and #s.queue == 0 and s.next_arrival > #s.plan then
    if s.day == 7 and not s.finale then s.phase = "finale" else close(g) end
  end
end

function Game:open_shop()
  if self.s.phase ~= "morning" then return end
  self.s.phase = "open"
  arrive(self)
  return self.s.phase
end

function Game:mood(ticket)
  local fraction = ticket.patience / ticket.patience_max
  if fraction > 0.6 then return "happy" end
  if fraction < 0.25 then return "fidget" end
  return "waiting"
end

local function remove(s, index)
  local ticket = table.remove(s.queue, index)
  s.reserved[ticket.family] = s.reserved[ticket.family] - 1
  return ticket
end

function Game:tick(dt)
  local s = self.s
  if self.paused or not live[s.phase] or (s.active and s.active.finale) then return end
  dt = math.min(0.1, dt)
  if dt <= 0 then return end
  s.clock = s.clock + dt
  local drain = dt * (s.owned.pip and Tuning.pip_rate or 1)
  local index = 1
  while index <= #s.queue do
    local t = s.queue[index]
    local mood = self:mood(t)
    t.patience = t.patience - drain
    if t.patience <= 0 then
      remove(s, index)
      s.walkouts = s.walkouts + 1
      s.missed_greetings[t.regular], s.gone[t.regular] = true, s.clock
      local seen
      for _, id in ipairs(s.missed) do if id == t.regular then seen = true end end
      if not seen then s.missed[#s.missed + 1] = t.regular end
      emit(self, "walkout", { id = t.id, regular = t.regular })
    else
      if mood ~= "fidget" and self:mood(t) == "fidget" then emit(self, "fidget", { id = t.id }) end
      index = index + 1
    end
  end
  arrive(self)
  close_when_done(self)
end

local function start_trace(g, order, phase)
  local strokes = order.strokes
  order.wide, order.scraped, order.strokes = not not g.s.owned.nozzle, order.scraped == true, nil
  g.s.active, g.s.phase = order, phase
  g.trace = Icing.new(order.motif, order.wide)
  g.trace:import(strokes)
end

-- Put a customer's pastry on the bench: `id`, or whoever has waited longest. A pastry already there is set aside
-- as it is, with its customer back in line, and is taken up again where it was left.
function Game:take(id)
  local s = self.s
  local back = s.phase == "piping" and not s.active.finale and s.active
  if s.phase ~= "open" and not back then return false end
  local index = not id and 1
  for i, t in ipairs(s.queue) do if t.id == id then index = i end end
  if not index or not s.queue[index] or (back and not id) then return false end
  local ticket = remove(s, index)
  s.stock[ticket.family] = s.stock[ticket.family] - 1
  if back then
    back.wide, back.scraped = nil, back.scraped or nil
    back.strokes = #self.trace.segments > 0 and self.trace:export() or nil
    s.stock[back.family] = s.stock[back.family] + 1
    s.reserved[back.family] = s.reserved[back.family] + 1
    local at = 1
    while s.queue[at] and s.queue[at].id < back.id do at = at + 1 end
    table.insert(s.queue, at, back)
  end
  start_trace(self, ticket, "piping")
  return true
end

function Game:clear()
  if self.trace then self.trace:clear() end
end

function Game:scrape()
  local order = self.s.active
  if not order or not self.s.owned.scraper or order.scraped or not self.trace:undo() then return false end
  order.scraped = true
  return true
end

local function record(s, motif, accuracy, strokes)
  local previous = s.book[motif]
  if previous and previous.accuracy >= accuracy then return false end
  s.book[motif] = { accuracy = accuracy, strokes = copy(strokes) }
  return true
end

function Game:serve()
  local s = self.s
  if s.phase ~= "piping" then return end
  local order, trace = s.active, self.trace
  trace:up()
  local score, strokes = trace:score(), trace:export()
  local receipt = copy(score)
  receipt.motif, receipt.regular, receipt.name, receipt.strokes = order.motif, order.regular, order.name, strokes
  record(s, order.motif, score.accuracy, strokes)
  s.active, self.trace = nil, nil
  if order.finale then
    receipt.base, receipt.tip, receipt.total = 0, 0, 0
    s.finale = { strokes = strokes, accuracy = score.accuracy }
    s.phase = "table"
  else
    if not s.first_piece then s.first_piece = { motif = order.motif, strokes = copy(strokes) } end
    s.phase, self.last = "open", { regular = order.regular, at = s.clock }
    s.coins, s.shift_coins = s.coins + receipt.total, s.shift_coins + receipt.total
    s.served = s.served + 1
  end
  local event = copy(receipt)
  event.id, event.finale = order.id, order.finale
  emit(self, "served", event)
  return receipt
end

function Game:next()
  local s = self.s
  if s.phase ~= "table" then return end
  close(self)
  return s.phase
end

function Game:next_day()
  if self.s.phase ~= "closed" then return end
  self.s.day, self.last = self.s.day + 1, nil
  morning(self.s)
  return self.s.phase
end

function Game:start_finale()
  if self.s.phase ~= "finale" then return false end
  start_trace(self, { motif = "doorway", family = "cake", finale = true }, "piping")
  return true
end

function Game:start_practice(motif)
  local s = self.s
  local design = Catalog.get(motif)
  if not s.finale or not design or (s.phase ~= "morning" and s.phase ~= "closed") then return false end
  start_trace(self, { motif = motif, family = design.family, return_phase = s.phase }, "practice")
  return true
end

function Game:finish_practice()
  local s = self.s
  if s.phase ~= "practice" then return end
  self.trace:up()
  local accuracy = self.trace:score().accuracy
  local improved = record(s, s.active.motif, accuracy, self.trace:export())
  return { accuracy = accuracy, best = s.book[s.active.motif].accuracy, improved = improved }
end

function Game:leave_practice()
  local s = self.s
  if s.phase ~= "practice" then return end
  s.phase, s.active, self.trace = s.active.return_phase, nil, nil
  return s.phase
end

function Game:shop()
  local s, out = self.s, {}
  for i, item in ipairs(Tuning.shop) do
    out[i] = { id = item.id, title = item.title, price = item.price, text = item.text,
      owned = not not s.owned[item.id], offered = s.day >= item.day, affordable = s.coins >= item.price }
  end
  return out
end

function Game:buy(id)
  local s = self.s
  if not shopping[s.phase] then return false, "phase" end
  for _, item in ipairs(Tuning.shop) do
    if item.id == id then
      if s.owned[id] then return false, "owned" end
      if s.day < item.day then return false, "unavailable" end
      if s.coins < item.price then return false, "coins" end
      s.coins, s.owned[id] = s.coins - item.price, true
      -- The pastry on the bench gets the new nozzle too.
      if id == "nozzle" and self.trace then
        local strokes = self.trace:export()
        s.active.wide, self.trace = true, Icing.new(s.active.motif, true)
        self.trace:import(strokes)
      end
      emit(self, "bought", { item = id })
      return true
    end
  end
  return false, "unknown"
end

return M

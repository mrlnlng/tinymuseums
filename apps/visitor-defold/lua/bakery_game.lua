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
  local special = Tuning.specials[day] or {}
  -- The day's designs: the new ones and a few more, the same on the counter's menu all day.
  local on, rest, unlocked = {}, {}, {}
  local room = Tuning.designs
  for _, id in ipairs(Catalog.unlocked(day)) do
    if Catalog.get(id).day == day then on[id], room = true, room - 1
    else table.insert(rest, special.favor_unfiled and not s.book[id] and 1 or #rest + 1, id) end
  end
  while room > 0 and #rest > 0 do
    local unfiled = 0
    if special.favor_unfiled then for _, id in ipairs(rest) do if not s.book[id] then unfiled = unfiled + 1 end end end
    on[table.remove(rest, random(s, 1, unfiled > 0 and unfiled or #rest))], room = true, room - 1
  end
  for _, id in ipairs(Catalog.ORDER) do if on[id] then unlocked[#unlocked + 1] = id end end
  s.menu = unlocked
  local remaining = copy(Tuning.most)
  local frostings, toppings = Catalog.stocked("FROSTING", day), Catalog.stocked("TOPPING", day)
  local count = special.count or random(s, unpack(Tuning.arrivals))
  local orders, planned = {}, {}
  local function add(id, family)
    if not family then
      local bases = {}
      for _, f in ipairs(Catalog.FAMILY_ORDER) do if remaining[f] > 0 then bases[#bases + 1] = f end end
      family = bases[random(s, 1, #bases)]
    end
    remaining[family] = remaining[family] - 1
    -- The very first order is a plain one. Whatever is new on the tray today is asked for early.
    local n = #orders + 1
    local frosting = n == 2 and frostings[#frostings] or n == 1 and day == 1 and "berry" or frostings[random(s, 1, #frostings)]
    local topping
    if n == 2 or n > 2 and random(s, 1, 100) <= Tuning.topped then
      topping = n == 2 and toppings[#toppings] or toppings[random(s, 1, #toppings)]
    end
    orders[n] = { motif = id, family = family, frosting = frosting, topping = topping }
    planned[id] = true
  end
  -- Allocate the introductions before filling any spaces from the random pool.
  for _, id in ipairs(unlocked) do
    if Catalog.get(id).day == day then add(id, Catalog.get(id).family) end
  end
  while #orders < count do
    local eligible, unfiled = {}, {}
    for _, id in ipairs(unlocked) do
      eligible[#eligible + 1] = id
      if special.favor_unfiled and not s.book[id] and not planned[id] then unfiled[#unfiled + 1] = id end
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
  s.queue = {}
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
      owned = {}, book = {}, visits = {}, missed_greetings = {}, taught = {},
      settings = { mute = false, reduced_motion = false, high_contrast = false },
    }
    for k, v in pairs(kept or {}) do s[k] = copy(v) end
    morning(s)
  end
  local g = setmetatable({ s = s, events = {}, paused = false }, Game)
  g:bench()
  return g
end

-- What the player is making is `order.work`: { base, design, frosting, bits = { { topping, x, y } }, strokes, scraped }.
-- On the bench its strokes live in self.trace, once there is a design to trace.
function Game:bench()
  local order = self.s.active
  local work = order and order.work
  self.trace = nil
  if work and work.design then
    self.trace = Icing.new(work.design, not not self.s.owned.nozzle)
    self.trace:import(work.strokes)
  end
end

function Game:keep()
  if self.trace then self.s.active.work.strokes = self.trace:export() end
end

function Game:snapshot()
  self:keep()
  return copy(self.s)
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
    local person = Catalog.REGULARS[regular]
    local patience = s.next_arrival == 1 and Tuning.first_patience or random(s, unpack(Tuning.patience))
    local line = s.missed_greetings[regular] and person.missed
      or s.visits[regular] and person.again or person.first
    if special and special.pip_line and s.owned.pip and not s.pip_greeted
      and not s.missed_greetings[regular] then
      line, s.pip_greeted = special.pip_line, true
    end
    local ticket = { id = s.next_id, regular = regular, name = person.name, motif = order.motif,
      family = order.family, frosting = order.frosting, topping = order.topping,
      patience = patience, patience_max = patience, line = line, work = { bits = {} } }
    s.missed_greetings[regular], s.visits[regular] = nil, true
    s.next_id, s.next_arrival = s.next_id + 1, s.next_arrival + 1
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
  return table.remove(s.queue, index)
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

-- Bring a customer's order to the bench. The pastry already there is set aside as it is, with its customer back in
-- line, and is taken up again where it was left.
function Game:take(id)
  local s = self.s
  local back = s.phase == "piping" and not s.active.finale and s.active
  if s.phase ~= "open" and not back then return false end
  local index
  for i, t in ipairs(s.queue) do if t.id == id then index = i end end
  if not index then return false end
  local ticket = remove(s, index)
  if back then
    self:keep()
    local at = 1
    while s.queue[at] and s.queue[at].id < back.id do at = at + 1 end
    table.insert(s.queue, at, back)
  end
  s.active, s.phase = ticket, "piping"
  self:bench()
  return true
end

-- kind: "base", "design" or "frosting". All can be changed until the pastry is served; the icing stays.
function Game:pick(kind, id)
  local order = self.s.active
  local known = { base = Catalog.FAMILIES, design = Catalog, frosting = Catalog.FROSTINGS }
  if not order or not known[kind] then return false end
  if kind == "design" then if not Catalog.get(id) then return false end
  elseif not known[kind][id] then return false end
  if kind ~= "frosting" and (order.finale or self.s.phase == "practice") then return false end
  self:keep()
  order.work[kind] = id
  if kind == "design" then self:bench() end
  return true
end

function Game:put(topping, x, y)
  local work = self.s.active and self.s.active.work
  if not work or not work.base or not Catalog.TOPPINGS[topping] or #work.bits >= Tuning.toppings
    or x * x + y * y > Tuning.surface^2 then return false end
  work.bits[#work.bits + 1] = { topping, x, y }
  return true
end

function Game:lift(index)
  local work = self.s.active and self.s.active.work
  return work and table.remove(work.bits, index) and true or false
end

function Game:clear(toppings)
  if toppings then self.s.active.work.bits = {}
  elseif self.trace then self.trace:clear() end
end

function Game:scrape()
  local work = self.s.active and self.s.active.work
  if not work or not self.trace or not self.s.owned.scraper or work.scraped or not self.trace:undo() then return false end
  work.scraped = true
  return true
end

-- How near the toppings are to what was asked, 0 to 1. Each place takes the nearest right one; extras count against.
function M.topped(order)
  local bits = order.work.bits
  if not order.topping then return math.max(0, 1 - 0.25 * #bits) end
  local spots, sum, used = Catalog.spots(order.motif), 0, {}
  local near, far = unpack(Tuning.topping)
  for _, spot in ipairs(spots) do
    local best, at = 0, nil
    for i, b in ipairs(bits) do
      if not used[i] and b[1] == order.topping then
        local d = math.sqrt((b[2] - spot[1])^2 + (b[3] - spot[2])^2)
        local q = math.max(0, math.min(1, (far - d) / (far - near)))
        if q > best then best, at = q, i end
      end
    end
    if at then used[at] = true; sum = sum + best end
  end
  return sum / math.max(#spots, #bits)
end

-- The whole pastry against the order. The drawing is the most of it; the rest only takes away.
function M.judge(order, icing)
  local work, motif = order.work, Catalog.get(order.motif)
  local r = { icing = icing.accuracy, base_ok = work.base == order.family, design_ok = work.design == order.motif,
    frosting_ok = work.frosting == order.frosting, topped = M.topped(order) }
  local keep = 1 - (r.base_ok and 0 or Tuning.wrong) - (r.frosting_ok and 0 or Tuning.wrong) - Tuning.wrong * (1 - r.topped)
  r.accuracy = icing.accuracy * keep * (r.design_ok and 1 or Tuning.wrong_design)
  r.base, r.tip = Icing.pay(motif.tier, r.accuracy)
  r.total, r.grade = r.base + r.tip, Icing.grade(r.accuracy)
  if not r.design_ok then r.hint = "They asked for the " .. motif.title .. " design."
  elseif not r.base_ok then r.hint = "They asked for a " .. order.family .. "."
  elseif not r.frosting_ok then r.hint = "They asked for " .. Catalog.FROSTINGS[order.frosting].title:lower() .. "."
  elseif r.topped < 0.75 then
    local wanted = order.topping and Catalog.TOPPINGS[order.topping].title:lower()
    r.hint = not wanted and "They didn't ask for toppings."
      or #work.bits == 0 and "They were hoping for " .. wanted .. "." or "Put " .. wanted .. " right on the pale ones."
  else r.hint = icing.hint end
  return r
end

-- How a pastry looks, for the book and the slip.
local function look(order, strokes)
  local work = order.work
  return { family = work.base, frosting = work.frosting, bits = copy(work.bits), strokes = copy(strokes) }
end

local function record(s, motif, accuracy, piece)
  local previous = s.book[motif]
  if previous and previous.accuracy >= accuracy then return false end
  s.book[motif] = piece
  piece.accuracy = accuracy
  return true
end

-- What is still missing before the pastry can go out: "base", "design", "frosting", "icing" or nothing.
function Game:missing()
  local work = self.s.active.work
  return not work.base and "base" or not work.design and "design" or not work.frosting and "frosting"
    or #self.trace.segments == 0 and "icing" or nil
end

local ASKED = { base = "family", design = "motif", frosting = "frosting", topping = "topping" }

-- Whether the pastry has what its order asks for of a kind. The player's own cake and practice ask only for something.
function Game:matches(kind)
  local order = self.s.active
  local work = order.work
  if order.finale or order.return_phase then return kind == "topping" or work[kind] ~= nil end
  if kind == "topping" then
    if not order.topping then return #work.bits == 0 end
    return M.topped(order) >= 0.9
  end
  return work[kind] == order[ASKED[kind]]
end

-- The first place still without the topping asked for; or, given a point, the bare place it is meant for.
function Game:spot(x, y)
  local order = self.s.active
  if not order or not order.topping then return end
  local near, far = unpack(Tuning.topping)
  local best, at = far, nil
  for _, p in ipairs(Catalog.spots(order.motif)) do
    local bare = true
    for _, b in ipairs(order.work.bits) do
      if (not x and b[1] == order.topping or x) and (b[2] - p[1])^2 + (b[3] - p[2])^2 < near^2 then bare = false end
    end
    if bare and not x then return p end
    local d = x and math.sqrt((x - p[1])^2 + (y - p[2])^2)
    if bare and d < best then best, at = d, p end
  end
  return at
end

-- What to do next: { kind, id = what to take or whom to serve, or pts = where on the pastry }. `held`: the topping in hand.
function Game:step(held)
  local s, order = self.s, self.s.active
  if s.phase == "open" then return s.queue[1] and { kind = "customer", id = s.queue[1].id } or nil end
  if s.phase ~= "piping" and s.phase ~= "practice" then return end
  for _, kind in ipairs({ "base", "design", "frosting" }) do
    if not self:matches(kind) then return { kind = kind, id = order[ASKED[kind]] } end
  end
  local path, pts = self.trace:left()
  if path and not self.trace.full then return { kind = "trace", path = path, pts = pts } end
  if not self:matches("topping") and order.topping then
    if held ~= order.topping then return { kind = "topping", id = order.topping } end
    local spot = self:spot()
    if spot then return { kind = "place", pts = { spot } } end
  end
  return { kind = "serve" }
end

-- The step a new player is being shown, if any: all of the first order, and the first toppings.
function Game:lesson(held)
  local s, order = self.s, self.s.active
  if order and (order.finale or order.return_phase) then return end
  if s.taught.order and (s.taught.topping or not (order and order.topping)) then return end
  local step = self:step(held)
  if not s.taught.order then return step end
  return step and (step.kind == "topping" or step.kind == "place" or step.kind == "serve") and step or nil
end

function Game:teach(on)
  self.s.taught = on and {} or { order = true, topping = true }
end

function Game:serve()
  local s = self.s
  if s.phase ~= "piping" or self:missing() then return end
  local order, trace = s.active, self.trace
  trace:up()
  local icing, strokes = trace:score(), trace:export()
  local receipt
  if order.finale then
    receipt = copy(icing)
    receipt.base, receipt.tip, receipt.total = 0, 0, 0
    s.finale = look(order, strokes)
    s.finale.accuracy = icing.accuracy
    s.phase = "table"
  else
    receipt = M.judge(order, icing)
    if not s.first_piece then
      s.first_piece = look(order, strokes)
      s.first_piece.motif = order.work.design
    end
    s.phase, self.last = "open", { regular = order.regular, at = s.clock }
    s.coins, s.shift_coins = s.coins + receipt.total, s.shift_coins + receipt.total
    s.served = s.served + 1
    s.taught.order, s.taught.topping = true, s.taught.topping or order.topping ~= nil or nil
  end
  record(s, order.work.design, icing.accuracy, look(order, strokes))
  receipt.made, receipt.order = look(order, strokes), order
  receipt.motif, receipt.regular, receipt.name, receipt.id, receipt.finale = order.motif, order.regular, order.name, order.id, order.finale
  s.active, self.trace = nil, nil
  emit(self, "served", copy(receipt))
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

local function start(g, order, phase)
  order.work = { base = order.family, design = order.motif, frosting = order.family == "tart" and "chocolate" or "berry", bits = {} }
  g.s.active, g.s.phase = order, phase
  g:bench()
end

-- The cake for the table is the player's own: any frosting, any toppings.
function Game:start_finale()
  if self.s.phase ~= "finale" then return false end
  start(self, { motif = "doorway", family = "cake", finale = true }, "piping")
  return true
end

function Game:start_practice(motif)
  local s = self.s
  local design = Catalog.get(motif)
  if not s.finale or not design or (s.phase ~= "morning" and s.phase ~= "closed") then return false end
  start(self, { motif = motif, family = design.family, return_phase = s.phase }, "practice")
  return true
end

function Game:finish_practice()
  local s = self.s
  if s.phase ~= "practice" then return end
  self.trace:up()
  local accuracy = self.trace:score().accuracy
  local improved = record(s, s.active.motif, accuracy, look(s.active, self.trace:export()))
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
      if id == "nozzle" and self.trace then self:keep(); self:bench() end
      emit(self, "bought", { item = id })
      return true
    end
  end
  return false, "unknown"
end

return M

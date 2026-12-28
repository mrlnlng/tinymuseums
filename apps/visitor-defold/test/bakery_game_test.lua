local Catalog = require "lua.bakery_catalog"
local Game = require "lua.bakery_game"

local function advance(g, seconds)
  for _ = 1, math.ceil(seconds*10) do g:tick(0.1) end
end

local function exact(g)
  for _, path in ipairs(Catalog.get(g.s.active.motif).paths) do
    g.trace:down(unpack(path.pts[1]))
    for i = 2, #path.pts do g.trace:move(unpack(path.pts[i])) end
    g.trace:up()
  end
end

local function check_inventory(g)
  local s = g.s
  local regulars, counts = {}, { cookie = 0, tart = 0, cake = 0 }
  ok(s.coins >= 0)
  for _, t in ipairs(s.queue) do
    ok(not regulars[t.regular], "duplicate regular")
    regulars[t.regular] = true
    counts[t.family] = counts[t.family] + 1
  end
  for _, family in ipairs(Catalog.FAMILY_ORDER) do
    ok(s.stock[family] >= 0 and s.reserved[family] >= 0)
    ok(s.reserved[family] <= s.stock[family])
    eq(s.reserved[family], counts[family])
  end
end

test("a heart stays active through three minutes and walkouts, then pays once", function()
  local g = Game.new(nil, 7)
  eq(g:open_shop(), "open")
  eq(#g.s.queue, 1)
  ok(g:take())
  local path = Catalog.get("heart").paths[1].pts
  g.trace:down(unpack(path[1]))
  g.trace:move(unpack(path[2]))
  advance(g, 180)
  ok(g.trace.piping)
  eq(#g.s.queue, 0)
  ok(g.s.walkouts >= 5)
  for i = 3, #path do g.trace:move(unpack(path[i])) end
  eq(g:serve().total, 8)
  eq(g:serve(), nil)
  eq(g.s.coins, 8)
  eq(g:next(), nil)
  advance(g, 4)
  eq(g.s.phase, "closed")
  eq(g.s.summary.coins, 8)
end)

test("shop guards repeat and unavailable purchases and Pip slows patience", function()
  local g = Game.new()
  g:open_shop()
  ok(not g:buy("pip"))
  g.s.coins = 65
  ok(g:buy("pip"))
  ok(not g:buy("pip"))
  eq(g.s.coins, 20)
  ok(g:buy("nozzle"))
  ok(not g:buy("scraper"))
  eq(g.s.coins, 0)
  g:tick(500)
  near(g.s.queue[1].patience, 89.94)
  g.paused = true
  advance(g, 300)
  near(g.s.queue[1].patience, 89.94)
  ok(g:take())
  ok(g.trace.wide)
  ok(not g:buy("scraper"))
end)

test("a pastry set aside keeps its icing, its place in line and its scraper use", function()
  local g = Game.new(nil, 8, { owned = { scraper = true } })
  g:open_shop()
  advance(g, 8)
  local heart, star = g.s.queue[1], g.s.queue[2]
  ok(g:take())
  eq(g.s.active.id, heart.id)
  ok(not g:take(), "nothing to switch to without a customer")
  ok(not g:take(999))
  ok(not g:take(heart.id), "already on the bench")
  local pts = Catalog.get("heart").paths[1].pts
  g.trace:down(0, 0); g.trace:up()
  ok(g:scrape())
  g.trace:down(unpack(pts[1]))
  for i = 2, 20 do g.trace:move(unpack(pts[i])) end
  local score, count = g.trace:score().accuracy, #g.trace.segments
  ok(g:take(star.id))
  eq(g.s.active.id, star.id)
  eq(#g.trace.segments, 0)
  eq(g.s.queue[1].id, heart.id)
  eq(g.s.stock.cookie, 3)
  eq(g.s.stock.tart, 2)
  check_inventory(g)
  local waited = heart.patience
  g:tick(0.1)
  ok(heart.patience < waited, "someone set aside waits again")
  g.trace:down(0, 0)
  ok(g:take(heart.id), "an iced pastry can be set aside too")
  near(g.trace:score().accuracy, score)
  eq(#g.trace.segments, count)
  ok(not g.trace.piping)
  ok(not g:scrape(), "the scraper is once per pastry")
  eq(#g.s.queue[1].strokes, 1)
  check_inventory(g)
end)

test("the last customer is seen off before closing, and nobody served steps straight back in", function()
  local g = Game.new(nil, 4)
  g:open_shop()
  local served = {}
  for _ = 1, 6000 do
    if g.s.phase == "closed" then break end
    if g:take() then served[g.s.active.regular] = g.s.clock; g:serve(); eq(g.s.phase, "open") end
    g:tick(0.1)
    for _, e in ipairs(g:take_events()) do
      if e.kind == "arrive" then
        for _, t in ipairs(g.s.queue) do
          if t.id == e.id and served[t.regular] then ok(g.s.clock - served[t.regular] >= 2.9) end
        end
      end
    end
  end
  eq(g.s.phase, "closed")
  ok(g.s.clock - g.last.at >= 2.9)
  g:next_day()
  g:open_shop()
  advance(g, 400)
  eq(g.s.phase, "closed", "yesterday's goodbye does not hold up today")
end)

test("a nozzle bought at the bench helps the pastry already there", function()
  local g = Game.new(nil, 7, { coins = 20 })
  g:open_shop()
  g:take()
  for i, p in ipairs(Catalog.get("heart").paths[1].pts) do g.trace[i == 1 and "down" or "move"](g.trace, p[1] + 9, p[2]) end
  g.trace:up()
  local before = g.trace:score().accuracy
  ok(g:buy("nozzle"))
  ok(g.trace.wide and g.trace:score().accuracy > before)
end)

test("a quick baker still has a line, and day three still opens with a lull", function()
  local function busiest(day, work)
    local g = Game.new(nil, 21, { day = day })
    g:open_shop()
    local most, two, ticks, left = 0, 0, 0, 0
    while g.s.phase ~= "closed" and g.s.phase ~= "finale" and ticks < 6000 do
      if g.s.phase == "open" and g:take() then left = work
      elseif g.s.phase == "piping" and left <= 0 then g:serve(); g:next() end
      left, ticks = left - 0.1, ticks + 1
      g:tick(0.1)
      if g.s.phase == "piping" and #g.s.queue >= 1 then two = two + 1 end
      most = math.max(most, #g.s.queue)
    end
    return most, two / ticks
  end
  for _, day in ipairs({ 1, 2, 4, 5, 9 }) do
    local most, share = busiest(day, 10)
    ok(most >= 2, "day " .. day .. " fills up")
    ok(share > 0.5, "day " .. day .. " usually has someone waiting: " .. share)
  end
  local g = Game.new(nil, 21, { day = 3 })
  g:open_shop()
  advance(g, 20)
  eq(#g.s.queue, 1)
end)

test("500 seeded shifts preserve reservations, nonnegative balances and single payouts", function()
  local speeds = { 0, 2, 10, 22, 45, 100 }
  for seed = 1, 500 do
    local g = Game.new(nil, seed)
    local speed = speeds[seed % #speeds + 1]
    local start_delay = seed % 40
    local start_at, finish_at = start_delay, 0
    local paid = {}
    g:open_shop()
    for _ = 1, 12000 do
      if g.s.phase == "closed" then break end
      local s = g.s
      if s.phase == "open" and s.queue[1] and s.clock >= start_at then
        local t = s.queue[1 + seed % #s.queue]
        ok(g:take(t.id))
        eq(s.active.id, t.id)
        finish_at = s.clock + speed
      elseif s.phase == "piping" and s.clock >= finish_at then
        local id, before = s.active.id, s.coins
        ok(not paid[id])
        if seed % 3 ~= 0 then exact(g) end
        local receipt = g:serve()
        paid[id] = true
        eq(s.coins, before + receipt.total)
        eq(g:serve(), nil)
        eq(s.coins, before + receipt.total)
        start_at = s.clock + start_delay
        if s.coins >= 20 and not s.owned.nozzle then ok(g:buy("nozzle")) end
        if s.coins >= 45 and not s.owned.pip then ok(g:buy("pip")) end
        g:next()
      end
      g:tick(0.1)
      check_inventory(g)
    end
    eq(g.s.phase, "closed")
    eq(g.s.summary.served + g.s.summary.walkouts, #g.s.plan)
    for _, event in ipairs(g:take_events()) do
      if event.kind == "served" then ok(paid[event.id]) paid[event.id] = nil end
    end
    eq(next(paid), nil)
  end
end)

test("every introduction arrives and an all-walkout week reaches the free finale", function()
  local g = Game.new(nil, 3)
  local missed, return_count = {}, 0
  for day = 1, 8 do
    eq(g.s.day, day)
    g:open_shop()
    local seen, overlap = {}, false
    if day == 3 then
      ok(g.s.plan[2].at - g.s.plan[1].at >= 24)
      ok(g.s.plan[4].at - g.s.plan[2].at <= 8)
    end
    if day == 5 then eq(#g.s.plan, 8) end
    for _ = 1, 3000 do
      for _, event in ipairs(g:take_events()) do
        if event.kind == "walkout" then missed[event.regular] = true end
        if event.kind == "arrive" then
          for _, ticket in ipairs(g.s.queue) do
            if ticket.id == event.id then
              seen[ticket.motif] = true
              if missed[ticket.regular] then
                eq(ticket.line, Catalog.REGULARS[ticket.regular].missed)
                missed[ticket.regular] = nil
                return_count = return_count + 1
              end
            end
          end
        end
      end
      if g.s.queue[2] and g.s.queue[1].motif ~= g.s.queue[2].motif then overlap = true end
      check_inventory(g)
      if g.s.phase ~= "open" then break end
      g:tick(0.1)
    end
    for _, id in ipairs(Catalog.unlocked(day)) do
      if Catalog.get(id).day == day then ok(seen[id], id .. " arrived") end
    end
    if day == 4 then ok(overlap) end
    eq(g.s.coins, 0)
    if day == 7 then
      eq(g.s.phase, "finale")
      g.s.stock.cake = 0
      ok(g:start_finale())
      exact(g)
      eq(g:serve().total, 0)
      eq(g:serve(), nil)
      eq(g.s.phase, "table")
      ok(g.s.finale.accuracy > 99)
      eq(g.s.stock.cake, 0)
      g:next()
      ok(g:start_practice("star"))
      exact(g)
      local practice = g:finish_practice()
      ok(practice.improved and practice.best > 99)
      eq(g:finish_practice().improved, false)
      eq(g:leave_practice(), "closed")
    end
    eq(g.s.phase, "closed")
    eq(g.s.summary.walkouts, #g.s.plan)
    eq(g:next_day(), "morning")
    eq(g:next_day(), nil)
  end
  ok(return_count > 0)
end)

test("scraper is offered on day five and can only be used once per pastry", function()
  local g = Game.new(nil, 53)
  for _ = 1, 4 do
    g:open_shop()
    advance(g, 280)
    eq(g:next_day(), "morning")
  end
  g.s.coins = 35
  g:open_shop()
  ok(g:buy("scraper"))
  ok(g:take())
  ok(not g:scrape())
  g.trace:down(0, 0)
  g.trace:move(10, 10)
  g.trace:up()
  ok(g:scrape())
  eq(#g.trace.segments, 0)
  g:clear()
  g.trace:down(0, 0)
  g.trace:move(10, 10)
  g.trace:up()
  ok(not g:scrape())
  ok(#g.trace.segments > 0)
end)

test("a customer who walked out does not step straight back in", function()
  for seed = 1, 60 do
    local g, left = Game.new(nil, seed, { day = 5 }), {}
    g:open_shop()
    while g.s.phase == "open" do
      g:tick(0.1)
      for _, e in ipairs(g:take_events()) do
        if e.kind == "walkout" then left[e.regular] = g.s.clock end
        if e.kind == "arrive" then
          for _, t in ipairs(g.s.queue) do
            if t.id == e.id and left[t.regular] then ok(g.s.clock - left[t.regular] >= 19.9) end
          end
        end
      end
    end
    eq(g.s.phase, "closed")
  end
end)

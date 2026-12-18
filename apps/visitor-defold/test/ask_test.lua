local Ask = require "lua.ask"

test("ask: one open ask at a time, settled by the answer or after waiting too long", function()
  local a = Ask.new()
  ok(Ask.ask(a, "p1", 0)); ok(Ask.waiting_on(a, "p1", 1)); ok(not Ask.waiting_on(a, "p2", 1))
  ok(not Ask.ask(a, "p2", 5), "still waiting on p1")
  ok(Ask.settle(a, "p1")); ok(not Ask.waiting_on(a, "p1", 6))
  ok(Ask.ask(a, "p2", 6))
  ok(not Ask.waiting_on(a, "p2", 6 + Ask.WAIT_SECONDS), "gives up waiting")
  ok(Ask.ask(a, "p3", 6 + Ask.WAIT_SECONDS))
end)

test("ask: notices come one per asker, oldest first, and close themselves after 20 s", function()
  local a = Ask.new()
  ok(Ask.incoming(a, "p1", "visit", 0)); ok(not Ask.incoming(a, "p1", "visit", 1), "a duplicate is ignored")
  ok(Ask.incoming(a, "p2", "visit", 5))
  eq(Ask.current(a).pid, "p1")
  eq(#Ask.expired(a, 19), 0)
  local gone = Ask.expired(a, 20)
  eq(#gone, 1); eq(gone[1].pid, "p1"); eq(Ask.current(a).pid, "p2")
  eq(Ask.drop(a, "p2").pid, "p2"); eq(Ask.current(a), nil)
  ok(Ask.incoming(a, "p1", "visit", 30), "a new ask after the last was answered")
end)

test("ask: a visitor leaving forgets their notice and our wait on them", function()
  local a = Ask.new()
  Ask.ask(a, "p1", 0); Ask.incoming(a, "p1", "visit", 0)
  local dropped, waited = Ask.left(a, "p1")
  eq(dropped.pid, "p1"); ok(waited); ok(not Ask.waiting_on(a, "p1", 1)); eq(Ask.current(a), nil)
end)

test("ask: the cards fit every window and point at their visitor", function()
  eq(Ask.scale(1440, 900), 1); eq(Ask.scale(1280, 720), 1)
  ok(Ask.scale(375, 667) < 1 and Ask.scale(375, 667) >= 0.6)
  ok(Ask.scale(757, 283) < 0.65, "small on a sideways phone")
  for _, size in ipairs({ { 1440, 900 }, { 820, 1180 }, { 375, 667 }, { 390, 844 }, { 430, 932 }, { 828, 309 }, { 757, 283 } }) do
    local W, H = size[1], size[2]
    local k = Ask.scale(W, H)
    for _, x in ipairs({ 0, W / 2, W }) do
      local p = Ask.card_place(W, H, k, x, H * 0.6)
      ok(p.x >= Ask.MARGIN - 1e-9 and p.x + p.w <= W - Ask.MARGIN + 1e-9, ("card inside %dx%d at %d"):format(W, H, x))
      ok(p.y >= Ask.MARGIN - 1e-9 and p.y + p.h <= H, ("card on screen %dx%d"):format(W, H))
      ok(p.pointer >= 0 and p.pointer <= p.w)
    end
    local n = Ask.notice_place(W, H, k, 60)
    ok(n.x >= Ask.MARGIN - 1e-9 and n.x + n.w <= W - Ask.MARGIN + 1e-9 and n.y + n.h <= H, ("notice fits %dx%d"):format(W, H))
  end
  local c = Ask.card_place(1440, 900, 1, nil, nil, 99)
  eq(c.x, (1440 - Ask.CARD_W) / 2); eq(c.y, 99); eq(c.pointer, nil)
  -- The open chat panel (left 1070, bottom 370) draws over the scene: a card near it moves left of it.
  local under = Ask.card_place(1440, 900, 1, 1000, 500, 12, { left = 1070, bottom = 370 })
  ok(under.x + under.w <= 1070, "card keeps out from under the chat panel")
  local below = Ask.card_place(1440, 900, 1, 1000, 800, 12, { left = 1070, bottom = 370 })
  eq(below.x, 1000 - Ask.CARD_W / 2, "a card below the panel stays over its visitor")
end)

test("ask: our open ask remembers what it was for", function()
  local a = Ask.new()
  Ask.ask(a, "p1", 0, "rps")
  eq(Ask.waiting_for(a, "p1", 1), "rps"); eq(Ask.waiting_for(a, "p2", 1), nil)
  Ask.settle(a, "p1"); Ask.ask(a, "p1", 2)
  eq(Ask.waiting_for(a, "p1", 3), "visit")
end)

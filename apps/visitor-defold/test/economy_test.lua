local E = require "lua.economy"

-- 2026-11-29 23:30 UTC
local NOW = 1795995000000

test("economy: the local day follows the offset, clamped to +-14 h", function()
  eq(E.local_day(0, NOW), "2026-11-29")
  eq(E.local_day(60, NOW), "2026-11-30")
  eq(E.local_day(-24 * 60, NOW), "2026-11-29") -- clamped to -14 h
  eq(E.local_day(1.5, NOW), "2026-11-29")      -- not an integer: UTC
end)

test("economy: claims carry the server's claim keys and refuse what it would", function()
  local c = E.build_claim("coin", nil, NOW, 60)
  eq(c.key, "coin:2026-11-30"); eq(c.day, "2026-11-30"); eq(c.request.tzOffset, 60)
  eq(E.build_claim("secret", { feature = "statue" }, NOW, 0).key, "secret:statue")
  eq(E.build_claim("secret", { feature = "nope" }, NOW, 0), nil)
  eq(E.build_claim("art", { pieceId = "p1" }, NOW, 0).day, false)
  eq(E.build_claim("art", { pieceId = "" }, NOW, 0), nil)
  eq(E.build_claim("note", nil, NOW, 0).key, "note:2026-11-29")
  local g = E.build_claim("game", { game = "sketch", score = 7 }, NOW, 0)
  ok(g.request.runId:match("^r[%w]+$") and #g.request.runId >= 8 and #g.request.runId <= 40, g.request.runId)
  eq(g.key, "game:2026-11-29:" .. g.request.runId)
  eq(E.build_claim("game", { game = "odyssey", score = 340 }, NOW, 0).request.score, 340)
  eq(E.build_claim("game", { game = "odyssey", score = E.GAME_SCORE_SANITY + 1 }, NOW, 0), nil)
  eq(E.build_claim("game", { game = "chess", score = 1 }, NOW, 0), nil)
  eq(E.build_claim("game", { game = "pond", score = 1, runId = "short" }, NOW, 0), nil)
  eq(E.build_claim("exchange", { pearls = 10 }, NOW, 0), nil)
end)

test("economy: carry and outbox helpers match lib/carry.ts and lib/outbox.ts", function()
  local a, b = { key = "a", day = "2026-11-28" }, { key = "b", day = false }
  local kept = E.carry_prune({ a, b }, "2026-11-29")
  eq(#kept, 1); eq(kept[1].key, "b")
  eq(#E.carry_add({ b }, { key = "b", day = false }), 1)
  local capped = E.carry_add({ a, b }, { key = "c", day = false }, 2)
  eq(capped[1].key, "b"); eq(capped[2].key, "c")
  eq(#E.chunk({ 1, 2, 3, 4, 5 }, 2), 3)
  eq(E.retry_delay(1), 1000); eq(E.retry_delay(3), 4000); eq(E.retry_delay(20), 60000)
  local box = E.outbox_add({}, { memberId = "m", key = "k", attempts = 0, nextAt = 0 })
  box = E.outbox_add(box, { memberId = "m", key = "k", attempts = 0, nextAt = 5 })
  eq(#box, 1); eq(box[1].nextAt, 5)
  eq(#E.outbox_due(box, "m", 4), 0); eq(#E.outbox_due(box, "x", 9), 0)
  E.outbox_fail(box, "m", "k", 100)
  eq(box[1].attempts, 1); eq(box[1].nextAt, 1100)
  local full = {}
  for i = 1, 202 do full = E.outbox_add(full, { memberId = "m", key = "k" .. i, attempts = 0, nextAt = 0 }) end
  eq(#full, 200); eq(full[1].key, "k3"); eq(full[200].key, "k202")
end)

test("economy: ownership and labels", function()
  local snap = { is_member = true, balance = 5, items = { "character:otter" } }
  ok(E.allowed_character(nil, "bunny")); ok(E.allowed_character(snap, "otter")); ok(not E.allowed_character(snap, "bruce"))
  ok(E.wallet_ready({ is_member = false })); ok(not E.wallet_ready({ is_member = true })); ok(E.wallet_ready(snap))
  eq(E.stamp_label(1), "1 stamp"); eq(E.stamp_label(12), "12 stamps")
end)

test("economy: the toast shows earnings, the cap once per source, nothing for a repeat", function()
  local seen = {}
  eq(E.toast_for({ type = "earned", source = "coin", granted = 10, capped = false }, seen).text, "+10 stamps")
  eq(E.toast_for({ type = "earned", source = "art", granted = 5, capped = false, already = true }, seen), nil)
  eq(E.toast_for({ type = "earned", source = "game", granted = 0, capped = true }, seen).kind, "capped")
  eq(E.toast_for({ type = "earned", source = "game", granted = 0, capped = true }, seen), nil)
  eq(E.toast_for({ type = "invite" }, seen).kind, "invite")
end)

-- A store with a scripted server. answers[path] = function(body) return status, reply end.
local function store(answers, saved)
  local calls, events, wallets, state = {}, {}, {}, saved
  local now = NOW
  local e = E.new({
    now = function() return now end, tz = function() return 0 end,
    load = function() return state end, save = function(s) state = s end,
    on_event = function(ev) events[#events + 1] = ev end, on_wallet = function(w) wallets[#wallets + 1] = w end,
    request = function(method, path, body, done)
      calls[#calls + 1] = { method = method, path = path, body = body }
      local key = path:gsub("%?.*$", "")
      local status, reply = answers[key](body)
      done(status, reply)
    end,
  })
  return e, calls, events, wallets, function() return state end, function(t) now = t end
end

local WALLET = { balance = 70, items = {}, bait = {}, today = { coin = 10, games = 0, note = 0 } }

test("economy: signed out, earnings are carried and claimed in a batch on joining", function()
  local e, calls, events, wallets, saved = store({
    ["api/wallet/claim"] = function(body) return 200, { granted = 15, balance = 15 } end,
    ["api/wallet"] = function() return 200, WALLET end,
  })
  e:earn("coin"); e:earn("art", { pieceId = "p" }); e:earn("coin")
  eq(#calls, 0); eq(#saved().carry, 2)
  eq(#events, 1); eq(events[1].type, "invite") -- once a run
  e:set_member("m1")
  eq(calls[1].path, "api/wallet/claim"); eq(#calls[1].body.batch, 2); eq(calls[1].body.tzOffset, 0)
  eq(calls[2].path, "api/wallet?tz=0")
  eq(#saved().carry, 0)
  eq(e:snapshot().balance, 70); eq(e:snapshot().is_member, true)
  ok(#wallets >= 2)
end)

test("economy: signed in, a claim credits and toasts; a failure backs off and retries", function()
  local fail = true
  local e, calls, events, _, saved, set_now = store({
    ["api/wallet/claim"] = function(body)
      if fail then return 503, nil end
      return 200, { granted = 10, balance = 80, capped = false }
    end,
    ["api/wallet"] = function() return 200, WALLET end,
  })
  e:set_member("m1")
  local before = #calls
  e:earn("coin")
  eq(#calls, before + 1); eq(saved().outbox[1].attempts, 1)
  e:update(); eq(#calls, before + 1) -- not due yet
  fail = false
  set_now(NOW + 1000)
  e:update()
  eq(#calls, before + 2); eq(#saved().outbox, 0)
  eq(e:snapshot().balance, 80)
  eq(events[#events].type, "earned"); eq(events[#events].granted, 10)
end)

test("economy: 400 drops a claim; 401 keeps it for later", function()
  local status = 400
  local e, _, _, _, saved = store({
    ["api/wallet/claim"] = function() return status, {} end,
    ["api/wallet"] = function() return 200, WALLET end,
  })
  e:set_member("m1")
  e:earn("note"); eq(#saved().outbox, 0)
  status = 401
  e:earn("coin"); eq(#saved().outbox, 1)
end)

test("economy: an outbox survives a restart", function()
  local e1 = store({ ["api/wallet/claim"] = function() return 401, {} end, ["api/wallet"] = function() return 401 end })
  e1:set_member("m1"); e1:earn("coin")
  local state = { carry = {}, outbox = e1.outbox }
  local e2, calls = store({ ["api/wallet/claim"] = function() return 200, { granted = 10, balance = 10, capped = false } end,
    ["api/wallet"] = function() return 200, WALLET end }, state)
  e2:set_member("m1")
  eq(calls[1].path, "api/wallet/claim"); eq(calls[1].body.source, "coin")
  eq(#e2.outbox, 0)
end)

test("economy: buying updates the wallet; 402 is insufficient; signed out is an error", function()
  local status = 200
  local e = store({
    ["api/wallet/claim"] = function() return 200, {} end,
    ["api/wallet"] = function() return 200, WALLET end,
    ["api/wallet/buy"] = function(body)
      if status ~= 200 then return status, { error = "insufficient" } end
      return 200, { balance = 10, items = { body.itemId }, bait = {} }
    end,
  })
  local got
  e:buy("bow:kiki", function(o) got = o end); eq(got, "error")
  e:set_member("m1")
  e:buy("bow:kiki", function(o) got = o end); eq(got, "ok")
  eq(e:snapshot().balance, 10); ok(E.owns(e:snapshot(), "bow:kiki")); eq(e:snapshot().today.coin, 10)
  status = 402
  e:buy("character:otter", function(o) got = o end); eq(got, "insufficient")
end)

test("economy: an answer for a member who has since signed out is dropped", function()
  local pending
  local e = E.new({ now = function() return NOW end, tz = function() return 0 end,
    request = function(_, _, _, done) pending = done end })
  e:set_member("m1")
  e:set_member(nil)
  pending(200, { granted = 1, balance = 999 })
  eq(e:snapshot().balance, nil); eq(e:snapshot().is_member, false)
end)

test("economy: the catalog prices what the shop sells", function()
  local C = require "lua.catalog"
  eq(C.price_of("character:otter"), 250); eq(C.price_of("nope"), nil)
  ok(C.is_buyable("bow:kiki")); ok(not C.is_buyable("prop:fish-koi"))
end)

test("economy: a game's earn carries a run id the server accepts, and a guest's is carried with the invite", function()
  local c = E.build_claim("game", { game = "colorrecall", score = 4 }, NOW, -420)
  ok(#c.request.runId >= 8 and #c.request.runId <= 40 and c.request.runId:match("^[A-Za-z0-9_-]+$"), c.request.runId)
  eq(c.request.source, "game"); eq(c.request.score, 4); eq(c.request.tzOffset, -420)
  local events = {}
  local e = E.new({ now = function() return NOW end, tz = function() return 0 end, request = function() error("no request for a guest") end,
    on_event = function(ev) events[#events + 1] = ev end })
  e:earn("game", { game = "sketch", score = 6 })
  e:earn("game", { game = "colorrecall", score = 2 })
  eq(#e.carry, 2); eq(#events, 1); eq(events[1].type, "invite")
end)

test("economy: one catalogue, in catalogue order, prices the atelier and the drawer", function()
  local C, O = require "lua.catalog", require "lua.owned"
  local n = 0
  for _ in pairs(C.ITEMS) do n = n + 1 end
  eq(#C.ORDER, n)
  for _, id in ipairs(C.ORDER) do ok(C.ITEMS[id], id) end
  eq(O.price_of("character:otter"), C.price_of("character:otter"))
  eq(O.price_of("bow:kiki"), C.price_of("bow:kiki"))
  local first
  for _, id in ipairs(C.ORDER) do if not first and id:sub(1, 5) == "prop:" then first = id end end
  eq(first, "prop:mirror") -- the drawer's first, as catalog.ts lists them
end)

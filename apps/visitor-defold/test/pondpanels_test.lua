-- lua/pondpanels.lua: the pond room's panel copy, formatting and rules, the ticker, and the layout's boxes
-- against the web's DOM at 390x844 (out/p2b/web/boxes.json from tools/pond-room-web-shots.mjs).
local P = require "lua.pondpanels"

-- About Sniglet's advance at 1 px: wide enough to wrap like the real fonts.
local function measure(font, s, px, wrap)
  local w = #s * px * (font == "ui" and 0.62 or 0.5)
  if not wrap then return w, px * 1.3 end
  return math.min(w, wrap), math.ceil(w / wrap) * px * 1.3
end
local NOW = 1795910400 + 22 * 3600 + 5 * 60 -- 2026-11-29 22:05 UTC, a Sunday

test("pondpanels: numbers, sizes, odds and percents as pond-format.ts", function()
  eq(P.int(1234567), "1,234,567")
  eq(P.int(999), "999")
  eq(P.int(12.6), "13")
  eq(P.size_cm(41.25), "41.2 cm")
  eq(P.size_cm(nil), "-")
  eq(P.odds(0.00008), "1 in 12,500")
  eq(P.odds(0), "1 in -")
  eq(P.percent(0.6), "60.0%")
  eq(P.percent(0.0042), "0.42%")
end)

test("pondpanels: countdowns, the day label and the resets", function()
  eq(P.countdown(3600 * 1 + 55 * 60, true), "1h 55m")
  eq(P.countdown(9 * 60 + 5, true), "9m 5s")
  eq(P.countdown(2 * 86400 + 3 * 3600 + 60), "2d 3h 1m")
  eq(P.day_label("2026-11-29"), "Sun 29 Nov")
  eq(P.day_label("2026-02-02"), "Mon 2 Feb")
  eq(P.day_label("nope"), "Today")
  eq(P.next_utc_midnight(NOW) - NOW, 3600 + 55 * 60)
  eq(P.next_monday(NOW) - NOW, 3600 + 55 * 60, "Sunday night: Monday is at midnight")
  eq((P.next_monday(NOW + 3600 * 2) - (NOW + 3600 * 2)) / 86400 > 6, true, "on Monday the next reset is a week off")
  eq(P.parse_iso("1970-01-02T00:00:01.000Z"), 86401)
end)

test("pondpanels: the journal's cells and labels as journal.ts", function()
  eq(P.catch("crab", "shiny").name, "Hermit Palette")
  eq(P.catch("puffer", "normal").id, "mp3-player")
  eq(P.catch("unknown", "nope").name, "Snapper Fish")
  eq(P.grade_label("moonlit"), "Masterpiece")
  eq(P.variant_label("uncommon"), "Uncommon")
  eq(P.journal_found({ ["star-snapper"] = { normal = { count = 2 }, shiny = { count = 0 } }, crab = { golden = { count = 1 } } }), 2)
end)

test("pondpanels: the leaderboard's values and pass line", function()
  eq(P.primary_value("biggest", { value = 182 }), "182 pts")
  eq(P.primary_value("haul", { value = 1940 }), "1,940 pearls")
  eq(P.primary_value("rarest", { value = 0.0004 }), "1 in 2,500")
  local above = { { rank = 2, name = "Bram", value = 141 }, { rank = 3, name = "Juno", value = 96 } }
  eq(P.pass_line("biggest", { rank = 4, value = 77, above = above }), "19 points to pass Juno")
  eq(P.pass_line("haul", { rank = 4, value = 95, above = above }), "1 pearl to pass Juno")
  eq(P.pass_line("haul", { rank = 4, value = 96, above = above }), "You are tied with Juno.")
  eq(P.pass_line("rarest", { rank = 4, value = 0.01, above = { { rank = 3, name = "Juno", value = 0.005 } } }), "Catch rarer than 1 in 200 to pass Juno")
  eq(P.pass_line("biggest", { rank = 1, value = 1, above = {} }), "You are #1 on this board.")
  eq(P.pass_line("biggest", nil), "")
end)

test("pondpanels: bounty, shop and exchange notices", function()
  eq(P.bounty_ready({ bounties = { { done = true, claimed = true }, { done = true, claimed = false } } }), true)
  eq(P.bounty_ready({ bounties = { { done = false } } }), false)
  eq(P.claim_notice(true, nil, 15).text, "Bounty claimed — 15 pearls.")
  eq(P.claim_notice(false, "already_claimed").text, "That bounty was already claimed today.")
  eq(P.bait_notice(true, nil, 200, P.BAIT[1], 0).text, "Bought 5 shrimps for 20 pearls.")
  eq(P.bait_notice(false, "insufficient", 402, P.BAIT[3], 12).text, "Not enough pearls — that pack costs 40 and you have 12.")
  eq(P.net_notice(false, "owned", 409, 0).owned, true)
  eq(P.exchange_max(245, 20), 200)
  eq(P.exchange_max(125, 20), 120)
  eq(P.exchange_max(245, 3), 30)
  eq(P.exchange_clamp(60, 30), 30)
  eq(P.exchange_clamp(10, 0), 10)
  eq(P.exchange_notice(true, nil, 200, 2, false).text, "Exchanged 20 pearls for 2 stamps.")
  eq(P.exchange_notice(true, nil, 200, 0, true).text, "The stamp allowance for today is used up. Pearls stay in the pond.")
  eq(P.moon_line("other", 1), "The moon is not full today. A lucky charm triples every grade chance for 1 more cast.")
end)

test("pondpanels: the ticker toasts golden catches, three at most", function()
  local t = P.ticker()
  local iso = function(secs) return os.date("!%Y-%m-%dT%H:%M:%S.000Z", secs) end
  P.ticker_feed(t, { { id = "a", species = "blobfish", variant = "normal", at = iso(NOW - 60) }, { id = "b", species = "crab", variant = "normal", at = iso(NOW - 30) } }, NOW)
  eq(#t.queue, 1, "one recent legendary on arrival")
  t.queue = {}
  P.ticker_feed(t, { { id = "a", species = "blobfish", at = iso(NOW - 3600) } }, NOW)
  eq(#t.queue, 0)
  local feed = {}
  for i = 1, 5 do feed[i] = { id = "n" .. i, species = i % 2 == 0 and "crab" or "blobfish", variant = i == 2 and "prismatic" or "normal", at = iso(NOW) } end
  P.ticker_feed(t, feed, NOW)
  eq(#t.queue, 3, "kept to the last three")
  eq(t.queue[3].id, "n1", "oldest first, newest last")
  eq(P.ticker_text({ name = "Lotte", species = "blobfish", variant = "golden", sizeCm = 41.2, trophy = true }), "Lotte landed a Sir Blobfish · 41.2 cm (trophy)")
end)

test("pondpanels: Start fishing walks to the nearest free ripple", function()
  local spots = { { x = 2 }, { x = 5 }, { x = 9 } }
  eq(P.nearest_free(spots, 4.6), 2)
  eq(P.nearest_free(spots, 4.6, function(i) return i ~= 2 end), 1)
  eq(P.nearest_free(spots, 8, function() return false end), nil)
end)

local function find(L, pred)
  for _, op in ipairs(L.ops) do if pred(op) then return op end end
end
local function text_op(L, s) return find(L, function(op) return op.k == "text" and op.s == s end) end

local function model(kind, extra)
  local m = { kind = kind, member = true, ready = true, now = NOW, pond = { pearls = 230, bait = { shrimp = 3 }, ownsNet = false, moon = "other", pity = 42, wageredToday = 20, lucky = 2,
    odds = { tiers = { common = 0.6, uncommon = 0.3, rare = 0.07, legendary = 0.03 } } }, wallet_balance = 5,
    bounties = { status = "ready", data = { day = "2026-11-29", bounties = {
      { id = "b1", text = "Catch 5 fish", progress = 5, target = 5, reward = 15, done = true, claimed = false },
      { id = "b2", text = "Land 2 shellfish", progress = 1, target = 2, reward = 20, done = false, claimed = false } } } },
    board = { board = "biggest", period = "week", status = "ready", data = { rows = { { rank = 1, name = "Lotte", value = 182, species = "blobfish", variant = "golden", sizeCm = 41.2 } },
      me = { rank = 4, name = "Pim", value = 77, above = { { rank = 3, name = "Juno", value = 96 } } } } },
    shop = { tab = "bait", ex = { amount = 10, remaining = 20 }, odds = { bait = "worm", status = "ready", view = {} } },
    dex = { status = "ready", data = { entries = {} } }, special = { species = "crab", variant = "golden" } }
  for k, v in pairs(extra or {}) do m[k] = v end
  return m
end

test("pondpanels: dashed borders are real spaced segments", function()
  local d = P.dash_segments({ x = 10, y = 20, w = 47, h = 25 }, 2)
  ok(#d >= 12, "all four sides have multiple dashes")
  eq(d[1].w, 6); eq(d[1].h, 2)
  eq(d[2].x - (d[1].x + d[1].w), 4, "four CSS px of gap")
  for _, r in ipairs(d) do
    ok(r.x >= 10 and r.y >= 20 and r.x + r.w <= 57.001 and r.y + r.h <= 45.001, "dash stays inside the border box")
    ok(math.max(r.w, r.h) <= 6.001, "no full-width solid edge")
  end
end)

test("pondpanels: the noticeboard's card, header and tabs sit where the web's do", function()
  local L = P.layout(model("bounties"), 390, 844, measure)
  eq(L.card.x, 8); eq(L.card.y, 72); eq(L.card.w, 374); eq(L.card.h, 700)
  local title = text_op(L, "Noticeboard")
  eq(title.x, 33, "title x (web .pond-room-panel-title 33)")
  local tab = find(L, function(op) return op.k == "text" and op.s == "TODAY’S BOUNTIES" end)
  ok(tab, "the bounties tab")
  near(L.clip.y, 225.8, 0.01, "body top (web 225.8)")
  near(L.clip.y + L.clip.h, 694, 0.01, "footer top (web 694)")
  ok(text_op(L, "NEW BOUNTIES IN 1H 55M"), "reset countdown")
  ok(text_op(L, "SUN 29 NOV · THREE SMALL GOALS"), "day label")
  local claim = nil
  for _, h in ipairs(L.hits) do if h.id == "claim" then claim = h end end
  eq(claim.data, "b1")
  near(claim.r.y, 334.7, 0.5, "claim button y (web 334.7)")
  near(claim.r.h, 44.6, 0.01)
end)

test("pondpanels: the board, the shop and the journal lay out", function()
  local L = P.layout(model("leaderboard"), 390, 844, measure)
  local pass = text_op(L, "19 points to pass Juno")
  ok(pass, "pass line")
  eq(pass.layer, "fixed", "You and the pass line do not scroll away")
  eq(text_op(L, "182 pts").layer, "scroll", "only the records scroll")
  ok(L.clip.y + L.clip.h < pass.y, "rows are clipped above the pinned You block")
  ok(pass.y < L.card.y + L.card.h, "pass line is visible inside the card")
  local long_model = model("leaderboard")
  long_model.board.data.rows = {}
  for i = 1, 12 do long_model.board.data.rows[i] = { rank = i, name = "Visitor " .. i, value = 200 - i } end
  local long = P.layout(long_model, 390, 844, measure)
  eq(text_op(long, "19 points to pass Juno").y, pass.y, "a long board does not move the pinned block")
  ok(long.content > long.clip.h, "the long rows still scroll")
  local S = P.layout(model("fishmonger"), 390, 844, measure)
  eq(S.card.y, 62); eq(S.card.h, 720)
  ok(text_op(S, "BAIT SHOP"))
  ok(text_op(S, "Pack of 5 · 20 pearls · ") and text_op(S, "3") and text_op(S, " owned"), "the owned count in bold")
  local ex = P.layout(model("fishmonger", { shop = { tab = "exchange", ex = { amount = 10, remaining = 20 } } }), 390, 844, measure)
  ok(text_op(ex, "10") and text_op(ex, " PEARLS") and text_op(ex, " STAMP"), "the stepper readout: big numbers, small units")
  ok(text_op(ex, "Pond pearls ") and text_op(ex, "230") and text_op(ex, " stamps"), "the wallet line, its numbers bold")
  local od = P.layout(model("fishmonger", { shop = { tab = "odds", odds = { bait = "worm", status = "ready", view = { odds = { tiers = { common = 0.6, uncommon = 0.3, rare = 0.07, legendary = 0.03 } } } } } }), 390, 844, measure)
  ok(text_op(od, "60.0") and text_op(od, "%").font == "body", "the percent sign falls back to the body font")
  ok(text_op(od, "20 of 200 pearls staked today (UTC)."))
  local J = P.layout(model("fishdex"), 390, 844, measure)
  ok(text_op(J, "4 / 20 found") == nil and text_op(J, "0 / 20 found"), "found count")
  ok(text_op(J, "TODAY"), "today's special is starred")
  local R = P.layout(model("rules"), 390, 844, measure)
  local board = find(R, function(op) return op.k == "image" and op.anim == "rules-board" end)
  near(board.r.y, 402.9, 0.5, "rules board y (web 402.9)")
  near(board.r.h, 355.3, 0.2)
  ok(text_op(R, "STARRY CRAB"), "today's special on the sign")
end)

test("pondpanels: a character a font lacks falls back, as the browser does", function()
  eq(P.ascii("a · b → c", "body"), "a · b -> c")
  eq(P.ascii("Wait… — it’s ×2 −1", "body"), "Wait… — it’s ×2 −1")
  eq(P.ascii("a · b", "ui"), "a - b")
  local r = P.runs("BOUNTIES & POND", "ui")
  eq(#r, 3); eq(r[2][1], "body"); eq(r[2][2], "&")
  eq(P.runs("1 → 2", "body")[2][1], "arrow")
end)

test("pondpanels: guests see the sign-in footer and notes", function()
  local L = P.layout(model("fishmonger", { member = false, pond = nil }), 390, 844, measure)
  ok(text_op(L, "Sign in to save catches"), "the sign-in link, in sentence case")
  local hit = P.hit_at(L, 200, 30, 0)
  eq(hit.id, "scrim", "a tap outside the card")
  local G = P.layout(model("bounties", { member = false, bounties = { status = "guest" } }), 390, 844, measure)
  ok(text_op(G, "Sign in to take on today's bounties. Guests can still fish with the free worm."))
end)

test("pondpanels: the guest journal's Sign in is an inline 14 px link, the wrap returns left", function()
  local L = P.layout(model("fishdex", { member = false, dex = { status = "guest" } }), 390, 844, measure)
  local link = text_op(L, "Sign in")
  ok(link, "the link is drawn")
  eq(link.px, 14, "web .pond-journal-notice font-size 14")
  eq(link.pivot, "nw")
  ok(link.underline, "the link is underlined (ops draws it under the baseline)")
  ok(text_op(L, "Sign in to keep a fish journal. Guests can fish the pond, but the book stays empty.") == nil,
    "the old run-together single node is gone")
  local first = text_op(L, "to keep a fish journal. Guests")
  ok(first, "the text after the link starts on the link's line")
  ok(first.x > link.x + link.px, "the first line is pushed past the link")
  local tail = find(L, function(op) return op.k == "text" and op.s and op.s:find("^can fish") end)
  ok(tail, "the wrapped remainder is its own node")
  eq(tail.x, L.meta.journal_signin.x + 12, "the second line is left-aligned, not indented under the link")
  ok(tail.y > first.y, "and sits on the next line")
  eq(L.meta.journal_link.px, 14)
end)

test("pondpanels: the guest board's rule is light pink, its divider dashed, its box clear of the footer", function()
  local L = P.layout(model("leaderboard", { member = false, board = { board = "biggest", period = "week", status = "ready", data = { rows = {} } } }),
    390, 844, measure)
  local bar = find(L, function(op) return op.k == "box" and op.r.w == 3 and op.r.h == L.meta.board_signin.h end)
  ok(bar, "the pink rule is drawn")
  eq(P.round(bar.color[1] * 255), 0xf9); eq(P.round(bar.color[2] * 255), 0x8a); eq(P.round(bar.color[3] * 255), 0xab,
    "border-left uses var(--pink-deep) #f98aab, not the deep crimson")
  local dashes = 0
  for _, op in ipairs(L.ops) do
    if op.k == "box" and op.r.h == 2 and op.r.y == L.meta.board_divider.y then dashes = dashes + 1 end
  end
  ok(dashes >= 10, "the rule above the box is a dashed border (" .. dashes .. " segments)")
  local box = L.meta.board_signin
  eq(L.meta.footer_y - (box.y + box.h), 6, "the box ends 6 px above the footer's dashed line")
  ok(box.y > L.meta.board_divider.y + 2, "and below the divider's 10 px padding")
end)

test("pondpanels: the panel cards carry a soft shadow, not the baked strip", function()
  local L = P.layout(model("fishmonger"), 390, 844, measure)
  local shadows = {}
  for _, op in ipairs(L.ops) do if op.k == "image" and op.anim == "card-shadow" then shadows[#shadows + 1] = op end end
  eq(#shadows, 2, "the web's 0 22px 54px shadow is laid in two soft layers")
  eq(shadows[1].art_scale, 3, "the sheets' 3x gaussian")
  eq(shadows[1].slice[1], 210, "70 CSS px of soft border")
  local chrome = find(L, function(op) return op.k == "image" and op.anim == "card-shop" end)
  ok(chrome, "the card chrome is drawn")
  eq(chrome.r.x, L.card.x, "the baked 6 px shadow is cropped off (no outset)")
  eq(chrome.r.y, L.card.y)
  eq(chrome.r.w, L.card.w); eq(chrome.r.h, L.card.h)
  eq(chrome.slice[1], 60, "the slice starts at the card edge, 12 image px in")
  local J = P.layout(model("fishdex", { member = false, dex = { status = "guest" } }), 390, 844, measure)
  local js = 0
  for _, op in ipairs(J.ops) do if op.k == "image" and op.anim == "card-shadow" then js = js + 1 end end
  ok(js >= 1, "the journal card gets the same soft shadow")
end)

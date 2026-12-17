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
  eq(P.primary_value("haul", { value = 1940 }), "1,940 stamps")
  eq(P.primary_value("rarest", { value = 0.0004 }), "1 in 2,500")
  local above = { { rank = 2, name = "Bram", value = 141 }, { rank = 3, name = "Juno", value = 96 } }
  eq(P.pass_line("biggest", { rank = 4, value = 77, above = above }), "19 points to pass Juno")
  eq(P.pass_line("haul", { rank = 4, value = 95, above = above }), "1 stamp to pass Juno")
  eq(P.pass_line("haul", { rank = 4, value = 96, above = above }), "You are tied with Juno.")
  eq(P.pass_line("rarest", { rank = 4, value = 0.01, above = { { rank = 3, name = "Juno", value = 0.005 } } }), "Catch rarer than 1 in 200 to pass Juno")
  eq(P.pass_line("biggest", { rank = 1, value = 1, above = {} }), "You are #1 on this board.")
  eq(P.pass_line("biggest", nil), "")
end)

test("pondpanels: bounty, shop and exchange notices", function()
  eq(P.bounty_ready({ bounties = { { done = true, claimed = true }, { done = true, claimed = false } } }), true)
  eq(P.bounty_ready({ bounties = { { done = false } } }), false)
  eq(P.claim_notice(true, nil, 15).text, "Bounty claimed — 15 stamps.")
  eq(P.claim_notice(false, "already_claimed").text, "That bounty was already claimed today.")
  local function bait(id) for _, b in ipairs(P.BAIT) do if b.id == id then return b end end end
  eq(P.bait_notice(true, nil, 200, bait("shrimp"), 0).text, "Bought 5 shrimps for 20 stamps.")
  eq(P.bait_notice(false, "insufficient", 402, bait("cupcake"), 12).text, "Not enough stamps — that pack costs 40 and you have 12.")
  eq(P.net_notice(false, "owned", 409, 0).owned, true)
  eq(P.moon_line("other", 1), "The moon is not full today. A lucky charm doubles every grade chance for 1 more cast.")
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
local function count_hits(L, id)
  local n = 0
  for _, h in ipairs(L.hits) do if h.id == id then n = n + 1 end end
  return n
end

local function model(kind, extra)
  local m = { kind = kind, member = true, ready = true, now = NOW, pond = { stamps = 230, bait = { shrimp = 3 }, ownsNet = false, moon = "other", pity = 42, wageredToday = 20, lucky = 2,
    odds = { tiers = { common = 0.6, uncommon = 0.3, rare = 0.07, legendary = 0.03 } } },
    bounties = { status = "ready", data = { day = "2026-11-29", bounties = {
      { id = "b1", text = "Catch 5 fish", progress = 5, target = 5, reward = 15, done = true, claimed = false },
      { id = "b2", text = "Land 2 shellfish", progress = 1, target = 2, reward = 20, done = false, claimed = false } } } },
    board = { board = "biggest", period = "week", status = "ready", data = { rows = { { rank = 1, name = "Lotte", value = 182, species = "blobfish", variant = "golden", sizeCm = 41.2 } },
      me = { rank = 4, name = "Pim", value = 77, above = { { rank = 3, name = "Juno", value = 96 } } } } },
    shop = { tab = "bait", odds = { bait = "worm", status = "ready", view = {} } },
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
  local tab = find(L, function(op) return op.k == "text" and op.s == "TOP PLAYERS" end)
  ok(tab, "the board's one Top players tab (no bounties tab)")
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
  eq(S.card.y, 90); eq(S.card.h, 720)
  ok(text_op(S, "MARLOW’S BAIT SHOP"), "the mock's title")
  ok(text_op(S, "230 stamps"), "the visitor's live balance chip")
  ok(text_op(S, "Pick a bait! Each one helps you catch something different."), "Marlow's speech")
  ok(text_op(S, "BAIT") and text_op(S, "TOOLS"), "Bait and Tools tabs")
  ok(text_op(S, "WORM") and text_op(S, "SHRIMP") and text_op(S, "BERRY") and text_op(S, "CUPCAKE"), "four bait cards")
  ok(text_op(S, "5 for 20 stamps") and text_op(S, "3 for 40 stamps") and text_op(S, "Free"), "the owner's prices")
  eq(count_hits(S, "bait"), 3, "three BUY buttons; the worm is free")
  local avatar = find(S, function(op) return op.k == "image" and op.texture == "panels" and op.anim == "marlow-face" end)
  ok(avatar, "Marlow's face sits in the shop header")
  ok(avatar.r.x >= S.card.x and avatar.r.x + avatar.r.w <= S.card.x + S.card.w, "and stays on the card")
  local stamps = 0
  for _, op in ipairs(S.ops) do if op.k == "image" and op.texture == "economy" and op.anim == "stamp" then stamps = stamps + 1 end end
  eq(stamps, 4, "the balance chip and the three paid bait prices use the economy stamp")
  local last_card = 0
  local cards = 0
  for _, op in ipairs(S.ops) do
    if op.k == "image" and op.layer == "scroll" and op.texture == "dobo" and op.anim == "box_cream" then
      last_card = math.max(last_card, op.r.y + op.r.h)
      cards = cards + 1
    end
  end
  eq(cards, 4, "the four bait cards use the outlined cream panel")
  near(S.clip.y + S.content - last_card, 18, 0.01, "the bottom of the last card clears the scroll bottom")
  local T = P.layout(model("fishmonger", { shop = { tab = "tools" }, pond = { stamps = 230, ownsNet = false } }), 390, 844, measure)
  ok(text_op(T, "FISHING NET") and text_op(T, "10 stamps"), "the net card")
  eq(count_hits(T, "net"), 1, "the net is buyable")
  local O = P.layout(model("fishmonger", { shop = { tab = "tools" }, pond = { stamps = 230, ownsNet = true } }), 390, 844, measure)
  ok(text_op(O, "OWNED"), "an owned net shows OWNED")
  eq(text_op(O, "BUY"), nil, "and no BUY")
  local J = P.layout(model("fishdex"), 390, 844, measure)
  ok(text_op(J, "4 / 20 found") == nil and text_op(J, "0 / 20 found"), "found count")
  ok(text_op(J, "TODAY"), "today's special is starred")
  local R = P.layout(model("rules"), 390, 844, measure)
  local board = find(R, function(op) return op.k == "image" and op.anim == "rules-board" end)
  ok(board, "the noticeboard sign")
  ok(text_op(R, "CATCH OF THE DAY"), "the one notice is today's catch")
  ok(text_op(R, "STARRY CRAB"), "with the special's name")
  eq(text_op(R, "THE BIG FISH"), nil, "there is no big-fish section")
  eq(text_op(R, "SIR BLOBFISH"), nil)
  eq(text_op(R, "No big fish yet this week."), nil)
  ok(find(R, function(op) return op.k == "text" and tostring(op.s):find("TOP PLAYERS", 1, true) end),
    "the link to the top players stays")
  eq(P.special_prize({ stamps = 15 }), "Catch it today for 15 stamps.")
end)

test("pondpanels: the notice's single section sits below the title and stays readable on a phone", function()
  for _, wh in ipairs({ { 390, 844, false }, { 828, 309, true }, { 757, 283, true } }) do
    local m = model("rules")
    m.phone = wh[3]
    local L = P.layout(m, wh[1], wh[2], measure)
    local title = text_op(L, "POND NOTICE")
    local head = text_op(L, "CATCH OF THE DAY")
    ok(title and head, "the title and heading draw")
    ok(head.y - head.px / 2 > title.y + title.px / 2, "the section starts below the title")
    for _, op in ipairs(L.ops) do
      if op.k == "text" then ok(op.px >= 10, ("text %q is %.1f px"):format(op.s, op.px)) end
    end
  end
  -- The sideways phone draws the 1024x576 stage at about 309/576 and 283/576 of its size, so the
  -- panel's layout type must be at least 20.4 px to land at 10 real CSS px.
  for _, wh in ipairs({ { 1024, 576 }, { 932, 576 } }) do
    local L = P.layout(model("rules"), wh[1], wh[2], measure)
    for _, op in ipairs(L.ops) do
      if op.k == "text" then ok(op.px >= 20.4, ("short stage text %q is %.1f px"):format(op.s, op.px)) end
    end
  end
end)

test("pondpanels: Marlow's card pages the pond rules and ends with the bait shop", function()
  local pages = P.marlow_pages()
  eq(#pages, 3); eq(pages[3].last, true)
  local all = {}
  for _, page in ipairs(pages) do for _, text in ipairs(page.paragraphs) do all[#all + 1] = text end end
  local text = table.concat(all, " ")
  ok(text:find("throw your line", 1, true), "the cast rule")
  ok(text:find("bobber", 1, true), "the bite rule")
  ok(text:find("green box", 1, true), "the reel rule")
  ok(text:find("5 varieties", 1, true), "the journal rule")
  local L = P.layout(model("marlow"), 390, 844, measure)
  ok(find(L, function(op) return op.k == "text" and tostring(op.s):find("MARLOW", 1, true) end), "his name on the ribbon beside the portrait")
  ok(text_op(L, "EXIT CHAT"), "the exit control")
  ok(find(L, function(op) return op.k == "text" and tostring(op.s):find("NEXT", 1, true) end), "the next control")
  ok(text_op(L, "1 / 3"))
  ok(find(L, function(op) return op.k == "image" and op.texture == "panels" and op.anim == "marlow-face" end), "his face")
  local hit = P.hit_at(L, L.hits[#L.hits].r.x + 4, L.hits[#L.hits].r.y + 4, 0)
  ok(hit, "a card tap hits something")
  local next_hit
  for _, h in ipairs(L.hits) do if h.id == "marlow_next" then next_hit = h end end
  ok(next_hit, "the next button is registered after the card")
  local at_next = P.hit_at(L, next_hit.r.x + next_hit.r.w / 2, next_hit.r.y + next_hit.r.h / 2, 0)
  eq(at_next.id, "marlow_next", "a button wins over the card behind it")
  local last = model("marlow"); last.card = { page = 3, elapsed = 0 }
  local LAST = P.layout(last, 390, 844, measure)
  ok(text_op(LAST, "VISIT BAIT SHOP"), "the last page offers the bait shop")
  ok(text_op(LAST, "CLOSE"), "and a way to close")
  eq(count_hits(LAST, "marlow_shop"), 1)
  eq(count_hits(LAST, "marlow_close"), 2, "EXIT CHAT and CLOSE")
  local shop
  for _, h in ipairs(LAST.hits) do if h.id == "marlow_shop" then shop = h end end
  eq(P.hit_at(LAST, shop.r.x + shop.r.w / 2, shop.r.y + shop.r.h / 2, 0).id, "marlow_shop")
end)

test("pondpanels: a sideways phone's bait shop fits the screen and keeps four cards", function()
  for _, wh in ipairs({ { 844, 390 }, { 932, 430 } }) do
    local m = model("fishmonger")
    m.phone = true
    local L = P.layout(m, wh[1], wh[2], measure)
    eq(L.card.y, 8)
    eq(L.card.h, wh[2] - 16)
    ok(L.card.w <= wh[1] * 0.858, "the shop is no wider than 1.3x its desktop share (" .. L.card.w .. ")")
    ok(L.card.x >= 11, "and keeps its margin")
    ok(L.card.x + L.card.w <= wh[1] - 11, "on both sides")
    local awning = find(L, function(op) return op.k == "image" and op.anim == "bait-awning" end)
    ok(awning.r.x >= 0 and awning.r.x + awning.r.w <= wh[1], "the awning overhang is not cut off")
    local avatar = find(L, function(op) return op.k == "image" and op.texture == "panels" and op.anim == "marlow-face" end)
    ok(avatar, "the phone shop header draws Marlow's face")
    ok(avatar.r.x >= L.card.x and avatar.r.x + avatar.r.w <= L.card.x + L.card.w, "and keeps it on the card")
    ok(text_op(L, "WORM") and text_op(L, "SHRIMP") and text_op(L, "BERRY") and text_op(L, "CUPCAKE"), "four bait cards")
    eq(count_hits(L, "bait"), 3, "three BUY buttons")
    for _, hit in ipairs(L.hits) do
      if hit.id == "bait" then
        ok(hit.r.x >= L.card.x and hit.r.x + hit.r.w <= L.card.x + L.card.w, "a Buy button stays on the card")
        ok(hit.r.h >= 44, "Buy is a finger target")
      end
    end
  end
end)

test("pondpanels: every bait and tools card keeps a clear gap between its sections", function()
  -- The sizes the game lays out: the sideways phone's 1024x576 desktop stage, the two desktop
  -- review sizes, and the compact physical-phone card at 828x309 / 757x283.
  local safe = { left = 44, right = 44, top = 0, bottom = 21 }
  local shapes = {
    { name = "sideways stage", W = 1024, H = 576, phone = false, safe = { top = 0, left = 0, right = 0, bottom = 0 }, gap = 13.9 },
    { name = "1280x720", W = 1280, H = 720, phone = false, safe = nil, gap = 6.9, desktop = true, ribbon = true },
    { name = "1237x696 stage", W = 1237, H = 696, phone = false, safe = nil, gap = 6.9, ribbon = true },
    { name = "1920x1080", W = 1920, H = 1080, phone = false, safe = nil, gap = 6.9, desktop = true, ribbon = true },
    { name = "828x309 compact", W = 828, H = 309, phone = true, safe = safe, gap = 7.9 },
    { name = "757x283 compact", W = 757, H = 283, phone = true, safe = safe, gap = 7.9 },
  }
  for _, sh in ipairs(shapes) do
    for _, who in ipairs({ "member", "guest" }) do
      for _, tab in ipairs({ "bait", "tools" }) do
        local m = model("fishmonger", { phone = sh.phone, member = who == "member", pond = who == "member" and
          { stamps = 230, bait = {}, ownsNet = false } or nil,
          shop = { tab = tab, odds = { bait = "worm", status = "ready", view = {} } } })
        local L = P.layout(m, sh.W, sh.H, measure, sh.safe)
        local label = ("%s %s %s"):format(sh.name, who, tab)
        ok(L.meta and #L.meta.cards == (tab == "bait" and 4 or 1), label .. ": the cards are probed")
        for _, c in ipairs(L.meta and L.meta.cards or {}) do
          local keys = { "icon", "name" }
          if not sh.phone then keys[#keys + 1] = "best" end
          for _, k in ipairs({ "bar", "rarity", "price" }) do keys[#keys + 1] = k end
          keys[#keys + 1] = c.parts.button and "button" or "note"
          local prev
          for _, k in ipairs(keys) do
            local r = c.parts[k]
            ok(r, label .. ": " .. c.id .. " has a " .. k)
            if r then
              ok(r.x >= c.card.x - 0.01 and r.x + r.w <= c.card.x + c.card.w + 0.01,
                label .. ": " .. c.id .. "." .. k .. " stays on the card")
              ok(r.y >= c.card.y - 0.01 and r.y + r.h <= c.card.y + c.card.h + 0.01,
                label .. ": " .. c.id .. "." .. k .. " stays inside the card")
              if prev then
                local gap = r.y - (prev.r.y + prev.r.h)
                ok(gap >= sh.gap - 0.01, ("%s: %s %s->%s gap %.1f >= %.1f"):format(label, c.id, prev.k, k, gap, sh.gap))
              end
            end
            prev = r and { k = k, r = r }
          end
          if sh.ribbon then
            local tab = c.parts.free_tab
            if c.free then
              ok(tab, label .. ": " .. c.id .. " has a FREE ribbon box")
              if tab then
                ok(tab.x >= L.clip.x - 0.01 and tab.x + tab.w <= L.clip.x + L.clip.w + 0.01,
                  label .. ": the FREE ribbon stays inside the grid horizontally")
                ok(tab.y >= L.clip.y - 0.01 and tab.y + tab.h <= L.clip.y + L.clip.h + 0.01,
                  label .. ": the FREE ribbon is fully visible in the grid")
              end
            end
          end
          ok(c.card.y >= L.clip.y - 0.01, label .. ": " .. c.id .. " starts inside the scroll body")
          ok(c.card.y + c.card.h <= L.clip.y + L.content + 0.01,
            label .. ": " .. c.id .. " is reachable in the scroll content")
          if sh.desktop and who == "member" then
            ok(c.card.y + c.card.h <= L.clip.y + L.clip.h + 0.01,
              label .. ": " .. c.id .. " is whole in the member's desktop card")
          end
        end
      end
    end
  end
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
  ok(text_op(L, P.GUEST_SHOP_LINE), "the shop's guest invitation")
  local hit = P.hit_at(L, 200, 30, 0)
  eq(hit.id, "scrim", "a tap outside the card")
  local G = P.layout(model("bounties", { member = false, bounties = { status = "guest" } }), 390, 844, measure)
  ok(text_op(G, "Sign in to take on today's bounties. Guests can still fish with the free worm."))
end)

test("pondpanels: the guest journal shows one invitation line", function()
  local L = P.layout(model("fishdex", { member = false, dex = { status = "guest" } }), 390, 844, measure)
  local line = text_op(L, P.GUEST_FISH_LOG)
  ok(line, "the guest's whole invitation is one 14 px line of text")
  eq(line.px, 14, "web .pond-journal-notice font-size 14")
  eq(line.pivot, "nw")
  ok(L.meta.journal_signin, "the whole notice is the tap target")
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
  local awning = find(L, function(op) return op.k == "image" and op.anim == "bait-awning" end)
  ok(awning, "the awning hangs over the card")
  ok(awning.r.x < L.card.x and awning.r.y < L.card.y, "and overhangs its top and sides")
  local frame = find(L, function(op) return op.k == "box" and op.color and op.color[1] == 138 / 255 and op.color[2] == 90 / 255 end)
  ok(frame, "the brown card frame is drawn")
  local page = find(L, function(op) return op.k == "box" and op.color and op.color[1] == 1 and op.color[2] == 246 / 255 and op.color[3] == 230 / 255 end)
  ok(page, "the cream page is drawn inside it")
  local J = P.layout(model("fishdex", { member = false, dex = { status = "guest" } }), 390, 844, measure)
  local js = 0
  for _, op in ipairs(J.ops) do if op.k == "image" and op.anim == "card-shadow" then js = js + 1 end end
  ok(js >= 1, "the journal card gets the same soft shadow")
end)

test("pondpanels: a phone's cards stay inside the notch and home-bar safe areas", function()
  local safe = { left = 44, right = 44, top = 0, bottom = 21 }
  local S = P.layout(model("fishmonger", { phone = true }), 828, 309, measure, safe)
  ok(S.card.x >= safe.left, "the bait shop clears the left notch: x=" .. S.card.x)
  ok(S.card.x + S.card.w <= 828 - safe.right, "and the right notch: right=" .. (S.card.x + S.card.w))
  ok(S.card.y >= 0, "its top is visible")
  ok(S.card.y + S.card.h <= 309 - safe.bottom, "and its foot clears the home bar: bottom=" .. (S.card.y + S.card.h))
  local J = P.layout(model("fishdex", { phone = true, member = false, dex = { status = "guest" } }), 828, 309, measure, safe)
  ok(J.card.x >= safe.left and J.card.x + J.card.w <= 828 - safe.right, "the journal clears both notches")
  ok(J.card.y >= 0 and J.card.y + J.card.h <= 309 - safe.bottom, "and the home bar")
  -- No safe area (the desktop and older pages): the original centred card geometry is unchanged.
  local D = P.layout(model("fishmonger"), 390, 844, measure)
  eq(D.card.x, 12, "a 390 px card keeps the 12 px margin")
end)

test("pondpanels: a short phone's journal scrolls its grid instead of clipping it", function()
  local safe = { left = 44, right = 44, top = 0, bottom = 21 }
  local J = P.layout(model("fishdex", { phone = true, member = false, dex = { status = "guest" } }), 757, 283, measure, safe)
  ok(J.clip, "the journal has a stencil clip")
  ok(J.content > J.clip.h, ("its content (%s) is taller than the clip (%s)"):format(J.content, J.clip.h))
  -- The close is redrawn on the fixed layer after the scroll, so it never scrolls away.
  local close
  for _, h in ipairs(J.hits) do if h.id == "close" then close = h end end
  ok(close and close.layer == "fixed", "the close button is fixed over the scrolled page")
  -- The header and grid are in the scroll layer.
  local scrolled = 0
  for _, op in ipairs(J.ops) do if op.layer == "scroll" then scrolled = scrolled + 1 end end
  ok(scrolled > 20, "the header and grid draw under the clip (" .. scrolled .. " ops)")
end)

test("pondpanels: the panel scroll range reaches the last row's price and Buy button", function()
  local safe = { left = 44, right = 44, top = 0, bottom = 21 }
  local function last_hit(L, id)
    local at = nil
    for _, h in ipairs(L.hits) do
      if h.id == id and (not at or h.r.y + h.r.h > at.r.y + at.r.h) then at = h end
    end
    return at
  end
  -- Bait: every card's Buy must be inside the reachable content (one row at 757x283).
  local B = P.layout(model("fishmonger", { phone = true }), 757, 283, measure, safe)
  local buy = last_hit(B, "bait")
  ok(buy, "the bait cards have Buy buttons")
  ok(buy.r.y + buy.r.h <= B.clip.y + B.content + 0.01,
    ("the last Buy (%s) is inside the content (%s)"):format(buy.r.y + buy.r.h, B.clip.y + B.content))
  -- Tools: the net card's Buy and its 10-stamp price line.
  local T = P.layout(model("fishmonger", { phone = true, shop = { tab = "tools", odds = { bait = "worm", status = "ready", view = {} } } }),
    757, 283, measure, safe)
  local net = last_hit(T, "net")
  ok(net and net.r.y + net.r.h <= T.clip.y + T.content + 0.01,
    "the net card's Buy is inside the scroll range")
  -- Journal: the last family row's cells are inside the scroll range.
  local J = P.layout(model("fishdex", { phone = true, member = false, dex = { status = "guest" } }), 757, 283, measure, safe)
  ok(J.content > J.clip.h, "the journal scrolls")
end)

test("pondpanels: Wade's sell list names the fish actually caught", function()
  local m = model("trade", { pond = { stamps = 40,
    bucket = { ["star-snapper"] = 3, crab = 1, boot = 1 },
    fish = { { item = "crab", variant = "shiny", count = 1 }, { item = "star-snapper", variant = "golden", count = 1 },
      { item = "star-snapper", variant = "normal", count = 2 } },
    prices = { ["star-snapper"] = 1, crab = 1, boot = 8 } } })
  local rows = P.trade_rows(m.pond.bucket, m.pond.prices, m.pond.fish)
  local names = {}
  for _, r in ipairs(rows) do names[#names + 1] = ("%s|%s|%s|%d"):format(r.label, r.id, tostring(r.variant), r.count) end
  eq(table.concat(names, ","), "Snapper Fish|star-snapper|normal|2,Clown Fish|star-snapper|golden|1,Hermit Palette|crab|shiny|1,Old boot|boot|nil|1")
  local L = P.layout(m, 390, 844, measure)
  ok(text_op(L, "Clown Fish") and text_op(L, "Hermit Palette"), "the catches, not the species")
  ok(text_op(L, "Star snapper") == nil, "no species label for a fish with variants")
  eq(count_hits(L, "trade_item"), 4)
end)

test("pondpanels: Wade's trade panel lists the bucket at the server's prices", function()
  local m = model("trade", { pond = { stamps = 40, bucket = { ["star-snapper"] = 2, boot = 1, ["old-tire"] = 1 },
    prices = { ["star-snapper"] = 1, boot = 8, ["old-tire"] = 15 } } })
  local L = P.layout(m, 390, 844, measure)
  ok(text_op(L, "Star snapper") and text_op(L, "Old boot"), "the bucket's fish and junk")
  ok(text_op(L, "Old tire") == nil, "the old tire keeps to Wade's dialogue")
  ok(text_op(L, "x2 · 1 stamp each"), "count and the server's unit price")
  ok(text_op(L, "x1 · 8 stamps each"))
  ok(text_op(L, "SELL ALL"), "sell all")
  eq(count_hits(L, "trade_item"), 2)
  eq(count_hits(L, "trade_all"), 1)
  local E = P.layout(model("trade", { pond = { stamps = 40, bucket = {}, prices = {} } }), 390, 844, measure)
  ok(text_op(E, P.TRADE_EMPTY), "the empty bucket line")
  eq(count_hits(E, "trade_all"), 0)
end)

test("pondpanels: the board has no bounties tab and the fish hints come from the bait table", function()
  eq(#P.BOARD_TABS, 1); eq(P.BOARD_TABS[1].kind, "leaderboard")
  local worm = P.fish_hint("star-snapper", "normal")
  ok(worm:find("Worms are free", 1, true), worm)
  ok(P.fish_hint("crab", "golden"):find("Try Shrimp bait", 1, true), "shellfish want shrimp")
  ok(P.fish_hint("blobfish", "moonlit"):find("full-moon", 1, true), "moonlit grades mention the moon")
  eq(P.fish_hint("nope", "normal"), nil)
  local L = P.layout(model("fishdex", { member = false, dex = { status = "ok", data = { entries = {} }, hint = "crab|golden" } }), 390, 844, measure)
  ok(L.meta.fish_hint and L.meta.fish_hint.text:find("Shrimp", 1, true), "a tapped ??? cell shows its hint")
  local unknown
  for _, h in ipairs(L.hits) do if h.id == "hint" then unknown = h end end
  ok(unknown, "an unknown cell is tappable")
end)

-- The pond room's panels (pondroom PondPanels.tsx, panels/*.tsx, lib/pond-format.ts, lib/journal.ts), its
-- stamp purse (PondHud.tsx) and big-catch ticker (PondTicker.tsx): copy, formatting, rules, and a layout
-- that paints each panel as a list of draw ops (boxes, pictures, words, hit areas) in CSS pixels with y down,
-- measured from the web's DOM at 390x844 (tools/pond-room-web-shots.mjs). main/pond/panels.gui_script turns
-- the ops into GUI nodes; nothing here touches the engine, so test/pondpanels_test.lua runs it under LuaJIT.
local M = {}

local Talk = require "lua.talk_card"
local Tabs = require "lua.folder_tabs"

M.POND_NAME = "Monets Lily Pond"
M.SIGN_NAME = "Monet’s Lily Pond"
M.SHOPKEEPER = "Marlow"

M.TITLES = { leaderboard = "Noticeboard", bounties = "Noticeboard", fishmonger = "Bait shop", fishdex = "Fish journal", rules = "Pond rules", trade = "Sell to Wade" }
M.SUBTITLES = {
  leaderboard = "The pond’s biggest and rarest catches",
  bounties = "A few small goals, rewarded with stamps",
  fishmonger = "A little bait, a little friendly advice",
  fishdex = "Every fish you’ve collected so far",
  trade = "Fish and pond junk, weighed fair",
}
-- The board is only the leaderboard now (no bounties), so its one tab is a title strip.
M.BOARD_TABS = { { kind = "leaderboard", label = "Top players", icon = "trophy" } }
M.GUEST_SHOP_LINE = "Tiny Museum Members get to upgrade their baits and fishing tools. Sign up today for free!"
M.GUEST_FISH_LOG = "Guests can fish anytime. Tiny Museum Members keep their fish log forever. Sign up today for free!"
M.RULES = {
  { "Click the pond to throw your line in the water." },
  { "Watch the bobber. When it dips down, click fast!" },
  { "Keep the fish inside the green box to reel it in." },
  { "Every fish has 5 varieties, from Basic to Sashimi.", "Can you catch them all?" },
}
M.RULE_TOPS = { 95.9, 128.6, 161.2, 193.9 } -- the step numbers' tops on the 366 px sign

-- Marlow's paged card: the pond rules, in his voice. The last page carries his two ways on (the bait
-- shop and closing the card); lua/talk_card.lua does the pages, the typing and the card's boxes.
M.MARLOW_LABEL = "MARLOW · POND KEEPER"
function M.marlow_pages()
  return {
    { id = "hello", paragraphs = {
      "Evening! I'm Marlow. I keep the bait shop and watch these waters.",
      table.concat(M.RULES[1], " "),
    } },
    { id = "cast", paragraphs = {
      table.concat(M.RULES[2], " "),
      table.concat(M.RULES[3], " "),
    } },
    { id = "catches", paragraphs = {
      table.concat(M.RULES[4], " "),
      "That's all there is to it. The bait shop is right here when you need it.",
    }, last = true },
  }
end

-- The noticeboard's one line: today's special fish. A nil special is the quiet state before the
-- /api/pond/special answer lands.
function M.special_line(special)
  if type(special) ~= "table" then return "The day's special is still being picked." end
  local c = M.catch(special.species, special.variant)
  return ("%s · %s %s"):format(c.name, M.grade_label(special.variant), M.family(special.species).label:lower())
end

function M.special_prize(special)
  local stamps = type(special) == "table" and tonumber(special.stamps)
  if stamps and stamps > 0 then return ("Catch it today for %s stamps."):format(M.int(stamps)) end
  return "Catch it today to win a prize!"
end

M.BOARDS = { { id = "biggest", label = "Biggest catch" }, { id = "haul", label = "Stamp haul" }, { id = "rarest", label = "Rarest catch" } }
M.PERIODS = { { id = "week", label = "This week" }, { id = "all", label = "All time" } }
M.SHOP_TABS = { { id = "bait", label = "Bait" }, { id = "tools", label = "Tools" } }
-- The mock's four bait cards. The family pill colours and the rarity pills reuse the journal's palette.
M.BAIT = {
  { id = "worm", name = "Worm", family = "Fish", family_color = 0x5d9a46, rarity = "common", pack = 0, price = 0, art = "bait-worm", ray = 0xf7c9c4, free = true },
  { id = "shrimp", name = "Shrimp", family = "Shellfish", family_color = 0xd45023, rarity = "uncommon", pack = 5, price = 20, art = "bait-shrimp", ray = 0xf7c9c4 },
  { id = "berry", name = "Berry", family = "Sunken treasures", family_color = 0x38347a, rarity = "rare", pack = 5, price = 20, art = "bait-berry", ray = 0xc9d8f2 },
  { id = "cupcake", name = "Cupcake", family = "Deep sea creatures", family_color = 0x237182, rarity = "legendary", pack = 3, price = 40, art = "bait-cupcake", ray = 0xf7c9c4 },
}
M.NET_COST = 10

-- Wade's counter: the server prices every row; the client only draws those numbers.
M.TRADE_SUCCESS = "Pleasure doing business! Here are your stamps."
M.TRADE_EMPTY = "No worries. Come back when your bucket's full!"
M.TRADE_TIRE = "Whoa… is that a tire? (looks around) Shh. I know just the thing. (hands over a tire swing) Don't tell anyone where you got it!"
M.TRADE_ITEMS = {
  { id = "star-snapper", label = "Star snapper", art = "species-star-snapper" },
  { id = "crab", label = "Crab", art = "species-crab" },
  { id = "puffer", label = "Pufferfish", art = "species-puffer" },
  { id = "blobfish", label = "Sir Blobfish", art = "species-blobfish" },
  { id = "boot", label = "Old boot", art = "junk-boot" },
  { id = "tin-can", label = "Tin can", art = "junk-tin-can" },
  { id = "old-tire", label = "Old tire", art = "junk-old-tire" },
}
-- `fish` is the server's bucket by species and variant (state.fish): each row names the fish actually caught
-- (Clown Fish, Starry Night Fish...). Without it (an older server) the rows are the four species.
function M.trade_rows(bucket, prices, fish)
  local out = {}
  for _, row in ipairs(M.TRADE_ITEMS) do
    local price = tonumber(prices and prices[row.id]) or 0
    local kinds = {}
    if type(fish) == "table" then
      for _, f in ipairs(fish) do
        if f.item == row.id and (tonumber(f.count) or 0) > 0 then kinds[#kinds + 1] = f end
      end
      table.sort(kinds, function(a, b) return M.grade_index(a.variant) < M.grade_index(b.variant) end)
    end
    if #kinds > 0 and not row.art:find("^junk%-") then
      for _, f in ipairs(kinds) do
        local c = M.catch(f.item, f.variant)
        out[#out + 1] = { id = row.id, variant = f.variant, label = c.name, art = "catch-" .. c.id, fit = true,
          count = tonumber(f.count), price = price }
      end
    else
      local count = bucket and tonumber(bucket[row.id]) or 0
      -- The old tire is Wade's secret: its [Trade old tire] pill lives in his dialogue, not this list.
      if row.id ~= "old-tire" and count and count > 0 then
        out[#out + 1] = { id = row.id, label = row.label, art = row.art, count = count, price = price,
          tire = row.id == "old-tire" }
      end
    end
  end
  return out
end

M.GRADES = {
  { variant = "normal", label = "Basic" }, { variant = "shiny", label = "Fine" }, { variant = "golden", label = "Premium" },
  { variant = "moonlit", label = "Masterpiece" }, { variant = "prismatic", label = "Sashimi grade" },
}
M.FAMILIES = {
  { species = "star-snapper", label = "Fish", rarity = "common", catches = {
    { "star-snapper", "Snapper Fish" }, { "puffer", "Pufferfish" }, { "party-clownfish", "Clown Fish" }, { "starry-goldfish", "Starry Night Fish" }, { "salmon-nigiri", "Sashimi Bao" } } },
  { species = "crab", label = "Shellfish", rarity = "uncommon", catches = {
    { "painter-shrimp", "Shrimp Artist" }, { "hermit-crab", "Hermit Palette" }, { "crab", "Starry Crab" }, { "venus-cat", "The Birth of Venus" }, { "tempura-shrimp", "Tempura Bao" } } },
  { species = "puffer", label = "Sunken treasures", rarity = "rare", catches = {
    { "mp3-player", "Ipod" }, { "camera", "Digi-Cam" }, { "disco-ball", "Disco ball" }, { "pearl-bear", "Girl with a Pearl Bear" }, { "cowboy-boots", "Cowboy boots" } } },
  { species = "blobfish", label = "Deep sea creatures", rarity = "legendary", catches = {
    { "anglerfish", "Anglerfish" }, { "lionfish", "Lionfish" }, { "blobfish", "Sir Blobfish" }, { "mona-lisa-cat", "Mona Lisa Cat" }, { "octopus", "Octopus" } } },
}
M.JOURNAL_SIZE = 20
local SPECIES_TIER = { ["star-snapper"] = "common", crab = "uncommon", puffer = "rare", blobfish = "legendary" }

-- Formatting -------------------------------------------------------------------------------------------

local function round(x) return math.floor(x + 0.5) end
M.round = round

function M.int(n)
  local s = tostring(math.abs(round(n)))
  local out = s:reverse():gsub("(%d%d%d)", "%1,"):reverse():gsub("^,", "")
  return (n < 0 and round(n) ~= 0 and "-" or "") .. out
end

function M.size_cm(v) return type(v) == "number" and ("%.1f cm"):format(v) or "-" end

function M.odds(p)
  if type(p) ~= "number" or p <= 0 or p ~= p then return "1 in -" end
  return "1 in " .. M.int(math.max(1, round(1 / p)))
end

function M.percent(p)
  if type(p) ~= "number" or p < 0 then return "-" end
  local v = p * 100
  return v >= 1 and ("%.1f%%"):format(v) or ("%.2f%%"):format(v)
end

-- pond-format.ts formatCountdown, from seconds.
function M.countdown(secs, seconds)
  local r = math.max(0, secs)
  local d, h, m, s = math.floor(r / 86400), math.floor(r % 86400 / 3600), math.floor(r % 3600 / 60), math.floor(r % 60)
  local parts = {}
  if d > 0 then parts[#parts + 1] = d .. "d" end
  if h > 0 or d > 0 then parts[#parts + 1] = h .. "h" end
  parts[#parts + 1] = m .. "m"
  if seconds and d == 0 and h == 0 then parts[#parts + 1] = s .. "s" end
  return table.concat(parts, " ")
end

function M.next_utc_midnight(now) return (math.floor(now / 86400) + 1) * 86400 end

-- Next Monday 00:00 UTC (the weekly board reset); 1970-01-01 was a Thursday.
function M.next_monday(now)
  local day = math.floor(now / 86400)
  local dow = (day + 4) % 7
  local until_monday = (8 - dow) % 7
  if until_monday == 0 then until_monday = 7 end
  return (day + until_monday) * 86400
end

local function days_from_civil(y, m, d)
  y = m <= 2 and y - 1 or y
  local era = math.floor(y / 400)
  local yoe = y - era * 400
  local doy = math.floor((153 * (m + (m > 2 and -3 or 9)) + 2) / 5) + d - 1
  local doe = yoe * 365 + math.floor(yoe / 4) - math.floor(yoe / 100) + doy
  return era * 146097 + doe - 719468
end
local DOW = { "Thu", "Fri", "Sat", "Sun", "Mon", "Tue", "Wed" }
local MON = { "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec" }

-- BountyPanel dayLabel: "Sun 29 Nov" (en-GB, UTC) for "2026-11-29"; "Today" for anything else.
function M.day_label(day)
  local y, m, d = tostring(day or ""):match("^(%d%d%d%d)%-(%d%d)%-(%d%d)$")
  if not y then return "Today" end
  y, m, d = tonumber(y), tonumber(m), tonumber(d)
  if m < 1 or m > 12 then return "Today" end
  return ("%s %d %s"):format(DOW[days_from_civil(y, m, d) % 7 + 1], d, MON[m])
end

-- What each font can draw (its cmap); the rest falls back, as the browser does, to the body font, else folds.
local function ranges(t) return function(c) for i = 1, #t, 2 do if c >= t[i] and c <= t[i + 1] then return true end end return false end end
local HAS = {
  ui = ranges({ 0x20, 0x22, 0x27, 0x27, 0x2c, 0x2c, 0x2e, 0x2e, 0x30, 0x3b, 0x3f, 0x3f, 0x41, 0x5a, 0x61, 0x7a, 0xa0, 0xa0, 0x2018, 0x201a, 0x201c, 0x201e }),
  body = ranges({ 0x20, 0x7e, 0xa0, 0xff, 0x2013, 0x2014, 0x2018, 0x201a, 0x201c, 0x201e, 0x2026, 0x2026, 0x2212, 0x2212 }),
}
HAS.title = HAS.body
M.HAS = HAS
local FOLD = { ["…"] = "...", ["—"] = "-", ["–"] = "-", ["’"] = "'", ["‘"] = "'", ["“"] = '"', ["”"] = '"', ["×"] = "x", ["·"] = "-",
  ["−"] = "-", ["→"] = "->", ["★"] = "", ["\194\173"] = "" }
local function chars(s) return s:gmatch("[%z\1-\127\194-\244][\128-\191]*") end
local function code(ch)
  local b = { ch:byte(1, -1) }
  if #b == 1 then return b[1] end
  local c = b[1] % (2 ^ (7 - #b))
  for i = 2, #b do c = c * 64 + b[i] % 64 end
  return c
end
-- s with every character font cannot draw folded to ASCII.
function M.ascii(s, font)
  local has = HAS[font or "body"]
  return (s:gsub("[\194-\244][\128-\191]+", function(ch) return has(code(ch)) and ch or (FOLD[ch] or "") end):gsub("★ ", ""))
end
-- s split into { font, text } runs: a character the font lacks comes from the body font, "→" is drawn ("arrow").
function M.runs(s, font)
  local out, has = {}, HAS[font]
  for ch in chars(s) do
    local c = code(ch)
    local f = (ch == "→" and "arrow") or (has(c) and font) or (HAS.body(c) and "body") or nil
    if not f then ch, f = FOLD[ch] or "", "body" end
    local last = out[#out]
    if last and last[1] == f and f ~= "arrow" then last[2] = last[2] .. ch elseif ch ~= "" then out[#out + 1] = { f, ch } end
  end
  return out
end

-- Journal ----------------------------------------------------------------------------------------------

function M.family(species)
  for _, f in ipairs(M.FAMILIES) do if f.species == species then return f end end
  return M.FAMILIES[1]
end
function M.grade_index(variant)
  for i, g in ipairs(M.GRADES) do if g.variant == variant then return i end end
  return 1
end
function M.grade_label(variant) return M.GRADES[M.grade_index(variant)].label end
-- A short friendly "how to find it" for a fish still shown as "???": the bait that favours its family
-- (M.BAIT) and what the grade needs. Nil for an unknown species or grade.
local GRADE_HINT = {
  normal = "",
  shiny = " Fine ones turn up now and then.",
  golden = " Premium ones are rarer, so keep trying!",
  moonlit = " Masterpieces show up more on full-moon days!",
  prismatic = " Sashimi grade is super rare. Keep fishing!",
}
function M.fish_hint(species, variant)
  local f, grade = nil, GRADE_HINT[variant]
  for _, fam in ipairs(M.FAMILIES) do if fam.species == species then f = fam end end
  if not f or not grade then return nil end
  local bait
  for _, b in ipairs(M.BAIT) do if b.family == f.label then bait = b end end
  local line = (not bait or bait.free) and ("Worms are free and catch " .. f.label:lower() .. " too!")
    or ("Try " .. bait.name .. " bait to find " .. f.label:lower() .. ".")
  return line .. grade
end

function M.catch(species, variant)
  local c = M.family(species).catches[M.grade_index(variant)]
  return { id = c[1], name = c[2] }
end
function M.catch_art(species, variant) return "catch-" .. M.catch(species, variant).id end
function M.species_tier(species) return SPECIES_TIER[species] end
function M.variant_label(v)
  if not v or v == "normal" then return "Basic" end
  for _, g in ipairs(M.GRADES) do if g.variant == v then return g.label end end
  return v:sub(1, 1):upper() .. v:sub(2)
end

function M.journal_found(entries)
  local n = 0
  for _, f in ipairs(M.FAMILIES) do
    for _, g in ipairs(M.GRADES) do
      local cell = type(entries) == "table" and type(entries[f.species]) == "table" and entries[f.species][g.variant]
      if type(cell) == "table" and (tonumber(cell.count) or 0) > 0 then n = n + 1 end
    end
  end
  return n
end

-- Noticeboard -----------------------------------------------------------------------------------------

function M.primary_value(board, row)
  if board == "rarest" then return M.odds(row.value) end
  if board == "haul" then return M.int(row.value) .. " stamps" end
  return M.int(row.value) .. " pts"
end

function M.pass_line(board, me)
  if type(me) ~= "table" then return "" end
  if me.rank <= 1 then return "You are #1 on this board." end
  local above = type(me.above) == "table" and me.above or {}
  local next_row = above[#above]
  if not next_row then return ("You are #%d on this board."):format(me.rank) end
  if board == "rarest" then return ("Catch rarer than %s to pass %s"):format(M.odds(next_row.value), next_row.name) end
  local gap = math.max(0, next_row.value - me.value)
  if gap == 0 then return ("You are tied with %s."):format(next_row.name) end
  if board == "haul" then return ("%s %s to pass %s"):format(M.int(gap), gap == 1 and "stamp" or "stamps", next_row.name) end
  return ("%s %s to pass %s"):format(M.int(gap), gap == 1 and "point" or "points", next_row.name)
end

function M.bounty_ready(data)
  if type(data) ~= "table" or type(data.bounties) ~= "table" then return false end
  for _, b in ipairs(data.bounties) do if b.done and not b.claimed then return true end end
  return false
end

function M.claim_notice(ok, err, reward)
  if ok then return { tone = "ok", text = "Bounty claimed" .. (reward and (" — " .. M.int(reward) .. " stamps") or "") .. "." } end
  if err == "already_claimed" then return { tone = "warn", text = "That bounty was already claimed today." } end
  if err == "not_done" then return { tone = "warn", text = "That bounty is not finished yet." } end
  return { tone = "warn", text = "The bounty could not be claimed just now." }
end

-- Fishmonger ------------------------------------------------------------------------------------------

function M.bait_notice(ok, err, status, bait, stamps)
  if ok then return { tone = "ok", text = ("Bought %d %s%s for %s stamps."):format(bait.pack, bait.id, bait.pack == 1 and "" or "s", M.int(bait.price)) } end
  if status == 401 or err == "signed_out" then return { tone = "warn", text = "Sign in to buy bait. Guests fish with the free worm." } end
  if err == "insufficient" then
    return { tone = "warn", text = ("Not enough stamps — that pack costs %s and you have %s."):format(M.int(bait.price), M.int(stamps)) }
  end
  return { tone = "warn", text = "The fishmonger could not wrap that up just now." }
end

function M.net_notice(ok, err, status, stamps)
  if ok then return { tone = "ok", text = ("Bought the fishing net for %s stamps."):format(M.int(M.NET_COST)) } end
  if status == 401 or err == "signed_out" then return { tone = "warn", text = "Sign in to buy the fishing net." } end
  if status == 402 or err == "insufficient" then
    return { tone = "warn", text = ("Not enough stamps — the net costs %s and you have %s."):format(M.int(M.NET_COST), M.int(stamps)) }
  end
  if status == 409 or err == "owned" then return { tone = "ok", text = "You already own the fishing net.", owned = true } end
  return { tone = "warn", text = "The fishmonger could not find the net just now." }
end

function M.moon_line(moon, lucky)
  local s = moon == "full" and "The moon is full — Masterpieces are twice as likely today." or "The moon is not full today."
  if (lucky or 0) > 0 then s = s .. (" A lucky charm doubles every grade chance for %d more cast%s."):format(lucky, lucky == 1 and "" or "s") end
  return s
end

-- Ticker (PondTicker.tsx): golden catches, at most three waiting, one recent legendary on arrival.
M.TICKER_POLL, M.TICKER_SHOW, M.TICKER_GAP, M.TICKER_RECENT = 15, 4, 0.45, 600
function M.golden(item) return SPECIES_TIER[item.species] == "legendary" or item.variant == "prismatic" end

-- ISO-8601 UTC ("2026-11-29T09:00:00.000Z") to epoch seconds; nil if it is not one.
function M.parse_iso(s)
  local y, mo, d, h, mi, sec = tostring(s or ""):match("^(%d+)%-(%d+)%-(%d+)T(%d+):(%d+):(%d+)")
  if not y then return nil end
  return days_from_civil(tonumber(y), tonumber(mo), tonumber(d)) * 86400 + tonumber(h) * 3600 + tonumber(mi) * 60 + tonumber(sec)
end

function M.ticker() return { known = nil, queue = {} } end
-- A new feed: the items worth a toast join the queue (oldest first).
function M.ticker_feed(t, feed, now)
  if type(feed) ~= "table" then return end
  local ids = {}
  for _, it in ipairs(feed) do if type(it) == "table" and it.id then ids[it.id] = true end end
  if t.known == nil then
    for _, it in ipairs(feed) do
      local at = M.parse_iso(it.at)
      if type(it) == "table" and M.golden(it) and at and now - at < M.TICKER_RECENT then t.queue[#t.queue + 1] = it; break end
    end
  else
    for i = #feed, 1, -1 do
      local it = feed[i]
      if type(it) == "table" and it.id and not t.known[it.id] and M.golden(it) then t.queue[#t.queue + 1] = it end
    end
    while #t.queue > 3 do table.remove(t.queue, 1) end
  end
  t.known = ids
end
function M.ticker_text(it)
  return ("%s landed a %s · %s%s"):format(it.name or "Someone", M.catch(it.species, it.variant).name, M.size_cm(it.sizeCm), it.trophy and " (trophy)" or "")
end

-- Layout ----------------------------------------------------------------------------------------------

local function hex(h, a) return { math.floor(h / 65536) / 255, math.floor(h / 256) % 256 / 255, h % 256 / 255, a or 1 } end
M.hex = hex
local C = {
  line = hex(0x50291d), ink = hex(0x5a3524), ink2 = hex(0x4a2e22), soft = hex(0x8a6249), soft2 = hex(0x9a7361), cream = hex(0xfff8ea),
  teal = hex(0x4f8f8c), teal_in = hex(0x3b7270), tab_off = hex(0xf6e6c8), tab_off_edge = hex(0xc9a27b), pink = hex(0xf4b9d0), crimson = hex(0x8a2048),
  white = hex(0xffffff), scrim = hex(0x0d121e, 0.62),
}
M.C = C

-- A painter: ops in order. Text needs a measure(font, s, px, wrap) -> width, height in CSS px.
local Painter = {}
Painter.__index = Painter
function M.painter(W, H, measure)
  return setmetatable({ W = W, H = H, ops = {}, hits = {}, measure = measure, layer = "fixed" }, Painter)
end
-- CSS dashed borders are individual short segments, not a solid rounded rectangle with a flag.
function M.dash_segments(r, b, dash, gap)
  local out, dash_len, gap_len = {}, dash or 6, gap or 4
  local function line(x, y, length, horizontal)
    local at = 0
    while at < length - 0.01 do
      local n = math.min(dash_len, length - at)
      out[#out + 1] = horizontal and { x = x + at, y = y, w = n, h = b } or { x = x, y = y + at, w = b, h = n }
      at = at + dash_len + gap_len
    end
  end
  line(r.x, r.y, r.w, true)
  line(r.x, r.y + r.h - b, r.w, true)
  line(r.x, r.y + b, r.h - 2 * b, false)
  line(r.x + r.w - b, r.y + b, r.h - 2 * b, false)
  return out
end

-- Ops drawn between begin_group and end_group turn together about (cx, cy) by rot degrees (CSS: clockwise
-- positive), and fade to opacity fade (CSS opacity on the whole element).
function Painter:begin_group(rot, cx, cy, fade)
  self.group_from = #self.ops + 1
  self.groups = (self.groups or 0) + 1
  self.group = { id = self.groups, rot = rot or 0, cx = cx, cy = cy, fade = fade or 1 }
end
function Painter:end_group()
  local g = self.group
  for i = self.group_from, #self.ops do
    local op = self.ops[i]
    op.group = g
    if g.fade < 1 then
      local c = op.color or { 1, 1, 1, 1 }
      op.color = { c[1], c[2], c[3], (c[4] or 1) * g.fade }
    end
  end
  self.group, self.group_from = nil, nil
end

function Painter:box(r, color, radius, o)
  o = o or {}
  if o.shadow then self.ops[#self.ops + 1] = { k = "box", layer = self.layer, r = { x = r.x, y = r.y + (o.dy or 3), w = r.w, h = r.h }, color = o.shadow, radius = radius } end
  local b = o.border or 0
  if b > 0 then
    if o.dashed then
      for _, dr in ipairs(M.dash_segments(r, b)) do
        self.ops[#self.ops + 1] = { k = "box", layer = self.layer, r = dr, color = o.edge, radius = b / 2, dashed = true }
      end
    else
      self.ops[#self.ops + 1] = { k = "box", layer = self.layer, r = r, color = o.edge, radius = radius }
    end
    if color then self.ops[#self.ops + 1] = { k = "box", layer = self.layer, r = { x = r.x + b, y = r.y + b, w = r.w - 2 * b, h = r.h - 2 * b }, color = color, radius = math.max(0, (radius or 0) - b) } end
  elseif color then
    self.ops[#self.ops + 1] = { k = "box", layer = self.layer, r = r, color = color, radius = radius }
  end
end
function Painter:image(texture, anim, r, o)
  o = o or {}
  self.ops[#self.ops + 1] = { k = "image", layer = self.layer, texture = texture, anim = anim, r = r, color = o.color, fit = o.fit,
    slice = o.slice, rotation = o.rotation, art_scale = o.art_scale }
end
-- s at x, y (the pivot point: "w" left-middle, "e", "c", "nw" top-left, "ne", "n"); returns its width and height.
function Painter:text(s, x, y, px, o)
  o = o or {}
  local font = o.font or "body"
  if font == "ui" then s = s:upper() end
  local color, pivot = o.color or C.ink, o.pivot or "w"
  if not o.wrap then
    local runs = M.runs(s, font)
    if #runs > 1 or (runs[1] and runs[1][1] ~= font) then
      -- Mixed fonts: laid out left to right from where the pivot puts the whole line.
      local total, h = 0, 0
      for _, r in ipairs(runs) do
        r.w = r[1] == "arrow" and px * 0.95 or self.measure(r[1], r[2], px)
        total = total + r.w
      end
      local ax = (pivot == "c" or pivot == "n") and x - total / 2 or (pivot == "e" or pivot == "ne") and x - total or x
      local ty = (pivot == "nw" or pivot == "ne" or pivot == "n") and y + px * 0.6 or y
      for _, r in ipairs(runs) do
        if r[1] == "arrow" then
          local k = px / 12
          self:image("fish", "white", { x = ax + 1 * k, y = ty - 0.75 * k, w = 9.5 * k, h = 1.5 * k }, { color = color })
          self:image("fish", "white", { x = ax + 6.6 * k, y = ty - 2.85 * k, w = 4.8 * k, h = 1.5 * k }, { color = color, rotation = -40 })
          self:image("fish", "white", { x = ax + 6.6 * k, y = ty + 1.35 * k, w = 4.8 * k, h = 1.5 * k }, { color = color, rotation = 40 })
        else
          self.ops[#self.ops + 1] = { k = "text", layer = self.layer, s = r[2], x = ax, y = ty, px = px, font = r[1], color = color, pivot = "w" }
        end
        ax = ax + r.w
      end
      if o.underline then self:box({ x = ax - total, y = ty + px * 0.62, w = total, h = 1.5 }, color, 0) end
      return total, px * 1.2
    end
  end
  s = M.ascii(s, font)
  local w, h = self.measure(font, s, px, o.wrap)
  self.ops[#self.ops + 1] = { k = "text", layer = self.layer, s = s, x = x, y = y, px = px, font = font, color = color, pivot = pivot,
    wrap = o.wrap, leading = o.leading, underline = o.underline }
  return w, h
end
function Painter:width(s, px, font)
  font = font or "body"
  if font == "ui" then s = s:upper() end
  local total = 0
  for _, r in ipairs(M.runs(s, font)) do total = total + (r[1] == "arrow" and px * 0.95 or self.measure(r[1], r[2], px)) end
  return total
end
-- One line of body text with <strong> parts: parts = { "plain", { "bold" }, ... }. The fonts carry no bold
-- face, so a bold part is drawn twice, a third of a pixel apart. pivot "w" (default) or "c".
function Painter:rich(parts, x, y, px, o)
  o = o or {}
  local total = 0
  for _, part in ipairs(parts) do
    local str = type(part) == "table" and part[1] or part
    total = total + self:width(str, px) + (type(part) == "table" and 0.35 or 0)
  end
  local at = o.pivot == "c" and x - total / 2 or x
  for _, part in ipairs(parts) do
    local bold = type(part) == "table"
    local str = bold and part[1] or part
    self:text(str, at, y, px, { color = o.color })
    if bold then self:text(str, at + 0.35, y, px, { color = o.color }) end
    at = at + self:width(str, px) + (bold and 0.35 or 0)
  end
  return total
end
function Painter:height(s, px, font, wrap)
  font = font or "body"
  if font == "ui" then s = s:upper() end
  local _, h = self.measure(font, M.ascii(s, font), px, wrap)
  return h
end
function Painter:hit(id, r, data) self.hits[#self.hits + 1] = { id = id, r = r, data = data, layer = self.layer } end
function Painter:scroll(clip) self.layer = "scroll"; self.clip = clip end
function Painter:fixed() self.layer = "fixed" end

-- Text actions share the museum's outlined buttons. Compact buttons keep their original tap rectangles.
local function button(p, id, label, r, tone, o)
  o = o or {}
  p:image("dobo", "btn_rect_" .. tone, r, { color = o.disabled and { 1, 1, 1, 0.55 } or nil })
  p:text(label, r.x + r.w / 2, r.y + r.h * 0.43, o.px or 12, { font = "ui", color = C.ink, pivot = "c" })
  if id and not o.disabled then p:hit(id, r, o.data) end
end

local function notice_box(p, n, x, y, w)
  if not n then return y end
  local warn = n.tone ~= "ok"
  local h = p:height(n.text, 13, "body", w - 20) + 16
  p:box({ x = x, y = y, w = w, h = h }, warn and hex(0xfbe9dd) or hex(0xeaf6ec), 9, { border = 1, edge = warn and hex(0xe8c3a9) or hex(0xa9cfb2) })
  p:text(n.text, x + 10, y + 8, 13, { pivot = "nw", wrap = w - 20, color = warn and hex(0x8a4a2c) or hex(0x3f7a52) })
  return y + h + 10
end

-- .pond-room-panel .pond-room-note: pale teal, a 3 px teal rule down its left, square on that side.
local function note(p, s, x, y, w, tight)
  -- `tight` is the shop's desktop guest note: 6 px padding and no trailing gap, so a 1080-high
  -- desktop still shows the whole bait row below it. The phone stage keeps the 8/8 note of its
  -- approved layout.
  local pad = tight and 6 or 8
  local h = p:height(s, 13, "body", w - 23) + pad * 2
  p:box({ x = x, y = y, w = w, h = h }, hex(0xe9f3ef), 8)
  p:box({ x = x, y = y, w = 8, h = h }, hex(0xe9f3ef), 0)
  p:box({ x = x, y = y, w = 3, h = h }, C.teal, 0)
  p:text(s, x + 13, y + pad, 13, { pivot = "nw", wrap = w - 23, color = hex(0x2f5d5b) })
  return y + h + (tight and 0 or 8)
end

-- The panel's card: notice board (wood header), bait shop (brown frame) or journal. `safe` is the
-- page's notch/home-bar inset in CSS px (lua/screen.lua); the scrim still covers the whole window,
-- the card and its close button stay inside the tappable area.
function M.card(W, H, kind, phone, safe)
  local sl, sr, st, sb = 0, 0, 0, 0
  if safe then sl, sr, st, sb = safe.left or 0, safe.right or 0, safe.top or 0, safe.bottom or 0 end
  local aw, ah = W - sl - sr, H - st - sb
  if kind == "fishmonger" then
    if phone then
      -- A sideways phone is 844-932 px wide, so the desktop card's 900 px is 66% of the window there but
      -- 97% here, and its awning's overhang was clipped by both screen edges. Cap the card at 1.3x the
      -- desktop share (0.66 x 1.3 = 0.857 of the width): the awning then hangs inside the margins, the
      -- four bait cards still fit a row, and the shop does not read as the whole screen.
      local w = math.floor(math.min(aw - 24, 820, aw * 0.857))
      return { x = math.floor(sl + (aw - w) / 2), y = math.floor(st + 8), w = w, h = math.floor(ah - 16) }
    end
    -- The mock's brown card, with room above it for the awning's scallops.
    local w = math.min(W - 24, 900)
    local over = math.max(12, w * 0.0467)
    local extra = (w + 2 * over) * 381 / 1968 * 0.73
    -- A short desktop card (the 720/768 shape) leaves only 6 px under its frame: the rest of the
    -- stage's height is the card grid's. The sideways phone's 576 px stage keeps the old margin (its
    -- panel is the approved phone result), so this only shortens the desktop card's foot gap.
    local margin = H <= 600 and 24 or 12
    local h = w >= 700 and math.min(572, H - extra - margin) or math.min(720, H - extra - margin)
    local total = h + extra
    return { x = math.floor((W - w) / 2), y = math.floor((H - total) / 2 + extra), w = w, h = h }
  elseif kind == "fishdex" then
    -- .pond-room-panel .pond-journal-card: width min(100%, 1100px), height from its content, capped by
    -- the window. A phone-sized journal keeps its design scale; wide ones grow part of the way (the web
    -- caps its type sizes), so the card is not a 560 px strip on a desktop (P2-1).
    local w = math.min(aw - 16, 1100)
    local h = phone and (ah - 16) or math.min(H - 24, 700)
    return { x = math.floor(sl + (aw - w) / 2), y = phone and math.floor(st + 8) or math.floor((H - h) / 2), w = w, h = h }
  end
  local w = phone and math.min(aw - 16, 560) or math.min(W - 16, 470)
  local h = phone and (ah - 16) or math.min(700, H - 24)
  return { x = math.floor(sl + (aw - w) / 2), y = phone and math.floor(st + 8) or math.floor((H - h) / 2), w = w, h = h }
end

-- The card chrome images are baked at 2x with 6 CSS px of the web's box-shadow around the card. The
-- shadow is cropped off and drawn separately (the baked strip stretches into a hard rectangle when
-- slice-9'd); slice borders are in image px, 12 px (6 CSS px) in from the baked edge.
M.CHROME = {
  notice = { anim = "card-notice", slice = { 60, 200, 60, 160 } },
  shop = { anim = "card-shop", slice = { 60, 200, 60, 160 } },
  journal = { anim = "card-journal", slice = { 60, 60, 60, 60 } },
}
-- .pond-room-panel-card box-shadow 0 22px 54px rgb(5 8 20 / 62%): the sheets' baked gaussian, at 3x,
-- laid behind the card and offset down. Two layers reach the web's depth without a hard edge.
local function card_shadow(p, c, dy)
  for _, layer in ipairs({ { spread = 70, dy = dy, px = 1 }, { spread = 58, dy = dy - 5, px = 0.8 } }) do
    p:image("panels", "card-shadow", { x = c.x - layer.spread, y = c.y - layer.spread + layer.dy,
      w = c.w + 2 * layer.spread, h = c.h + 2 * layer.spread },
      { slice = { 210, 210, 210, 210 }, art_scale = 3, color = hex(0x050814, layer.px) })
  end
end
local function chrome(p, c, which)
  card_shadow(p, c, 22)
  p:image("panels", M.CHROME[which].anim, { x = c.x, y = c.y, w = c.w, h = c.h }, { slice = M.CHROME[which].slice })
end

-- Bait / Tools as folder tabs (lua/folder_tabs.lua geometry, the Decorate drawer's look): the open tab is
-- cream and stands on the page, joined to it by a rim line that breaks under it; the other is darker and
-- dropped. panels.gui has no folder-tab atlas, so the pieces are drawn as boxes. `th` is a tab's height
-- above the rim; the tap target is at least 44 px tall, reaching down over the rim.
local function shop_tabs(p, m, x, y, tw, th, px, rim_x0, rim_x1)
  local cur = (m.shop and m.shop.tab) or "bait"
  local active = 1
  for i, t in ipairs(M.SHOP_TABS) do if t.id == cur then active = i end end
  local n = #M.SHOP_TABS
  local join, edge, page = Tabs.DEFAULTS.join, hex(0x4a2e22), hex(0xfff6e6)
  local tabs, rim_y = Tabs.row({ x = x, y = y, w = n * tw + (n - 1) * Tabs.DEFAULTS.gap, h = th + join }, n, active)
  for _, t in ipairs(tabs) do
    if not t.on then
      p:box({ x = t.r.x, y = t.r.y, w = t.r.w, h = t.body.h + 4 }, C.tab_off, 10, { border = 2, edge = C.tab_off_edge })
    end
  end
  p:box({ x = rim_x0, y = rim_y - 1, w = rim_x1 - rim_x0, h = 2 }, edge, 0)
  for _, t in ipairs(tabs) do
    if not t.on then
      p:box({ x = t.r.x - 2, y = rim_y + 1, w = t.r.w + 4, h = 6 }, page, 0)
    else
      p:box({ x = t.r.x, y = t.r.y, w = t.r.w, h = t.body.h + 6 }, page, 10, { border = 2, edge = edge })
      p:box({ x = t.r.x + 2, y = rim_y - 2, w = t.r.w - 4, h = 8 }, page, 0)
    end
    p:text(M.SHOP_TABS[t.i].label, t.body.x + t.body.w / 2, t.body.y + t.body.h / 2, px,
      { font = "ui", pivot = "c", color = t.on and C.ink or C.soft })
    p:hit("shop_tab", { x = t.hit.x, y = t.hit.y, w = t.hit.w, h = math.max(44, t.hit.h) }, M.SHOP_TABS[t.i].id)
  end
end

-- An "x" of two bars centred on cx, cy.
local function cross(p, cx, cy, size, color)
  for _, a in ipairs({ 45, -45 }) do
    p:image("fish", "white", { x = cx - size / 2, y = cy - 1.5, w = size, h = 3 }, { color = color, rotation = a })
  end
end

-- Marlow's face in the shop header: the otter rig's painted head, eyes, muzzle and shopkeeper hat,
-- baked into a full-bleed cream circle (assets/pond/marlow-face.png, pond_panels.atlas) that meets
-- the brown rim, so the photo fills the ring instead of floating inside it.
local function marlow_avatar(p, x, y, size)
  p:image("fish", "disc", { x = x - 2, y = y - 2, w = size + 4, h = size + 4 }, { color = hex(0x4a2e22) })
  p:image("fish", "disc", { x = x, y = y, w = size, h = size }, { color = hex(0xfff6e6) })
  p:image("panels", "marlow-face", { x = x, y = y, w = size, h = size })
end

-- Header and footer of the notice board and bait shop; returns the body's clip rect and content origin.
local function frame(p, m, c)
  local kind = m.kind
  local shop = kind == "fishmonger"
  local title = M.TITLES[kind]
  local close
  if m.phone then
    -- Physical-phone header: 44 px controls and a body that keeps the 390/430 px card whole.
    if kind == "trade" then
      chrome(p, c, "notice")
      p:text(M.TITLES.trade, c.x + 20, c.y + 24, 24, { font = "title", color = hex(0x6e3b1c) })
      close = { x = c.x + c.w - 16 - 44, y = c.y + 12, w = 44, h = 44 }
      p:box(close, hex(0xfff7e6), 22, { border = 2, edge = C.line, shadow = hex(0x50291d, 0.4), dy = 3 })
      p:box({ x = close.x + 9, y = close.y + 9, w = 26, h = 26 }, hex(0x5a3524), 13)
      cross(p, close.x + 22, close.y + 22, 16, C.cream)
      p:hit("close", close)
      local top = c.y + 74
      return { x = c.x + 12, y = top, w = c.w - 24, h = c.y + c.h - 14 - top }, c.x + 22, top + 8, c.w - 44
    end
    if shop then
      card_shadow(p, c, 14)
      local inset = 12
      p:box(c, hex(0x8a5a3b), 16, { border = 3, edge = hex(0x4a2e22) })
      local page = { x = c.x + inset, y = c.y + inset, w = c.w - 2 * inset, h = c.h - 2 * inset }
      p:box(page, hex(0xfff6e6), 12, { border = 3, edge = hex(0x4a2e22) })
      -- A 309/283 px phone leaves a 293/267 px card: the 52 px awning plus the title row took 146 px,
      -- more than half the card, and left the body 74-100 px (less than a card). Flatten the awning and
      -- put the title, close, tabs and stamp chip on the same rows so the body keeps 131-145 px.
      local short = c.h < 340
      local awning = short and 26 or 52
      p:image("fish", "bait-awning", { x = c.x + 6, y = c.y + 4, w = c.w - 12, h = awning })
      local left, right = c.x + 22, c.x + c.w - 22
      local title_y = c.y + (short and 46 or 78)
      p:text("MARLOW’S BAIT SHOP", left, title_y, short and 20 or 28, { font = "ui", color = hex(0x4a2c22) })
      close = { x = right - 44, y = c.y + (short and 8 or 14), w = 44, h = 44 }
      p:image("doboicons", "i_close", close)
      p:hit("close", close)
      -- Bait / Tools tabs, 44 px, under the title (same row as the stamp chip on a short card).
      local th, tw = 44, 106
      local tab_y = c.y + (short and 62 or 98)
      shop_tabs(p, m, left, tab_y, tw, th, 14, page.x + 3, page.x + page.w - 3)
      local stamps = m.pond and tonumber(m.pond.stamps) or 0
      local label = M.int(stamps) .. " stamps"
      local chip_h = 44
      local chip_w = p:width(label, 15) + chip_h * 1.5 + 18
      local chip = { x = right - chip_w, y = tab_y, w = chip_w, h = chip_h }
      p:image("dobo", "btn_rect_cream", chip)
      local sq = 20
      p:image("economy", "stamp", { x = chip.x + 10, y = chip.y + (chip_h * 0.86 - sq * 78 / 68) / 2, w = sq, h = sq * 78 / 68 })
      p:text(label, chip.x + 10 + sq + 8, chip.y + chip_h * 0.43, 15, { color = hex(0x4a2c22) })
      -- The tagline scrolls with the body (below): keeping it fixed here leaves the phone's body
      -- only 50-74 px tall, too short to show a card's price line and Buy button together.
      local top = c.y + (short and 106 or 146)
      local clip = { x = c.x + 16, y = top, w = c.w - 32, h = page.y + page.h - 14 - top }
      return clip, c.x + 24, top + 2, c.w - 48
    end
    chrome(p, c, "notice")
    p:text(title, c.x + 20, c.y + 25, 26, { font = "title", color = hex(0x6e3b1c) })
    close = { x = c.x + c.w - 16 - 44, y = c.y + 12, w = 44, h = 44 }
    p:box(close, hex(0xfff7e6), 22, { border = 2, edge = C.line, shadow = hex(0x50291d, 0.4), dy = 3 })
    p:box({ x = close.x + 9, y = close.y + 9, w = 26, h = 26 }, hex(0x5a3524), 13)
    cross(p, close.x + 22, close.y + 22, 16, C.cream)
    p:hit("close", close)
    local tw = (c.w - 32 - 8 * (#M.BOARD_TABS - 1)) / #M.BOARD_TABS
    for i, t in ipairs(M.BOARD_TABS) do
      local r = { x = c.x + 16 + (i - 1) * (tw + 8), y = c.y + 48, w = tw, h = 44 }
      local on = m.kind == t.kind
      p:box(r, on and C.teal or C.tab_off, 12, { border = 2, edge = on and C.line or C.tab_off_edge })
      if on then p:box({ x = r.x + 2, y = r.y + r.h - 5, w = r.w - 4, h = 3 }, C.teal_in, 1) end
      local lw = p:width(t.label, 13, "ui")
      local x0 = r.x + r.w / 2 - (lw + 32) / 2
      p:image("fish", "disc", { x = x0, y = r.y + 11, w = 22, h = 22 }, { color = on and C.cream or C.teal })
      p:image("panels", "icon-" .. t.icon, { x = x0 + 2, y = r.y + 13, w = 18, h = 18 }, { color = on and C.teal or C.cream })
      p:text(t.label, x0 + 32, r.y + r.h / 2, 13, { font = "ui", color = on and C.cream or C.ink })
      p:hit("tab", r, t.kind)
    end
    -- A 309/283 px phone's card is 272/246 px tall: the title row and the two 44 px tabs take 100 px,
    -- leaving 162/136 px for the board. Four px is enough clear air under the tabs, so a short card
    -- starts its body at 96 px (the tabs still end at 92).
    local top = c.y + (c.h < 300 and 96 or 100)
    -- The 44 px close is the way out; the web's redundant "Keep exploring" footer would cost the body
    -- 54 px (a whole bounty row), so on a sideways phone the scroll area runs to the card's foot.
    local foot = c.y + c.h - 10
    return { x = c.x + 8, y = top, w = c.w - 16, h = foot - top }, c.x + 18, top + 12, c.w - 36
  end
  if kind == "trade" then
    chrome(p, c, "notice")
    p:text(M.POND_NAME, c.x + 25, c.y + 19 + 6, 10, { font = "ui", color = hex(0x7a4520) })
    p:text(M.TITLES.trade, c.x + 25, c.y + 34 + 16, 26, { font = "title", color = hex(0x6e3b1c) })
    p:text(M.SUBTITLES.trade, c.x + 25, c.y + 65.6 + 9.1, 13, { color = hex(0x6a3d1f) })
    close = { x = c.x + c.w - 21 - 42, y = c.y + 30.4, w = 42, h = 42 }
    p:box(close, hex(0xfff7e6), 21, { border = 2, edge = C.line, shadow = hex(0x50291d, 0.4), dy = 3 })
    p:box({ x = close.x + 7, y = close.y + 7, w = 28, h = 28 }, hex(0x5a3524), 14)
    cross(p, close.x + 21, close.y + 21, 15, C.cream)
    p:hit("close", close)
    local top = c.y + 92
    return { x = c.x + 14, y = top, w = c.w - 28, h = c.y + c.h - 16 - top }, c.x + 26, top + 8, c.w - 52
  end
  if shop then
    -- The mock's card: a brown frame round a cream page, an awning hanging over its top edge, then the
    -- title, the visitor's live stamp balance, the close disc, Marlow's box and the Bait/Tools tabs.
    card_shadow(p, c, 22)
    local w = c.w
    local inset = math.max(12, 20 * w / 900)
    p:box(c, hex(0x8a5a3b), math.max(14, 22 * w / 900), { border = math.max(3, 4 * w / 900), edge = hex(0x4a2e22) })
    local page = { x = c.x + inset, y = c.y + inset, w = c.w - 2 * inset, h = c.h - 2 * inset }
    p:box(page, hex(0xfff6e6), math.max(10, 16 * w / 900), { border = 3, edge = hex(0x4a2e22) })
    -- The awning is drawn after the page so its scallops cover the page's top edge, as in the mock.
    local over = math.max(12, w * 0.0467)
    local aw = w + 2 * over
    local ah = aw * 381 / 1968
    p:image("fish", "bait-awning", { x = c.x - over, y = c.y - ah * 0.73, w = aw, h = ah })
    local wide = w >= 700
    -- A sideways phone's virtual screen is wide but only ~557-600 px tall: the desktop header would
    -- leave the body 166 px, less than one row of cards, so its bottom row (with Buy) fell under the
    -- clip. A compact wide header keeps the four-card row whole in short windows.
    local tight = wide and c.h < 430
    local left = c.x + (wide and 44 or 32)
    local right = c.x + c.w - (wide and 44 or 32)
    local title_px = wide and 40 or 26
    p:text("MARLOW’S BAIT SHOP", left, c.y + (wide and (tight and 70 or 76) or 38), title_px, { font = "ui", color = hex(0x4a2c22) })
    -- The close disc straddles the card's right edge, over the awning's last scallop.
    local cs = wide and 36 or 30
    local cx = c.x + c.w - 1
    local cy = c.y + (wide and 38 or 30)
    close = { x = cx - cs / 2, y = cy - cs / 2, w = cs, h = cs }
    p:image("doboicons", "i_close", close)
    p:hit("close", { x = close.x - 6, y = close.y - 6, w = cs + 12, h = cs + 12 })
    -- The balance chip: a pink stamp square and the visitor's live balance.
    local chip_px = wide and 18 or 13
    local chip_h = wide and 36 or 27
    local stamps = m.pond and tonumber(m.pond.stamps) or 0
    local label = M.int(stamps) .. " stamps"
    local chip_w = p:width(label, chip_px) + chip_h * 1.5 + 18
    local chip = { x = right - chip_w, y = c.y + (wide and (tight and 68 or 74) or 70) - chip_h / 2, w = chip_w, h = chip_h }
    p:image("dobo", "btn_rect_cream", chip)
    local sq = chip_h * 0.52
    p:image("economy", "stamp", { x = chip.x + chip_h * 0.22, y = chip.y + (chip_h * 0.86 - sq * 78 / 68) / 2, w = sq, h = sq * 78 / 68 })
    p:text(label, chip.x + chip_h * 0.22 + sq + 8, chip.y + chip_h * 0.43, chip_px, { color = hex(0x4a2c22) })
    -- The wide card has room for the tabs beside Marlow. Narrow cards keep the tabs under his box.
    local th = wide and 34 or 28
    local tw = wide and 92 or 74
    local tab_px = wide and 13 or 11
    local tab_w = 2 * tw + Tabs.DEFAULTS.gap
    local tab_x = right - tab_w
    -- Marlow's speech box.
    local sp_x = left
    local sp_w = right - left
    local sp_y = c.y + (wide and (tight and 100 or 112) or 108)
    -- A guest's invitation to join sits above Marlow's box (a member has no note).
    if not m.member then sp_y = note(p, M.GUEST_SHOP_LINE, sp_x, sp_y, sp_w, true) + 6 end
    if wide then sp_w = tab_x - sp_x - 12 end
    local sp_h = wide and (tight and 58 or 70) or 76
    p:image("dobo", "box_cream", { x = sp_x, y = sp_y, w = sp_w, h = sp_h })
    local av = wide and (tight and 38 or 52) or 34
    marlow_avatar(p, sp_x + (wide and 12 or 8), sp_y + (sp_h - av) / 2, av)
    local pad = wide and (tight and 58 or 84) or 48
    p:text("MARLOW", sp_x + pad, sp_y + (wide and (tight and 15 or 19) or 17), wide and 16 or 13, { font = "ui", color = hex(0x5f9e98) })
    p:text("Pick a bait! Each one helps you catch something different.", sp_x + pad, sp_y + (tight and 27 or 30),
      wide and 17 or 12.5, { pivot = "nw", wrap = sp_w - pad - 14, color = hex(0x4a2c22) })
    local ty = wide and (sp_y + sp_h - th) or (sp_y + sp_h + 8)
    local tx = wide and tab_x or left
    shop_tabs(p, m, tx, ty, tw, th, tab_px, wide and tx or (page.x + 3),
      wide and (tx + tab_w) or (page.x + page.w - 3))
    -- A short card (a 720 px desktop, a sideways phone's 576 px stage) gives the last 8 px of the
    -- speech gap back to the cards instead of squeezing them: their whole stack must fit or scroll.
    local body_room = (page.y + page.h) - (sp_y + sp_h)
    local top = wide and (sp_y + sp_h + (body_room >= 360 and 14 or 6)) or (ty + th + 10)
    -- The scroll body ends inside the page's 3 px bottom rule, so scrolled cards go behind the
    -- border instead of running over it to the brown frame.
    local clip = { x = c.x + inset, y = top, w = c.w - 2 * inset, h = page.y + page.h - 3 - top }
    return clip, c.x + (wide and 52 or 32), top, c.w - 2 * (wide and 52 or 32)
  end
  chrome(p, c, "notice")
  p:text(M.POND_NAME, c.x + 25, c.y + 19 + 6, 10, { font = "ui", color = hex(0x7a4520) })
  p:text(title, c.x + 25, c.y + 34 + 16, 26, { font = "title", color = hex(0x6e3b1c) })
  p:text(M.SUBTITLES[kind], c.x + 25, c.y + 65.6 + 9.1, 13, { color = hex(0x6a3d1f) })
  close = { x = c.x + c.w - 21 - 42, y = c.y + 30.4, w = 42, h = 42 }
  p:box(close, hex(0xfff7e6), 21, { border = 2, edge = C.line, shadow = hex(0x50291d, 0.4), dy = 3 })
  p:box({ x = close.x + 7, y = close.y + 7, w = 28, h = 28 }, hex(0x5a3524), 14)
  cross(p, close.x + 21, close.y + 21, 15, C.cream)
  p:hit("close", close)
  -- The board's tab strip: Top players.
  local tw = (c.w - 48 - 8 * (#M.BOARD_TABS - 1)) / #M.BOARD_TABS
  for i, t in ipairs(M.BOARD_TABS) do
    local r = { x = c.x + 24 + (i - 1) * (tw + 8), y = c.y + 109.8, w = tw, h = 44 }
    local on = m.kind == t.kind
    p:box(r, on and C.teal or C.tab_off, 12, { border = 2, edge = on and C.line or C.tab_off_edge })
    if on then p:box({ x = r.x + 2, y = r.y + r.h - 5, w = r.w - 4, h = 3 }, C.teal_in, 1) end
    local lw = p:width(t.label, 13, "ui")
    local x0 = r.x + r.w / 2 - (lw + 32) / 2
    p:image("fish", "disc", { x = x0, y = r.y + 11, w = 22, h = 22 }, { color = on and C.cream or C.teal })
    p:image("panels", "icon-" .. t.icon, { x = x0 + 2, y = r.y + 13, w = 18, h = 18 }, { color = on and C.teal or C.cream })
    p:text(t.label, x0 + 32, r.y + r.h / 2, 13, { font = "ui", color = on and C.cream or C.ink })
    p:hit("tab", r, t.kind)
  end
  local top = c.y + 153.8
  -- Footer: "Keep exploring", and the guest's sign-in.
  local foot = c.y + c.h - 78
  local bx, by = c.x + 24, foot + 12
  local lw = p:width("Keep exploring", 12, "ui")
  local br = { x = bx, y = by, w = lw + 24 + 18, h = 44 }
  p:box(br, hex(0xfcedd4), 22, { border = 2, edge = hex(0xb98a5e) })
  -- The web's left-arrow glyph: a shaft and the two strokes of its head.
  p:image("fish", "white", { x = bx + 13, y = by + 21.3, w = 11, h = 1.5 }, { color = C.ink })
  p:image("fish", "white", { x = bx + 12, y = by + 19.2, w = 5.5, h = 1.5 }, { color = C.ink, rotation = 40 })
  p:image("fish", "white", { x = bx + 12, y = by + 23.4, w = 5.5, h = 1.5 }, { color = C.ink, rotation = -40 })
  p:text("Keep exploring", bx + 30, by + 22, 12, { font = "ui", color = C.ink })
  p:hit("close", br)
  if m.ready and not m.member and m.account_ask ~= false then
    local label = "Sign in to save catches"
    local sw = p:width(label, 12)
    local sr = { x = c.x + c.w - 24 - sw - 4, y = by, w = sw + 4, h = 44 }
    p:text(label, sr.x + 2, by + 22, 12, { color = C.teal_in })
    p:box({ x = sr.x + 2, y = by + 22 + 8, w = sw, h = 1 }, C.teal_in, 0)
    p:hit("signin", sr)
  end
  local clip = { x = c.x + 8, y = top, w = c.w - 16, h = foot - top }
  return clip, c.x + 24, top + 14, c.w - 46
end

local PIN = { hex(0xe0564f), hex(0x4f8f8c), hex(0xf2c75b) }

function M.bounties(p, m, x, y, w)
  local b = m.bounties or {}
  local data = b.data
  local left = ((data and M.day_label(data.day) or "Today") .. " · three small goals"):upper()
  p:text(left, x, y + 8, 11, { color = hex(0x8a6249) })
  local reset = ("New bounties in " .. M.countdown(M.next_utc_midnight(m.now) - m.now, true)):upper()
  -- .pond-room-bounty-meta wraps (space-between): the countdown drops to its own line when both do not fit.
  if p:width(left, 11) + 4 + p:width(reset, 11) > w then
    p:text(reset, x, y + 8 + 22, 11, { color = hex(0x3b7270) })
    y = y + 22
  else
    p:text(reset, x + w, y + 8, 11, { color = hex(0x3b7270), pivot = "e" })
  end
  y = y + 30
  if b.status == "loading" then p:text("Reading today's notices…", x + w / 2, y + 20, 13, { pivot = "c", color = C.soft2 }); return y + 40 end
  if b.status == "guest" then
    local line = m.account_ask == false and "Guests can still fish the pond with the free worm."
      or "Sign in to take on today's bounties. Guests can still fish with the free worm."
    return note(p, line, x, y, w)
  end
  if b.status == "error" then
    p:text("The bounty board could not be fetched just now.", x + w / 2, y + 16, 13, { pivot = "c", color = C.soft2 })
    button(p, "retry", "Try again", { x = x + w / 2 - 50, y = y + 34, w = 100, h = phone and 44 or 40 }, "cream")
    return y + 84
  end
  y = notice_box(p, b.notice, x, y, w)
  if not data then return y end
  for i, bo in ipairs(data.bounties or {}) do
    local done, claimed = bo.done, bo.claimed
    local tall = done and not claimed
    local h = tall and 126.4 or 96
    local r = { x = x, y = y, w = w, h = h }
    -- Pinned slightly askew, alternately (rotate -0.6deg / 0.7deg), and a claimed card faded (opacity 0.76).
    p:begin_group(i % 2 == 0 and 0.7 or -0.6, r.x + r.w / 2, r.y + r.h / 2, claimed and 0.76 or 1)
    p:box(r, done and hex(0xf7fbf3) or hex(0xfffdf7), 4, { border = 2, edge = done and hex(0xb9d6b3) or hex(0xd8bd9b), shadow = hex(0x8b5641, 0.18), dy = 3 })
    p:image("fish", "disc", { x = r.x + r.w / 2 - 9, y = r.y - 9, w = 18, h = 18 }, { color = C.line })
    p:image("fish", "disc", { x = r.x + r.w / 2 - 7, y = r.y - 7, w = 14, h = 14 }, { color = PIN[(i - 1) % 3 + 1] })
    p:text(bo.text or "", r.x + 16, r.y + 30, 15, { color = C.ink })
    local rw = p:width(M.int(bo.reward or 0), 13) + 34
    local rr = { x = r.x + r.w - 17 - rw, y = r.y + 18, w = rw, h = 24.5 }
    p:box(rr, hex(0xfff3d6), 12, { border = 1, edge = hex(0xe2c48f) })
    p:image("economy", "stamp", { x = rr.x + 4, y = rr.y + 4, w = 14, h = 16 })
    p:text(M.int(bo.reward or 0), rr.x + 24, rr.y + 12.5, 13, { color = hex(0x6e4a1c) })
    local target = math.max(1, tonumber(bo.target) or 1)
    local progress = math.min(target, tonumber(bo.progress) or 0)
    local meter = { x = r.x + 16.5, y = r.y + 49, w = r.w - 33, h = 12 }
    p:box(meter, hex(0xf0dfc9), 6)
    local pct = math.min(100, round(progress / target * 100))
    -- .pond-room-meter.is-bounty: a green gradient along the filled part (bar-bounty.png, its ends slice-9'd).
    if pct > 0 then p:image("fish", "bar-bounty", { x = meter.x, y = meter.y, w = math.max(12, meter.w * pct / 100), h = 12 }, { slice = { 12, 0, 12, 0 } }) end
    local fy = r.y + 65
    p:text(M.int(progress) .. " / " .. M.int(target), r.x + 16.5, fy + (tall and 22 or 8), 11, { color = hex(0x8a6249) })
    if claimed then p:text("Claimed today", r.x + r.w - 17, fy + 8, 10.5 * 1.15, { color = hex(0x4f8a63), pivot = "e" })
    elseif done then
      local label = b.claiming == bo.id and "Claiming…" or "Claim"
      local cw = p:width(label, 12, "ui") + 28
      button(p, "claim", label, { x = r.x + r.w - 17 - cw, y = fy, w = cw, h = 44.6 }, "blue",
        { disabled = b.claiming ~= nil, data = bo.id })
    else p:text("In progress", r.x + r.w - 17, fy + 8, 10.5 * 1.15, { color = C.soft2, pivot = "e" }) end
    p:end_group()
    y = y + h + 10.3
  end
  return y
end

-- Metal coins for the top three (medal-*.png carry their gradient, lip and 1 px rim), cream past that.
local MEDAL = { "medal-gold", "medal-silver", "medal-bronze" }
local MEDAL_INK = { hex(0x5a3a12), hex(0x44505c), hex(0x55331a) }
local function medal(p, rank, x, y)
  p:image("fish", MEDAL[rank] or "medal-plain", { x = x - 1, y = y - 1, w = 26, h = 26 })
  -- font-weight 700: the number drawn twice, a third of a pixel apart.
  for _, dx in ipairs({ -0.17, 0.17 }) do
    p:text(tostring(rank), x + 12 + dx, y + 12, 11, { pivot = "c", color = MEDAL_INK[rank] or hex(0x6d402e) })
  end
end

function M.leaderboard(p, m, x, y, w, body)
  local L = m.board or {}
  local phone = m.phone
  -- On a 283/309 px phone the clip is 136/162 px, and the two 44 px tab rows plus the pinned "You" box
  -- left the records' rows a zero-height stencil. Tighten the gaps and put the You box at the end of
  -- the scroll instead of pinning it, so the rows are visible and everything stays reachable.
  local compact = phone and body.h < 200
  local bh = phone and 44 or 34
  if compact then
    -- A 283/309 px card leaves a 136/162 px body: the board's three filter pills and the two period
    -- pills in separate 44 px rows took 100 of it and left the rows a zero-height stencil. Both fit on
    -- one 44 px row at this body width (544 px), so the rows get 50 px back while every target stays 44.
    local bw = (w * 0.55 - 12) / 3
    for i, b in ipairs(M.BOARDS) do
      local on = L.board == b.id
      local r = { x = x + (i - 1) * (bw + 6), y = y, w = bw, h = bh }
      p:box(r, on and C.teal or C.tab_off, bh / 2, { border = 2, edge = on and C.line or C.tab_off_edge })
      p:text(b.label, r.x + r.w / 2, r.y + bh / 2, 11, { font = "ui", pivot = "c", color = on and C.cream or C.ink })
      p:hit("board", r, b.id)
    end
    local widths, total = {}, 0
    for i, pe in ipairs(M.PERIODS) do
      widths[i] = p:width(pe.label, 11, "ui") + 20
      total = total + widths[i] + (i > 1 and 6 or 0)
    end
    local px = x + w - total
    for i, pe in ipairs(M.PERIODS) do
      local on = L.period == pe.id
      local pw = widths[i]
      local r = { x = px, y = y, w = pw, h = bh }
      p:box(r, on and hex(0xfff3d6) or hex(0xf3e5d4), bh / 2, on and { border = 2, edge = C.line } or nil)
      p:text(pe.label, r.x + pw / 2, r.y + bh / 2, 11, { font = "ui", pivot = "c", color = on and C.ink or hex(0x8a5a42) })
      p:hit("period", r, pe.id)
      px = px + pw + 6
    end
    y = y + bh + 6
  else
    local bw = (w - 12) / 3
    for i, b in ipairs(M.BOARDS) do
      local on = L.board == b.id
      local r = { x = x + (i - 1) * (bw + 6), y = y, w = bw, h = bh }
      p:box(r, on and C.teal or C.tab_off, bh / 2, { border = 2, edge = on and C.line or C.tab_off_edge })
      p:text(b.label, r.x + r.w / 2, r.y + bh / 2, 12, { font = "ui", pivot = "c", color = on and C.cream or C.ink })
      p:hit("board", r, b.id)
    end
    y = y + bh + 10
    local px = x
    local ph = phone and 44 or 36
    for _, pe in ipairs(M.PERIODS) do
      local on = L.period == pe.id
      local pw = p:width(pe.label, 12, "ui") + 22
      local r = { x = px, y = y, w = pw, h = ph }
      p:box(r, on and hex(0xfff3d6) or hex(0xf3e5d4), ph / 2, on and { border = 2, edge = C.line } or nil)
      p:text(pe.label, r.x + pw / 2, r.y + ph / 2, 12, { font = "ui", pivot = "c", color = on and C.ink or hex(0x8a5a42) })
      p:hit("period", r, pe.id)
      px = px + pw + 6
    end
    y = y + ph + 8
  end
  local reset = L.period == "all" and "Every catch since the pond opened" or ("Resets Monday · " .. M.countdown(M.next_monday(m.now) - m.now))
  if not phone then p:text(reset, x, y + 6.5, 10.5 * 1.15, { color = C.soft2 }); y = y + 21 end

  local data = L.data
  local above = data and data.me and type(data.me.above) == "table" and data.me.above or {}
  local guest = m.account_ask == false and "Guests can fish the pond. The boards keep stamps for members."
    or "Sign in to join the leaderboard. Guests can fish the pond, but the boards keep stamps for members."
  -- .pond-room-board-scroll owns only the rows; .pond-room-board-you is its pinned sibling.
  local guest_h = p:height(guest, 11.5, "body", w - 23) + 18
  -- .pond-room-board-you is margin-top 4 + a 2 px dashed rule + 10 px padding above the box, and the
  -- body keeps 6 px below it; the box therefore ends 6 px clear of the footer's dashed line (P2-14).
  local pinned = not compact
  local pinned_h = not pinned and 0 or phone and (data and data.me and 50 or (data and (guest_h + 8) or 0)) or (data and data.me and (88 + 15 * #above) or data and (guest_h + 20) or 0)
  local rows_clip = { x = body.x, y = y, w = body.w, h = math.max(0, body.y + body.h - pinned_h - y) }
  p:scroll(rows_clip)
  local content = 0
  if L.status == "loading" then
    p:text("Hanging the board…", x + w / 2, y + 20, 13, { pivot = "c", color = C.soft2 })
    content = 40
  elseif L.status == "error" then
    p:text("The board could not be fetched just now.", x + w / 2, y + 16, 13, { pivot = "c", color = C.soft2 })
    button(p, "retry", "Try again", { x = x + w / 2 - 50, y = y + 34, w = 100, h = 40 }, "cream")
    content = 84
  elseif data then
    local rows = data.rows or {}
    if #rows == 0 then
      p:text("No catches on this board yet. The water is waiting.", x + w / 2, y + 20, 13, { pivot = "c", color = C.soft2, wrap = w })
      content = 50
    end
    for _, row in ipairs(rows) do
      local r = { x = x, y = y, w = w - 2, h = 51.8 }
      local first = row.rank == 1
      p:box(r, first and hex(0xfff3d6) or hex(0xffffff, 0.55), 10, { border = 1, edge = first and hex(0xe4c77f) or hex(0x8b5641, 0.12) })
      medal(p, row.rank, r.x + 7, r.y + 13.9)
      p:text(row.name or "", r.x + 39, r.y + 15.4, 14, { color = hex(0x6d402e) })
      if L.board ~= "haul" and row.species then
        p:image("fish", M.catch_art(row.species, row.variant), { x = r.x + 39, y = r.y + 25.8, w = 22, h = 19 }, { fit = true })
        p:text(M.catch(row.species, row.variant).name .. " · " .. M.size_cm(row.sizeCm), r.x + 67, r.y + 35.3, 9.5 * 1.15, { color = C.soft2 })
      end
      p:text(M.primary_value(L.board, row), r.x + r.w - 7, r.y + 25.9, 11, { pivot = "e", color = hex(0x6d402e) })
      y = y + 55.8
    end
    if #rows > 0 then content = y - rows_clip.y + 6 end
  end

  if pinned then p:fixed() end
  if data then
    y = pinned and (rows_clip.y + rows_clip.h + 2) or (y + 2)
    -- .pond-room-board-you border-top: 2px dashed rgb(139 86 65 / 25%).
    local at = 0
    while at < w - 0.01 do
      local len = math.min(6, w - at)
      p:box({ x = x + at, y = y, w = len, h = 2 }, hex(0x8b5641, 0.25), 0)
      at = at + 10
    end
    p.meta = p.meta or {}
    p.meta.board_divider = { x = x, y = y, w = w, h = 2 }
    p.meta.footer_y = body.y + body.h
    y = y + 12
    if data.me then
      local me = data.me
      local r = { x = x, y = y, w = w, h = 42 }
      p:box(r, hex(0xeef7f4), 12, { border = 2, edge = hex(0xa9cfc9) })
      p:text("YOU", r.x + 13, r.y + 21, 10 * 1.15, { color = hex(0x3b7270) })
      medal(p, me.rank, r.x + 44, r.y + 9)
      p:text(me.name or "", r.x + 78, r.y + 21, 14, { color = hex(0x6d402e) })
      p:text(M.primary_value(L.board, me), r.x + r.w - 9, r.y + 21, 11, { pivot = "e", color = hex(0x6d402e) })
      y = y + 48
      if not phone then
        for _, a in ipairs(above) do
          p:text("#" .. tostring(a.rank), x + 4, y + 6.5, 10 * 1.15, { color = C.soft2 })
          p:text(a.name or "", x + 48, y + 6.5, 10 * 1.15, { color = C.soft2 })
          p:text(M.primary_value(L.board, a), x + w - 4, y + 6.5, 10 * 1.15, { pivot = "e", color = C.soft2 })
          y = y + 15
        end
        p:text(M.pass_line(L.board, me), x + 2, y + 13.4, 11 * 1.1, { color = hex(0x7a4a34) })
      end
    else
      -- .pond-room-board-signin: a pink box with the web's light-pink rule down its left (border-left:
      -- 3px solid var(--pink-deep) = #f98aab).
      p:box({ x = x, y = y, w = w, h = guest_h }, hex(0xfff3f6), 8)
      p:box({ x = x, y = y, w = 3, h = guest_h }, hex(0xf98aab), 0)
      p:text(guest, x + 13, y + 9, 11.5, { pivot = "nw", wrap = w - 23, color = hex(0x8a4d5f) })
      p.meta = p.meta or {}
      p.meta.board_signin = { x = x, y = y, w = w, h = guest_h }
    end
  end
  if not pinned then content = y - rows_clip.y + 6 end
  return content, rows_clip
end

-- The bait shop's cards (the mock at 1366x768: four across; 2x2 on a phone).
local SHOP_TIER = { common = hex(0xfff8ea), uncommon = hex(0xdff0d4), rare = hex(0xd6ecf4), legendary = hex(0xfbe3a0) }

local function shop_card_base(p, r)
  p:image("dobo", "box_cream", r)
end

-- The soft sunburst and the bait art share a centre in the card's top third. The art's own pixel aspect
-- keeps worms long and cupcakes tall, as the mock's do.
local SHOP_ART = { ["bait-worm"] = 96 / 77, ["bait-shrimp"] = 80 / 96, ["bait-berry"] = 88 / 96,
  ["bait-cupcake"] = 66 / 96, ["bait-net"] = 160 / 101 }
local function shop_art(p, r, u, anim, ray)
  local cx, cy = r.x + r.w / 2, r.y + r.h / 2
  -- Keep the mock's 104 px art disc inside the icon row: on a narrow card the width caps it.
  local unit = math.min(u, r.w / 104, r.h / 104)
  local sb = 104 * unit
  p:image("fish", "bait-sunburst", { x = cx - sb / 2, y = cy - sb / 2, w = sb, h = sb }, { color = hex(ray, 0.8) })
  local bw, bh = 76 * unit, 64 * unit
  local aw, ah = bw, bw / SHOP_ART[anim]
  if ah > bh then ah, aw = bh, bh * SHOP_ART[anim] end
  p:image("fish", anim, { x = cx - aw / 2, y = cy - ah / 2, w = aw, h = ah })
end

-- The price line keeps its centred number words and puts the real stamp art to their left.
local function shop_price(p, cx, y, price, px)
  p:text(price, cx, y, px, { pivot = "c", color = hex(0x4a2c22) })
  if not price:find("stamps") then return end
  local tw = p:width(price, px)
  local ih = math.max(10, px * 0.95)
  local iw = ih * 68 / 78
  local gap = math.max(3, px * 0.28)
  p:image("economy", "stamp", { x = cx - tw / 2 - gap - iw, y = y - ih / 2, w = iw, h = ih })
end

-- The card's type scale and the clear space between its sections. A sideways phone draws the desktop
-- card inside a 576 px stage, so p.H identifies it: its uniform 14 layout px gap is 6.6-9 real CSS px
-- after the stage's shrink (the approved phone result). Desktops use the gaps the mock had before the
-- stack was measured (the name->BEST FOR gap was the widest at ~22 px, the price->Buy one the
-- tightest at ~1 px) or more, and a card taller than its content spreads the extra air evenly.
local function shop_metrics(p, u, compact)
  if compact then
    return { gap = 8, icon_h = 64, name_px = 16, best_px = 0, family_px = 11.5,
      bar_h = 20, pill_px = 11, pill_h = 20, price_px = 13.5, buy_px = 14, buy_h = 44,
      pad_top = 8, pad_bottom = 8, gaps = 6, art_u = 64 / 104 }
  end
  if p.H > 600 then
    -- icon->name, name->BEST FOR, BEST FOR->bar, bar->pill, pill->price, price->Buy.
    return { gap_list = { 8, 22, 8, 8, 8, 8 }, gaps = 6, icon_h = 104 * u,
      name_px = math.max(19, 22 * u), best_px = math.max(10, 12.5 * u),
      family_px = math.max(10.5, 13 * u), bar_h = math.max(18, 27 * u),
      pill_px = math.max(9.5, 11.5 * u), pill_h = math.max(18, 20 * u),
      price_px = math.max(13.5, 17.5 * u), buy_px = math.max(12, 16 * u),
      buy_h = math.max(30, 40 * u), pad_top = 3, pad_bottom = 6 }
  end
  return { gap = 14, icon_h = 104 * u,
    name_px = math.max(19, 22 * u), best_px = math.max(10, 12.5 * u),
    family_px = math.max(10.5, 13 * u), bar_h = math.max(18, 27 * u),
    pill_px = math.max(9.5, 11.5 * u), pill_h = math.max(18, 20 * u),
    price_px = math.max(13.5, 17.5 * u), buy_px = math.max(12, 16 * u),
    buy_h = math.max(30, 40 * u), pad_top = 6, pad_bottom = 10, gaps = 7 }
end

-- Measured heights of one card's sections, and the height a card needs so nothing shrinks into its
-- neighbour. The card is laid out from this need, never from the height it happens to have.
local function shop_card_heights(p, m, u, name, family, rarity, price, o)
  local note_px = o.compact and 12 or math.max(11, 14 * u)
  local name_h = p:height(name, m.name_px, "ui")
  local best_h = o.compact and 0 or p:height("Best for", m.best_px, "ui")
  local bar_h = math.max(m.bar_h, p:height(family, m.family_px, "ui") + 4)
  local pill_h = math.max(m.pill_h, p:height(rarity, m.pill_px, "ui") + 4)
  local price_h = p:height(price, m.price_px)
  local note_h = o.free and p:height("NEVER RUNS OUT!", note_px, "ui") or 0
  local bottom_h = math.max(m.buy_h, note_h)
  local gap_sum = 0
  if m.gap_list then
    for _, g in ipairs(m.gap_list) do gap_sum = gap_sum + g end
  else
    gap_sum = m.gaps * m.gap
  end
  local need = m.pad_top + m.icon_h + name_h + best_h + bar_h + pill_h + price_h + bottom_h
    + gap_sum + m.pad_bottom
  return { name = name_h, best = best_h, bar = bar_h, pill = pill_h, price = price_h,
    note = note_h, bottom = bottom_h, note_px = note_px, need = need }
end

local function shop_card_text(p, r, u, name, family, family_color, rarity, rarity_face, price, o)
  o = o or {}
  local compact = o.compact
  local m = shop_metrics(p, u, compact)
  local h = shop_card_heights(p, m, u, name, family, rarity, price, o)
  local extra = math.max(0, r.h - h.need)
  local spread = extra / m.gaps
  local gi = 0
  local function gap()
    gi = gi + 1
    return (m.gap_list and m.gap_list[gi] or m.gap) + spread
  end
  local cx = r.x + r.w / 2
  local parts = {}
  local y = r.y + m.pad_top
  parts.icon = { x = cx - m.icon_h / 2, y = y, w = m.icon_h, h = m.icon_h }
  y = y + m.icon_h + gap()
  parts.name = { x = r.x + 8, y = y, w = r.w - 16, h = h.name }
  p:text(name, cx, y + h.name / 2, m.name_px, { font = "ui", pivot = "c", color = hex(0x4a2c22) })
  y = y + h.name + gap()
  if not compact then
    parts.best = { x = r.x + 8, y = y, w = r.w - 16, h = h.best }
    p:text("Best for", cx, y + h.best / 2, m.best_px, { font = "ui", pivot = "c", color = hex(0x8a5a42) })
    y = y + h.best + gap()
  end
  parts.bar = { x = r.x + (compact and 12 or 16 * u), y = y, w = r.w - (compact and 24 or 32 * u), h = h.bar }
  p:box(parts.bar, hex(family_color), h.bar / 2)
  p:text(family, cx, y + h.bar / 2, m.family_px, { font = "ui", pivot = "c", color = C.cream })
  y = y + h.bar + gap()
  local rw = math.min(r.w - (compact and 24 or 40 * u),
    p:width(rarity, m.pill_px, "ui") + (compact and 20 or 24 * u))
  parts.rarity = { x = cx - rw / 2, y = y, w = rw, h = h.pill }
  p:box(parts.rarity, rarity_face, h.pill / 2, { border = 2, edge = hex(0x4a2e22) })
  p:text(rarity, cx, y + h.pill / 2, m.pill_px, { font = "ui", pivot = "c", color = hex(0x4a2c22) })
  y = y + h.pill + gap()
  parts.price = { x = r.x + 8, y = y, w = r.w - 16, h = h.price }
  shop_price(p, cx, y + h.price / 2, price, m.price_px)
  y = y + h.price + gap()
  if o.free then
    parts.note = { x = r.x + 8, y = y, w = r.w - 16, h = h.bottom }
    p:text("NEVER RUNS OUT!", cx, y + h.bottom / 2, h.note_px, { font = "ui", pivot = "c", color = hex(0x4b8f55) })
  else
    local bw = compact and math.min(130, r.w - 24) or math.min(108 * u, r.w - 32 * u)
    parts.button = { x = cx - bw / 2, y = y, w = bw, h = h.bottom }
  end
  -- The lab's card-box probes (test builds only; p.meta is otherwise unused).
  p.meta = p.meta or {}
  p.meta.cards = p.meta.cards or {}
  p.meta.cards[#p.meta.cards + 1] = { id = o.id or name,
    card = { x = r.x, y = r.y, w = r.w, h = r.h }, parts = parts, free = o.free and true or false, need = h.need }
  return parts
end

local function shop_buy_button(p, id, label, br, u, disabled, data, compact)
  button(p, id, label, br, "blue",
    { px = compact and 14 or math.max(12, 16 * u), disabled = disabled, data = data })
end

local function shop_bait_card(p, s, b, r, u, compact)
  shop_card_base(p, r)
  local parts = shop_card_text(p, r, u, b.name, b.family, b.family_color, b.rarity, SHOP_TIER[b.rarity],
    b.free and "Free" or ("%d for %d stamps"):format(b.pack, b.price),
    { id = b.id, free = b.free, compact = compact })
  shop_art(p, parts.icon, compact and (64 / 104) or u, b.art, b.ray)
  if b.free then
    -- The mock's green FREE tab: 74x28, straddling the card's top-right corner.
    local tw, th = compact and 52 or 74 * u, compact and 22 or 28 * u
    local tab = { x = r.x + r.w - tw + 4, y = r.y - th * 0.4, w = tw, h = th }
    parts.free_tab = tab
    p:box(tab, hex(0x5d9a46), th / 2, { border = 2, edge = hex(0x4a2e22) })
    p:text("Free", tab.x + tw / 2, tab.y + th / 2, compact and 12 or math.max(11, 14 * u), { font = "ui", pivot = "c", color = C.cream })
  else
    local busy = s.busy == b.id
    shop_buy_button(p, "bait", busy and "Buying…" or "Buy", parts.button, u, s.busy ~= nil or s.net_busy, b.id, compact)
  end
end

local function shop_net_card(p, s, st, r, u, compact)
  shop_card_base(p, r)
  local parts = shop_card_text(p, r, u, "Fishing net", "Tools", 0x38347a, "one-time", hex(0xfff8ea),
    M.int(M.NET_COST) .. " stamps", { id = "net", compact = compact })
  shop_art(p, parts.icon, compact and (64 / 104) or u, "bait-net", 0xc9d8f2)
  if st and st.ownsNet then
    p:text("OWNED", r.x + r.w / 2, parts.button.y + parts.button.h / 2, compact and 14 or math.max(13, 16 * u),
      { font = "ui", pivot = "c", color = hex(0x3f7a52) })
  else
    local busy = s.net_busy
    shop_buy_button(p, "net", busy and "Buying…" or "Buy", parts.button, u, s.busy ~= nil or s.net_busy, nil, compact)
  end
end

local function shop_cards(p, m, x, y, w, bottom, tab, compact)
  local s = m.shop or {}
  local st = m.pond
  -- `w` is the body inside the card's 52 px side padding. A sideways phone's capped card leaves 619
  -- px of body at 844 wide, so keep the mock's four across from 560 px (a 2x2 grid is taller still).
  local wide = w >= 560
  local cols = (tab == "bait" and wide) and 4 or 2
  local gap = wide and 18 or 10
  local cw = (w - (cols - 1) * gap) / cols
  local rows = tab == "bait" and math.ceil(#M.BAIT / cols) or 1
  -- Fill the body, keeping the mock's bottom padding (46 px under a 796 px-wide card body) plus
  -- 10 px of clear air under the buy row.
  local pad = 10 + (compact and 8 or (wide and (bottom - y) < 220 and 12 or math.max(10, math.min(46, w * 0.057))))
  -- The type scale follows the card's width, not its height: a short card must never squeeze its rows
  -- into each other. Cards that do not fit the body stay whole and the grid scrolls to them.
  local u = math.min(cw / 184, 1.05)
  -- Leave room above the first card for the FREE ribbon.
  local shift = tab == "bait" and ((compact and 22 or 28 * u) * 0.4 + 2) or 0
  local top = y + shift
  local avail = math.max(0, bottom - top - pad)
  local function need_for(name, family, rarity, price, o)
    return shop_card_heights(p, shop_metrics(p, u, compact), u, name, family, rarity, price, o).need
  end
  local need = 0
  if tab == "tools" then
    need = need_for("Fishing net", "Tools", "one-time", M.int(M.NET_COST) .. " stamps", { compact = compact })
  else
    for _, b in ipairs(M.BAIT) do
      need = math.max(need, need_for(b.name, b.family, b.rarity,
        b.free and "Free" or ("%d for %d stamps"):format(b.pack, b.price), { free = b.free, compact = compact }))
    end
  end
  local fill = (avail - (rows - 1) * gap) / rows
  local ch
  if tab == "tools" then
    ch = math.max(need, math.min(avail, wide and 310 or 240))
  else
    ch = math.max(need, fill)
  end
  if tab == "tools" then
    local r = { x = x + (w - cw) / 2, y = top, w = cw, h = ch }
    shop_net_card(p, s, st, r, u, compact)
    return top + ch
  end
  for i, b in ipairs(M.BAIT) do
    local col, row = (i - 1) % cols, math.floor((i - 1) / cols)
    local r = { x = x + col * (cw + gap), y = top + row * (ch + gap), w = cw, h = ch }
    shop_bait_card(p, s, b, r, u, compact)
  end
  return top + rows * ch + (rows - 1) * gap
end

-- The grid's scroll should end just past the cards, not in 6-12 px of dead space under a desktop
-- row that is already whole (the 1280x720 member panel used to scroll a few blank pixels). On a
-- sideways phone the approved 12 px tail is kept.
local function shop_tail(p, bottom, card_bottom)
  if p.H <= 600 or p.W < 560 then return card_bottom + 12 end
  return card_bottom + math.max(0, math.min(12, bottom - card_bottom - 6))
end

function M.shop_bait(p, m, x, y, w, bottom)
  local s = m.shop or {}
  if m.phone then
    if not m.member then y = note(p, M.GUEST_SHOP_LINE, x, y, w) end
    marlow_avatar(p, x, y - 2, 34)
    p:text("Pick a bait! Each one helps you catch something different.", x + 44, y + 2, 13,
      { pivot = "nw", wrap = w - 44, color = hex(0x4a2c22) })
    y = y + 36
  end
  y = notice_box(p, s.notice, x, y, w)
  return shop_tail(p, bottom, shop_cards(p, m, x, y, w, bottom, "bait", m.phone))
end

function M.shop_tools(p, m, x, y, w, bottom)
  local s = m.shop or {}
  if m.phone then
    if not m.member then y = note(p, M.GUEST_SHOP_LINE, x, y, w) end
    marlow_avatar(p, x, y - 2, 34)
    p:text("Pick a bait! Each one helps you catch something different.", x + 44, y + 2, 13,
      { pivot = "nw", wrap = w - 44, color = hex(0x4a2c22) })
    y = y + 36
  end
  y = notice_box(p, s.notice, x, y, w)
  -- The single Tools card scrolls to the same foot as a bait card: its card frame, bottom padding
  -- and Buy row all sit inside the scroll content at the shortest phone.
  return shop_tail(p, bottom, shop_cards(p, m, x, y, w, bottom, "tools", m.phone))
end

function M.fishmonger(p, m, x, y, w, bottom)
  if ((m.shop and m.shop.tab) or "bait") == "tools" then return M.shop_tools(p, m, x, y, w, bottom) end
  return M.shop_bait(p, m, x, y, w, bottom)
end

-- The journal card (FishdexPanel.tsx + FishJournal.tsx).
local PILL = { normal = hex(0xfff8ea), shiny = hex(0xd6ecf4), golden = hex(0xfbe3a0), moonlit = hex(0xdcd6f2), prismatic = hex(0xf9d6e4),
  common = hex(0xfff8ea), uncommon = hex(0xdff0d4), rare = hex(0xd6ecf4), legendary = hex(0xfbe3a0) }

function M.journal(p, m, c)
  -- The web's journal card is a 4 px dark-brown border on a brown sheet with a cream page inset 10
  -- (the shipped journal chrome art has a ~22 px transparent shadow, which made the drawn card look
  -- 30 px in from the window). Draw the same frame so its edges sit where the web's do.
  card_shadow(p, c, 18) -- .pond-journal-card box-shadow 0 18px 50px rgb(9 13 24 / 45%)
  p:box({ x = c.x, y = c.y, w = c.w, h = c.h }, hex(0x8c5a37), 22, { border = 4, edge = hex(0x542d1c) })
  p:box({ x = c.x + 10, y = c.y + 10, w = c.w - 20, h = c.h - 20 }, hex(0xfff6e5), 16, { border = 3, edge = hex(0x4a2e22) })
  -- The page scrolls: on a 309/283 px tall phone the five grades and four families are taller than
  -- the card. The frame stays fixed; the header and grid scroll under a stencil clip (Ops.paint),
  -- and the close button is drawn on the fixed layer at the end so it never scrolls away.
  local clip = { x = c.x + 10, y = c.y + 10, w = c.w - 20, h = c.h - 20 }
  p:scroll(clip)
  -- 374 (phone design) to 1040 (the web's 1100 card less its paper): the web's type stops growing at
  -- about 1.5x, and a short window takes less so the content still fits.
  local k = c.w <= 600 and c.w / 374 or math.max(1, math.min(1.55, c.w / 700, (p.H - 190) / 560))
  local phone = m.phone
  local d = m.dex or {}
  local entries = d.data and d.data.entries or {}
  local found = M.journal_found(entries)
  -- .pond-journal-head: desktop columns heading / progress / close; under 520 px the progress drops to
  -- a full-width second row, left aligned. Sizes from the web at 1920, 390 and 375.
  local wide = c.w > 600
  local pad = math.min(32, math.max(16, 0.03 * p.W))
  local x = c.x + 17 + pad
  local close_size = phone and 44 or math.min(56, math.max(40, 0.05 * p.W))
  local close_y = phone and (c.y + 12) or (c.y + (wide and 37 or 29))
  -- The close is drawn once, on the fixed layer at the end: a second copy here scrolled up with the
  -- header and showed as an extra x peeking out from behind the fixed one.
  local close = { x = c.x + c.w - 17 - pad - close_size, y = close_y, w = close_size, h = close_size }
  if phone then
    p:text(M.SIGN_NAME, x, c.y + 22, 11, { font = "title", color = hex(0x8a2048) })
    p:text("Fish journal", x, c.y + 46, 27, { font = "ui", color = C.ink2 })
  else
    p:text(M.SIGN_NAME, x, c.y + 29 + 9, wide and 18 or 13, { font = "title", color = hex(0x8a2048) })
    p:text("Fish journal", x, c.y + 62 + 12, wide and 36 or 24, { font = "ui", color = C.ink2 })
    p:text("Every fish you’ve collected so far", x, c.y + 88 + 8, wide and 17 or 13, { color = C.ink2 })
  end
  local progress_y = phone and (c.y + 70) or (c.y + (wide and 37 or 116))
  local progress_px = wide and 20 or 14
  local count = (d.status == "loading" and "…" or tostring(found)) .. " / " .. M.JOURNAL_SIZE .. " found"
  local bar_w, bar_h = wide and 200 or 160, wide and 20 or 16
  local progress_x = wide and (close.x - 48 - bar_w) or x
  p:text(count, wide and (progress_x + bar_w) or progress_x, progress_y, progress_px,
    { color = C.ink2, pivot = wide and "e" or nil })
  if not phone then
    local bar = { x = progress_x, y = progress_y + progress_px + 6, w = bar_w, h = bar_h }
    p:box(bar, hex(0xfffdf7), bar_h / 2, { border = 3, edge = hex(0x3d2f14) })
    if found > 0 then p:box({ x = bar.x + 3, y = bar.y + 3, w = math.max(10, (bar.w - 6) * found / M.JOURNAL_SIZE), h = bar.h - 6 }, hex(0x7bb64a), (bar.h - 6) / 2) end
  end
  -- The body between its two bands; the grid inside.
  local bx, bw = c.x + 30 * k, c.w - 60 * k
  local band_top = phone and (c.y + 78) or (c.y + 165)
  p:box({ x = bx, y = band_top, w = bw, h = 8 }, hex(0xd8b892), 0)
  local y = band_top + (phone and 10 or 18)
  if d.status == "guest" or d.status == "error" then
    -- .pond-journal-notice: 14 px body text, 8px 12px padding. A guest's line is one whole invitation.
    local rest = d.status == "guest" and M.GUEST_FISH_LOG or "The journal could not be fetched just now. Try again"
    local px, pad = 14, 12
    local full_w = bw - 2 * pad
    local h = p:height(rest, px, "body", full_w) + 16
    p:box({ x = bx, y = y, w = bw, h = h }, hex(0xf5ecdb), 10)
    p:text(rest, bx + pad, y + 8, px, { pivot = "nw", wrap = full_w, color = C.ink })
    if d.status == "guest" then p.meta = p.meta or {}; p.meta.journal_signin = { x = bx, y = y, w = bw, h = math.max(44, h) } end
    p:hit(d.status == "guest" and "signin" or "retry", { x = bx, y = y, w = bw, h = math.max(44, h) })
    y = y + h + 8
  end
  -- A tapped "???" cell (m.dex.hint = "species|variant") shows how to find that fish.
  local hint_key, hint_text = d.hint, nil
  if type(hint_key) == "string" then
    local hs, hv = hint_key:match("^([^|]+)|(.+)$")
    hint_text = hs and M.fish_hint(hs, hv)
  end
  if hint_text then
    local hpx, hpad = 14, 12
    local hh = p:height(hint_text, hpx, "body", bw - 2 * hpad - 24) + 16
    p:box({ x = bx, y = y, w = bw, h = hh }, hex(0xe9f3ef), 10, { border = 2, edge = C.teal })
    p:text("?", bx + hpad + 6, y + hh / 2, hpx + 4, { font = "ui", pivot = "c", color = C.teal })
    p:text(hint_text, bx + hpad + 24, y + 8, hpx, { pivot = "nw", wrap = bw - 2 * hpad - 24, color = C.ink })
    p.meta = p.meta or {}
    p.meta.fish_hint = { x = bx, y = y, w = bw, h = hh, text = hint_text }
    y = y + hh + 8
  end
  -- .pond-journal-grid: minmax(60px, 1.15fr) + five 1fr, gaps clamp(4, 1.4vw, 12); under 520 px the
  -- label track is minmax(48px, 1fr). The web's measured desktop label column is 177 px, phone 48.
  local gap = math.min(12, math.max(4, 0.014 * p.W))
  -- Web computed sizes: family clamp(10,1.8vw,18); column pill clamp(7,1.3vw,11); rarity pill
  -- clamp(6.5,1vw,9); cell name clamp(7,1.2vw,13); Today clamp(7,1vw,10).
  local family_px = math.min(18, math.max(10, 0.018 * p.W))
  local pill_px = math.min(11, math.max(7, 0.013 * p.W))
  local small_px = math.min(9, math.max(6.5, 0.01 * p.W))
  local stat_px = math.min(13, math.max(7, 0.012 * p.W))
  local special_px = math.min(10, math.max(7, 0.01 * p.W))
  local label_w, cw
  if wide then
    local unit = (bw - 5 * gap) / 6.15
    label_w = math.max(60, 1.15 * unit)
    cw = (bw - 5 * gap - label_w) / 5
  else
    label_w = 48
    cw = (bw - 5 * gap - label_w) / 5
  end
  -- .pond-journal-cell: aspect 1.75 on wide screens, 1 / 1.1 on phones.
  local ch = phone and math.max(34, math.min(58, (c.h - 220) / 4)) or (wide and cw / 1.75 or cw * 1.1)
  local pill_h = pill_px * 1.1 + 14
  for i, g in ipairs(M.GRADES) do
    local r = { x = bx + label_w + gap + (i - 1) * (cw + gap), y = y + 3.6, w = cw, h = pill_h }
    p:box(r, PILL[g.variant], pill_h / 2, { border = 3, edge = C.ink2 })
    p:text(g.label, r.x + r.w / 2, r.y + r.h / 2, pill_px, { font = "ui", pivot = "c", color = C.ink2, wrap = i == 5 and cw - 6 or nil })
  end
  y = y + pill_h + 3.6 + gap
  local special = m.special
  for _, f in ipairs(M.FAMILIES) do
    -- The family label + rarity pill are centred in the row, as the web's align-items:center does.
    local name_h = p:height(f.label:upper(), family_px, "ui", label_w - 4)
    local small_h = small_px * 1.1 + 10
    local fam_top = y + math.max(0, (ch - (name_h + 6 + small_h)) / 2)
    p:text(f.label, bx, fam_top, family_px, { font = "ui", pivot = "nw", wrap = label_w - 4, color = C.line })
    local pr = { x = bx, y = fam_top + name_h + 6,
      w = math.min(label_w, 120), h = small_h }
    p:box(pr, PILL[f.rarity], pr.h / 2, { border = 3, edge = C.ink2 })
    p:text(f.rarity, pr.x + pr.w / 2, pr.y + pr.h / 2, small_px, { font = "ui", pivot = "c", color = C.ink2 })
    for i, g in ipairs(M.GRADES) do
      local item = f.catches[i]
      local cell = entries[f.species] and entries[f.species][g.variant]
      local is_found = type(cell) == "table" and (tonumber(cell.count) or 0) > 0
      local is_special = special and special.species == f.species and special.variant == g.variant
      local r = { x = bx + label_w + gap + (i - 1) * (cw + gap), y = y, w = cw, h = ch }
      if is_special then p:box({ x = r.x - 3, y = r.y - 3, w = r.w + 6, h = r.h + 6 }, hex(0xf7b7cf), 10) end
      p:box(r, is_found and hex(0xfff9ec) or hex(0xf3ebdd), 7, { border = 2, edge = (hint_key == f.species .. "|" .. g.variant and not is_found) and C.teal or is_special and hex(0xc22252) or is_found and hex(0xdeb446) or hex(0xe6dccb) })
      local art = { x = r.x + 5, y = r.y + 6, w = r.w - 10, h = r.h - 22 }
      local tint = hex(0x000000, 0.22)
      if is_found then tint = nil elseif is_special then tint = hex(0xffffff, 0.75) end
      p:image("fish", "catch-" .. item[1], art, { fit = true, color = tint })
      p:text(is_found and item[2] or "???", r.x + r.w / 2, r.y + r.h - 9, stat_px, { pivot = "c", wrap = r.w - 4, color = C.ink2 })
      if not is_found and d.status ~= "loading" then p:hit("hint", r, f.species .. "|" .. g.variant) end
      if is_special then
        local sr = { x = r.x + r.w / 2 - 25, y = r.y - 7, w = 50, h = 14 }
        p:box(sr, hex(0xf7b7cf), 7, { border = 2, edge = hex(0x72202c) })
        p:image("fish", "emoji-star", { x = sr.x + 7, y = sr.y + 3.5, w = 7, h = 7 }, { color = hex(0x72202c) })
        p:text("Today", sr.x + 29, sr.y + 7, special_px, { font = "ui", pivot = "c", color = hex(0x72202c) })
      end
    end
    y = y + ch + gap
  end
  y = y + 6
  p:box({ x = bx, y = y, w = bw, h = 8 }, hex(0xd8b892), 0)
  local content
  if phone then
    -- The phone journal uses the 44 px close at the top instead of a second Back button: four families
    -- need the room, and the two ways out would say the same thing.
    content = y + 8 - clip.y + 4
  else
    local back = { x = bx + bw - 153.4, y = y + 18, w = 153.4, h = 48 }
    p:box(back, hex(0xf4b9d0), 24, { border = 4, edge = hex(0x512429) })
    p:text("Back to the pond", back.x + back.w / 2, back.y + 24, 13, { font = "ui", pivot = "c", color = hex(0x512429) })
    p:hit("close", back)
    content = back.y + back.h + 18 - c.y
  end
  -- The close is fixed over the scrolling page.
  p:fixed()
  p:box(close, hex(0xfff6e5), close_size / 2, { border = 3, edge = hex(0x432d20) })
  cross(p, close.x + close_size / 2, close.y + close_size / 2, 13, hex(0x432d20))
  p:hit("close", close)
  return { clip = clip, content = content }
end

-- The pond noticeboard (PondRules.tsx): the board art by the gate now carries today's catch, with
-- the way through to the bounties and pond records underneath. The rules live in Marlow's card.
local function notice_catch(p, r, special, s)
  p:box(r, hex(0xfff8ea, 0.96), 12 * s, { border = 2, edge = hex(0xd9bc96) })
  -- The board's own type: the title is Inspiratiq ("ui"), this heading Sniglet ("body"), as painted on the sign.
  p:text("CATCH OF THE DAY", r.x + r.w / 2, r.y + 9 * s, 13.5 * s, { font = "body", pivot = "c", color = hex(0x8a6249) })
  p:box({ x = r.x + 16 * s, y = r.y + 18 * s, w = r.w - 32 * s, h = 1.5 }, hex(0xd9bc96), 0)
  local inner_top, inner_h = r.y + 22 * s, r.h - 22 * s
  if type(special) ~= "table" then
    local line = M.special_line(nil)
    local hgt = p:height(line, 14 * s, "body", r.w - 32 * s)
    p:text(line, r.x + r.w / 2, inner_top + math.max(0, (inner_h - hgt) / 2), 14 * s,
      { pivot = "n", color = C.soft })
    return
  end
  local c = M.catch(special.species, special.variant)
  local grade = M.grade_label(special.variant) .. " · " .. M.family(special.species).label:lower()
  local name_px, line_px = 18 * s, 12.5 * s
  if r.w >= 600 then
    -- A sideways phone's framed page is wide: the fish and the words sit side by side, both large,
    -- as one centred group.
    local gap = 8 * s
    local art_h = math.min(inner_h, 70 * s)
    local art_w = art_h * 1.3
    local text_x = r.x + 16 * s + art_w + gap
    local text_w = r.w - 32 * s - art_w - gap
    local name_h = p:height(c.name, name_px, "ui", text_w)
    local grade_h = p:height(grade, line_px, "body", text_w)
    local prize_h = p:height(M.special_prize(special), line_px, "body", text_w)
    local text_h = name_h + 3 * s + grade_h + 3 * s + prize_h
    local ty = inner_top + math.max(0, (inner_h - text_h) / 2)
    p:image("fish", M.catch_art(special.species, special.variant),
      { x = r.x + 16 * s, y = inner_top + math.max(0, (inner_h - art_h) / 2), w = art_w, h = art_h }, { fit = true })
    p:text(c.name, text_x, ty, name_px, { font = "ui", pivot = "nw", color = hex(0x3f2c1e) })
    p:text(grade, text_x, ty + name_h + 3 * s, line_px, { pivot = "nw", color = hex(0x8a6249) })
    p:text(M.special_prize(special), text_x, ty + name_h + 3 * s + grade_h + 3 * s, line_px,
      { pivot = "nw", color = hex(0x72202c) })
    return
  end
  local text_w = r.w - 32 * s
  local name_h = p:height(c.name, name_px, "ui", text_w)
  local grade_h = p:height(grade, line_px, "body", text_w)
  local prize_h = p:height(M.special_prize(special), line_px, "body", text_w)
  local gaps = 6 * s + 3 * s + 3 * s
  local art_h = math.min(96 * s, math.max(18 * s, inner_h - (name_h + grade_h + prize_h + gaps)))
  local group_h = art_h + gaps + name_h + grade_h + prize_h
  local top = inner_top + math.max(0, (inner_h - group_h) / 2)
  local art_w = math.min(r.w - 32 * s, art_h * 1.4)
  p:image("fish", M.catch_art(special.species, special.variant),
    { x = r.x + (r.w - art_w) / 2, y = top, w = art_w, h = art_h }, { fit = true })
  p:text(c.name, r.x + r.w / 2, top + art_h + 6 * s, name_px,
    { font = "ui", pivot = "n", color = hex(0x3f2c1e) })
  p:text(grade, r.x + r.w / 2, top + art_h + 6 * s + name_h + 3 * s, line_px,
    { pivot = "n", color = hex(0x8a6249) })
  p:text(M.special_prize(special), r.x + r.w / 2,
    top + art_h + 6 * s + name_h + 3 * s + grade_h + 3 * s, line_px,
    { pivot = "n", color = hex(0x72202c) })
end

function M.rules(p, m)
  local W, H = p.W, p.H
  -- A sideways phone draws the pond's 1024x576 stage shrunk into the page, so a panel laid out at
  -- that stage size needs its type and controls scaled up to stay legible. m.phone and a short
  -- stage both take the framed-page layout, which has room for the larger scale.
  if m.phone or H < 600 then
    local k = (H >= 500 and H < 600) and 1.9 or 1.0
    local s = 1.15 * k
    local px = math.max(13, 13 * k)
    local w = math.min(W - 16, 900)
    local x, y = (W - w) / 2, 8
    local h = H - 16
    p:box({ x = x, y = y, w = w, h = h }, hex(0x8a5a3b), 18, { border = 3, edge = hex(0x4a2e22), shadow = hex(0x2b1a0f, 0.3), dy = 4 })
    p:box({ x = x + 10, y = y + 10, w = w - 20, h = h - 20 }, hex(0xfff6e6), 12, { border = 2, edge = hex(0x4a2e22) })
    local ix, iy, iw, ih = x + 10, y + 10, w - 20, h - 20
    p:text("POND NOTICE", ix + iw / 2, iy + 38 * k, 22 * k, { font = "ui", pivot = "c", color = hex(0x6b4530) })
    local by = iy + ih - 100 * k
    local top = iy + 58 * k
    notice_catch(p, { x = ix + 16, y = top, w = iw - 32, h = math.max(60, by - 8 - top) }, m.special, s)
    local bw = (iw - 32 - 8) / 2
    button(p, "journal", "Fish journal", { x = ix + 16, y = by, w = bw, h = 44 }, "cream", { px = px })
    button(p, "start", "Start fishing", { x = ix + 24 + bw, y = by, w = bw, h = 44 }, "pink", { px = px })
    local nw = math.min(iw - 32, p:width("Top players", px, "ui") + 36)
    local nr = { x = ix + (iw - nw) / 2, y = by + 52 * k, w = nw, h = 44 }
    p:box(nr, hex(0xfff3e9, 0.92), 22, { border = 2, edge = hex(0x8a5a42) })
    p:text("Top players", nr.x + nw / 2, nr.y + 22, px, { font = "ui", pivot = "c", color = hex(0x4b221e), underline = true })
    p:hit("tab", nr, "leaderboard")
    return
  end
  local aw = math.min(W - 24, 470)
  local s = aw / 366
  local ah = aw * 1266 / 1304
  local ax = (W - aw) / 2
  local ay = H - 41.8 - 44 - ah
  local pw = p:width(M.SIGN_NAME, 15, "title") + 96
  local pr = { x = 32, y = 28, w = pw, h = 51 }
  p:box(pr, hex(0xfbf2e1), 14, { border = 3, edge = hex(0x402e20) })
  p:text(M.SIGN_NAME, pr.x + pr.w / 2, pr.y + 25.5, 15, { font = "title", pivot = "c", color = hex(0x402e20) })
  p:image("panels", "rules-board", { x = ax, y = ay, w = aw, h = ah })
  p:hit("sign", { x = ax, y = ay, w = aw, h = ah })
  local bx, bw = ax + 28.9 * s, 304.5 * s
  p:text("POND NOTICE", bx + bw / 2, ay + 62 * s, 22.1 * s, { font = "ui", pivot = "c", color = hex(0x6b4530) })
  -- One centred, large Catch of the day card between the title and the buttons.
  local content_h = 200 * s
  local content_top = ay + 90 * s
  notice_catch(p, { x = bx, y = content_top, w = bw, h = content_h }, m.special, s)
  local by = ay + 313.2 * s
  button(p, "journal", "Fish journal", { x = ax + 49.4 * s, y = by, w = 109.3 * s, h = 30 * s }, "cream", { px = math.max(10, 9.85 * s) })
  button(p, "start", "Start fishing", { x = ax + 170.3 * s, y = by, w = 125.1 * s, h = 30 * s }, "pink", { px = math.max(10, 9.85 * s) })
  local nw = p:width("Top players", 12, "ui") + 28
  local nr = { x = W / 2 - nw / 2, y = ay + ah + 4, w = nw, h = 40 }
  p:box(nr, hex(0xfff3e9, 0.88), 20)
  p:text("Top players", W / 2, nr.y + 20, 12, { font = "ui", pivot = "c", color = hex(0x4b221e), underline = true })
  p:hit("tab", nr, "leaderboard")
end

function M.marlow_card(p, m, safe)
  local W, H = p.W, p.H
  local pages = M.marlow_pages()
  local card_state = m.card or {}
  local at = math.max(1, math.min(tonumber(card_state.page) or 1, #pages))
  local page = pages[at]
  local L = Talk.card_layout(W, H, page, function(text, px, width)
    local h = p:height(text, px, "body", width)
    return math.max(1, math.ceil(h / (px * 1.3)))
  end, {
    safe_top = safe and safe.top or 0,
    label_text = M.MARLOW_LABEL,
    exit_label = "EXIT CHAT",
    next_label = "NEXT >",
    done_label = "DONE",
  })
  local c = L.card
  card_shadow(p, c, 22)
  p:box(c, hex(0x8a5a3b), 26, { border = 3, edge = hex(0x4a2e22) })
  p:box({ x = c.x + 3, y = c.y + 3, w = c.w - 6, h = c.h - 6 }, hex(0xfff8ea), 24, { border = 3, edge = hex(0x4a2e22) })
  p:box(L.well, hex(0xf2dfc2), 14, { border = 2, edge = hex(0xc9a27b) })
  -- Marlow's round portrait overlapping the card's top-left, and his name on a ribbon beside it.
  local face = L.panel.h
  local fx, fy = L.panel.x + L.panel.w / 2, L.panel.y + L.panel.h / 2
  p:image("fish", "disc", { x = fx - face / 2 - 3, y = fy - face / 2 - 3, w = face + 6, h = face + 6 }, { color = hex(0x4a2e22) })
  p:image("fish", "disc", { x = fx - face / 2, y = fy - face / 2, w = face, h = face }, { color = hex(0xfff6e6) })
  p:image("panels", "marlow-face", { x = fx - face / 2, y = fy - face / 2, w = face, h = face })
  local tag = { x = L.label.x, y = L.label.y, w = math.min(L.label.w, p:width(L.label.text, L.label_font, "ui") + 36), h = L.label.h }
  p:box(tag, hex(0x5f9e98), tag.h / 2, { border = 2, edge = hex(0x4a2e22) })
  p:text(L.label.text, tag.x + tag.w / 2, tag.y + tag.h / 2, L.label_font, { font = "ui", pivot = "c", color = hex(0xffffff) })
  p.meta = p.meta or {}
  p.meta.card_paragraphs = {}
  for i, box in ipairs(L.paragraphs) do
    p:text(box.text, box.x, box.y, L.font_px, { pivot = "nw", wrap = box.w, color = hex(0x4a2e22),
      leading = L.line_px / L.font_px })
    p.meta.card_paragraphs[i] = p.ops[#p.ops]
  end
  -- The card swallows taps on itself (to finish the typing) before the buttons are registered, so a
  -- tap on a button still reaches that button: hit_at reads the list back to front.
  p:hit("card", c)
  local button_px = math.min(18, math.max(12, L.button_font * 0.9))
  button(p, "marlow_close", L.exit.label, L.exit, "pink", { px = button_px })
  if page.last then
    local close = { x = L.next.x, y = L.next.y, w = L.next.w, h = L.next.h }
    local shop = { x = L.next.x - L.next.w - 8, y = L.next.y, w = L.next.w, h = L.next.h }
    local shop_px = button_px
    while shop_px > 9 and p:width("VISIT BAIT SHOP", shop_px, "ui") > shop.w - 14 do shop_px = shop_px - 0.5 end
    button(p, "marlow_shop", "VISIT BAIT SHOP", shop, "blue", { px = shop_px })
    button(p, "marlow_close", "CLOSE", close, "pink", { px = button_px })
  else
    button(p, "marlow_next", L.next.label, L.next, "pink", { px = button_px })
  end
  p:text(("%d / %d"):format(at, #pages), L.text.x, L.next.y + L.next.h / 2, 10, { color = hex(0x8a6249) })
  return L
end

-- Wade's rows: art, name, count and the server's stamps per item; one Sell per row, then Sell all.
function M.trade(p, m, x, y, w, bottom)
  local trade = m.trade or {}
  local phone = m.phone
  if trade.notice then y = notice_box(p, { text = trade.notice, tone = trade.tone }, x, y, w) end
  local items = M.trade_rows(m.pond and m.pond.bucket, m.pond and m.pond.prices, m.pond and m.pond.fish)
  if #items == 0 then
    p:text(M.TRADE_EMPTY, x, y + 10, phone and 15 or 16, { pivot = "nw", wrap = w, color = C.ink })
    return y + 22 + p:height(M.TRADE_EMPTY, phone and 15 or 16, "body", w)
  end
  for _, it in ipairs(items) do
    local h = phone and 68 or 76
    local icon = phone and 40 or 46
    p:box({ x = x, y = y, w = w, h = h }, hex(0xfffbf2), 10, { border = 2, edge = hex(0xd9bc96) })
    p:image("fish", it.art, { x = x + 8, y = y + (h - icon) / 2, w = icon, h = icon }, it.fit and { fit = true } or nil)
    p:text(it.label, x + 16 + icon, y + h / 2 - 9, phone and 14 or 15, { color = C.ink2 })
    local each = M.int(it.price) .. (it.price == 1 and " stamp each" or " stamps each")
    local amount = it.tire and (m.tire_owned and (M.int(it.price) .. " stamps") or "Tire swing") or each
    p:text(("x%d · %s"):format(it.count, amount), x + 16 + icon, y + h / 2 + 10, phone and 11 or 12, { color = C.soft })
    local bw = phone and 82 or 92
    button(p, "trade_item", "Sell", { x = x + w - bw - 8, y = y + (h - 34) / 2, w = bw, h = 34 },
      "blue", { px = 12, data = it.id .. (it.variant and ("|" .. it.variant) or ""), disabled = trade.busy ~= nil })
    y = y + h + 8
  end
  local all = { x = x, y = y + 4, w = w, h = 44 }
  button(p, "trade_all", trade.busy and "Selling…" or "Sell all", all, "pink",
    { px = 13, disabled = trade.busy ~= nil })
  return all.y + all.h + 12
end

-- The whole panel for model m at W x H: { ops, hits, clip, content } (content: the scrolled height).
function M.layout(m, W, H, measure, safe)
  local p = M.painter(W, H, measure)
  p:box({ x = 0, y = 0, w = W, h = H }, m.kind == "rules" and hex(0x182216, 0.22) or C.scrim, 0)
  p:hit("scrim", { x = 0, y = 0, w = W, h = H })
  if m.kind == "rules" then M.rules(p, m); return { ops = p.ops, hits = p.hits, meta = p.meta } end
  if m.kind == "marlow" then
    local L = M.marlow_card(p, m, safe)
    return { ops = p.ops, hits = p.hits, meta = p.meta, card = L.card, content = L.card.h }
  end
  local st = safe and safe.top or 0
  local sb = safe and safe.bottom or 0
  local avail_h = H - st - sb
  if m.kind == "fishdex" then
    local c = M.card(W, H, "fishdex", m.phone, safe)
    local measured = M.journal(M.painter(W, H, measure), m, c)
    c.h = math.min(avail_h - 24, measured.content)
    c.y = math.floor(st + (avail_h - c.h) / 2)
    p:hit("card", c)
    local L = M.journal(p, m, c)
    -- Every size scrolls once the page outgrows its card (a short browser window clipped it otherwise).
    return { ops = p.ops, hits = p.hits, card = c, clip = L.clip, content = L.content, meta = p.meta }
  end
  if m.kind == "trade" then
    local c = M.card(W, H, m.kind, m.phone, safe)
    p:hit("card", c)
    local clip, x, y, w = frame(p, m, c)
    p:scroll(clip)
    local content = M.trade(p, m, x, y, w, clip.y + clip.h)
    p:fixed()
    return { ops = p.ops, hits = p.hits, clip = clip, content = content + 6 - clip.y, card = c, meta = p.meta }
  end
  local c = M.card(W, H, m.kind, m.phone, safe)
  p:hit("card", c)
  local clip, x, y, w = frame(p, m, c)
  if m.kind == "leaderboard" then
    local content, rows_clip = M.leaderboard(p, m, x, y, w, clip)
    return { ops = p.ops, hits = p.hits, clip = rows_clip, content = content, card = c, meta = p.meta }
  end
  p:scroll(clip)
  local bottom
  if m.kind == "bounties" then bottom = M.bounties(p, m, x, y, w)
  else bottom = M.fishmonger(p, m, x, y, w, clip.y + clip.h) end
  p:fixed()
  return { ops = p.ops, hits = p.hits, clip = clip, content = bottom + 6 - clip.y, card = c, meta = p.meta }
end

-- The hit under x, y (CSS px), scrolled hits offset by scroll and kept inside the clip; the last drawn wins.
function M.hit_at(L, x, y, scroll)
  for i = #L.hits, 1, -1 do
    local h = L.hits[i]
    local r = h.r
    local yy = h.layer == "scroll" and y + (scroll or 0) or y
    local in_clip = h.layer ~= "scroll" or (L.clip and x >= L.clip.x and x <= L.clip.x + L.clip.w and y >= L.clip.y and y <= L.clip.y + L.clip.h)
    if in_clip and x >= r.x and x <= r.x + r.w and yy >= r.y and yy <= r.y + r.h then return h end
  end
end

-- Which ripple "Start fishing" walks to: the free one nearest the visitor (PondPanels startFishing).
function M.nearest_free(spots, x, free)
  local best, gap
  for i, s in ipairs(spots) do
    if not free or free(i) then
      local g = math.abs(s.x - x)
      if not gap or g < gap then best, gap = i, g end
    end
  end
  return best
end

return M

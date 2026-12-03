-- The pond room's panels (pondroom PondPanels.tsx, panels/*.tsx, lib/pond-format.ts, lib/journal.ts), its
-- pearl purse (PondHud.tsx) and big-catch ticker (PondTicker.tsx): copy, formatting, rules, and a layout
-- that paints each panel as a list of draw ops (boxes, pictures, words, hit areas) in CSS pixels with y down,
-- measured from the web's DOM at 390x844 (tools/pond-room-web-shots.mjs). main/pond/panels.gui_script turns
-- the ops into GUI nodes; nothing here touches the engine, so test/pondpanels_test.lua runs it under LuaJIT.
local M = {}

M.POND_NAME = "Monets Lily Pond"
M.SIGN_NAME = "Monet’s Lily Pond"
M.SHOPKEEPER = "Marlow"

M.TITLES = { leaderboard = "Noticeboard", bounties = "Noticeboard", fishmonger = "Bait shop", fishdex = "Fish journal", rules = "Pond rules" }
M.SUBTITLES = {
  leaderboard = "The pond’s biggest and rarest catches",
  bounties = "A few small goals, rewarded with pearls",
  fishmonger = "A little bait, a little friendly advice",
  fishdex = "Every fish you’ve collected so far",
}
M.BOARD_TABS = { { kind = "bounties", label = "Today’s bounties", icon = "scroll" }, { kind = "leaderboard", label = "Pond records", icon = "trophy" } }
M.RULES = {
  { "Click the pond to throw your line in the water." },
  { "Watch the bobber. When it dips down, click fast!" },
  { "Keep the fish inside the green box to reel it in." },
  { "Every fish has 5 varieties, from Basic to Sashimi.", "Can you catch them all?" },
}
M.RULE_TOPS = { 95.9, 128.6, 161.2, 193.9 } -- the step numbers' tops on the 366 px sign
M.BOARDS = { { id = "biggest", label = "Biggest catch" }, { id = "haul", label = "Pearl haul" }, { id = "rarest", label = "Rarest catch" } }
M.PERIODS = { { id = "week", label = "This week" }, { id = "all", label = "All time" } }
M.SHOP_TABS = { { id = "bait", label = "Bait" }, { id = "exchange", label = "Pearl exchange" }, { id = "odds", label = "Fishing odds" } }
M.BAIT = {
  { id = "shrimp", name = "Shrimp", favours = "Shellfish love shrimp", pack = 5, price = 20 },
  { id = "berry", name = "Berry", favours = "Berries turn up sunken treasure", pack = 5, price = 20 },
  { id = "cupcake", name = "Cupcake", favours = "Deep sea creatures love cupcakes", pack = 3, price = 40 },
}
M.ODDS_BAIT = { { id = "worm", name = "Worm" }, { id = "shrimp", name = "Shrimp" }, { id = "berry", name = "Berry" }, { id = "cupcake", name = "Cupcake" } }
M.VARIANT_ODDS = {
  { id = "shiny", label = "Fine", odds = 40, full_moon = 40, multiplier = 2 },
  { id = "golden", label = "Premium", odds = 200, full_moon = 200, multiplier = 5 },
  { id = "moonlit", label = "Masterpiece", odds = 600, full_moon = 150, multiplier = 10 },
  { id = "prismatic", label = "Sashimi grade", odds = 2500, full_moon = 2500, multiplier = 25 },
}
M.TIERS = { "common", "uncommon", "rare", "legendary" }
M.NET_COST = 100
M.EXCHANGE_PEARLS = 10
M.EXCHANGE_DAILY = 20
M.WAGER_CAP = 200
M.PITY_SOFT, M.PITY_CERTAIN = 60, 120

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
    { "mp3-player", "Ipod" }, { "camera", "Digi-Cam" }, { "sunken-crown", "Sunken crown" }, { "treasure-chest", "Treasure chest" }, { "treasure-sashimi", "Golden sashimi" } } },
  { species = "blobfish", label = "Deep sea creatures", rarity = "legendary", catches = {
    { "anglerfish", "Anglerfish" }, { "deep-fine", "Lantern eel" }, { "blobfish", "Sir Blobfish" }, { "deep-masterpiece", "Abyssal muse" }, { "deep-sashimi", "Midnight sashimi" } } },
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
  if board == "haul" then return M.int(row.value) .. " pearls" end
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
  if board == "haul" then return ("%s %s to pass %s"):format(M.int(gap), gap == 1 and "pearl" or "pearls", next_row.name) end
  return ("%s %s to pass %s"):format(M.int(gap), gap == 1 and "point" or "points", next_row.name)
end

function M.bounty_ready(data)
  if type(data) ~= "table" or type(data.bounties) ~= "table" then return false end
  for _, b in ipairs(data.bounties) do if b.done and not b.claimed then return true end end
  return false
end

function M.claim_notice(ok, err, reward)
  if ok then return { tone = "ok", text = "Bounty claimed" .. (reward and (" — " .. M.int(reward) .. " pearls") or "") .. "." } end
  if err == "already_claimed" then return { tone = "warn", text = "That bounty was already claimed today." } end
  if err == "not_done" then return { tone = "warn", text = "That bounty is not finished yet." } end
  return { tone = "warn", text = "The bounty could not be claimed just now." }
end

-- Fishmonger ------------------------------------------------------------------------------------------

function M.bait_notice(ok, err, status, bait, pearls)
  if ok then return { tone = "ok", text = ("Bought %d %s%s for %s pearls."):format(bait.pack, bait.id, bait.pack == 1 and "" or "s", M.int(bait.price)) } end
  if status == 401 or err == "signed_out" then return { tone = "warn", text = "Sign in to buy bait. Guests fish with the free worm." } end
  if err == "insufficient" then
    return { tone = "warn", text = ("Not enough pearls — that pack costs %s and you have %s."):format(M.int(bait.price), M.int(pearls)) }
  end
  return { tone = "warn", text = "The fishmonger could not wrap that up just now." }
end

function M.net_notice(ok, err, status, pearls)
  if ok then return { tone = "ok", text = ("Bought the fishing net for %s pearls."):format(M.int(M.NET_COST)) } end
  if status == 401 or err == "signed_out" then return { tone = "warn", text = "Sign in to buy the fishing net." } end
  if status == 402 or err == "insufficient" then
    return { tone = "warn", text = ("Not enough pearls — the net costs %s and you have %s."):format(M.int(M.NET_COST), M.int(pearls)) }
  end
  if status == 409 or err == "owned" then return { tone = "ok", text = "You already own the fishing net.", owned = true } end
  return { tone = "warn", text = "The fishmonger could not find the net just now." }
end

-- The exchange's stepper limit: whole stamps the pearls buy, within what is left of today's allowance.
function M.exchange_max(pearls, remaining)
  local by_pearls = math.floor((pearls or 0) / M.EXCHANGE_PEARLS) * M.EXCHANGE_PEARLS
  return math.max(0, math.min(by_pearls, remaining * M.EXCHANGE_PEARLS))
end
function M.exchange_clamp(amount, max)
  local stepped = math.max(M.EXCHANGE_PEARLS, round(amount / M.EXCHANGE_PEARLS) * M.EXCHANGE_PEARLS)
  return math.min(stepped, math.max(M.EXCHANGE_PEARLS, max))
end
function M.exchange_notice(ok, err, status, granted, capped)
  if not ok then
    if status == 401 or err == "signed_out" then return { tone = "warn", text = "Sign in to exchange pearls for stamps." } end
    if err == "insufficient" then return { tone = "warn", text = "Not enough pearls for that many stamps." } end
    return { tone = "warn", text = "That exchange did not go through just now." }
  end
  if granted == 0 then return { tone = capped and "warn" or "ok", text = "The stamp allowance for today is used up. Pearls stay in the pond." } end
  return { tone = "ok", text = ("Exchanged %s pearls for %d stamp%s.%s"):format(M.int(granted * M.EXCHANGE_PEARLS), granted, granted == 1 and "" or "s",
    capped and " The daily stamp allowance is now used up." or "") }
end

function M.moon_line(moon, lucky)
  local s = moon == "full" and "The moon is full — Masterpieces are four times likelier today." or "The moon is not full today."
  if (lucky or 0) > 0 then s = s .. (" A lucky charm triples every grade chance for %d more cast%s."):format(lucky, lucky == 1 and "" or "s") end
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

-- A pill button: label in ui font, centred.
local function button(p, id, label, r, face, edge, ink, o)
  o = o or {}
  p:box(r, face, o.radius or r.h / 2, { border = o.border or 2, edge = edge, shadow = o.shadow, dy = 3 })
  p:text(label, r.x + r.w / 2, r.y + r.h / 2, o.px or 12, { font = "ui", color = ink, pivot = "c" })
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
local function note(p, s, x, y, w)
  local h = p:height(s, 13, "body", w - 23) + 16
  p:box({ x = x, y = y, w = w, h = h }, hex(0xe9f3ef), 8)
  p:box({ x = x, y = y, w = 8, h = h }, hex(0xe9f3ef), 0)
  p:box({ x = x, y = y, w = 3, h = h }, C.teal, 0)
  p:text(s, x + 13, y + 8, 13, { pivot = "nw", wrap = w - 23, color = hex(0x2f5d5b) })
  return y + h + 10
end

-- The panel's card: notice board (wood header), bait shop (brown frame) or journal.
function M.card(W, H, kind)
  if kind == "fishmonger" then
    local w, h = math.min(W - 16, 560), math.min(720, H - 24)
    return { x = math.floor((W - w) / 2), y = math.floor((H - h) / 2), w = w, h = h }
  elseif kind == "fishdex" then
    -- .pond-room-panel .pond-journal-card: width min(100%, 1100px), height from its content, capped by
    -- the window. A phone-sized journal keeps its design scale; wide ones grow part of the way (the web
    -- caps its type sizes), so the card is not a 560 px strip on a desktop (P2-1).
    local w = math.min(W - 16, 1100)
    local h = math.min(H - 24, 700)
    return { x = math.floor((W - w) / 2), y = math.floor((H - h) / 2), w = w, h = h }
  end
  local w, h = math.min(W - 16, 470), math.min(700, H - 24)
  return { x = math.floor((W - w) / 2), y = math.floor((H - h) / 2), w = w, h = h }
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

-- An "x" of two bars centred on cx, cy.
local function cross(p, cx, cy, size, color)
  for _, a in ipairs({ 45, -45 }) do
    p:image("fish", "white", { x = cx - size / 2, y = cy - 1.5, w = size, h = 3 }, { color = color, rotation = a })
  end
end

-- Header and footer of the notice board and bait shop; returns the body's clip rect and content origin.
local function frame(p, m, c)
  local kind = m.kind
  local shop = kind == "fishmonger"
  local title = M.TITLES[kind]
  chrome(p, c, shop and "shop" or "notice")
  local close
  if shop then
    p:text(M.POND_NAME, c.x + 20, c.y + 20 + 8.4, 14, { font = "title", color = hex(0x8a2048) })
    p:text(title, c.x + 20, c.y + 39.8 + 12, 24, { font = "ui", color = C.ink2 })
    p:text(M.SUBTITLES[kind], c.x + 20, c.y + 66.8 + 9.1, 13, { color = C.ink2 })
    -- .is-fishmonger .pond-room-panel-close: a cream button ringed in dark brown round the carved disc and
    -- its white cross, and the focus ring the panel opens with (closeRef.focus, outline 3px #662f14 at 2px).
    close = { x = c.x + c.w - 20 - 44, y = c.y + 30.5, w = 44, h = 44 }
    p:image("fish", "ring", { x = close.x - 5, y = close.y - 5, w = 54, h = 54 }, { color = hex(0x662f14) })
    p:box(close, hex(0xfff6e5), 22, { border = 3, edge = hex(0x432d20) })
    p:box({ x = close.x + 10, y = close.y + 10, w = 24, h = 24 }, hex(0x6e3b1c), 12)
    cross(p, close.x + 22, close.y + 22, 12, hex(0xffffff))
  else
    p:text(M.POND_NAME, c.x + 25, c.y + 19 + 6, 10, { font = "ui", color = hex(0x7a4520) })
    p:text(title, c.x + 25, c.y + 34 + 16, 26, { font = "title", color = hex(0x6e3b1c) })
    p:text(M.SUBTITLES[kind], c.x + 25, c.y + 65.6 + 9.1, 13, { color = hex(0x6a3d1f) })
    close = { x = c.x + c.w - 21 - 42, y = c.y + 30.4, w = 42, h = 42 }
    p:box(close, hex(0xfff7e6), 21, { border = 2, edge = C.line, shadow = hex(0x50291d, 0.4), dy = 3 })
    p:box({ x = close.x + 7, y = close.y + 7, w = 28, h = 28 }, hex(0x5a3524), 14)
    cross(p, close.x + 21, close.y + 21, 15, C.cream)
  end
  p:hit("close", close)
  local top = c.y + (shop and 101 or 95.8)
  if not shop then
    -- The board's tabs: Today's bounties / Pond records.
    local tw = (c.w - 48 - 8) / 2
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
    top = c.y + 153.8
  end
  -- Footer: "Keep exploring", and the guest's sign-in.
  local foot = c.y + c.h - (shop and 88 or 78)
  local bx, by = c.x + (shop and 26 or 24), foot + (shop and 18 or 12)
  local lw = p:width("Keep exploring", 12, "ui")
  local br = { x = bx, y = by, w = lw + 24 + 18, h = 44 }
  p:box(br, shop and hex(0xfff6e5) or hex(0xfcedd4), 22, { border = 2, edge = hex(0xb98a5e) })
  -- The web's left-arrow glyph: a shaft and the two strokes of its head.
  p:image("fish", "white", { x = bx + 13, y = by + 21.3, w = 11, h = 1.5 }, { color = C.ink })
  p:image("fish", "white", { x = bx + 12, y = by + 19.2, w = 5.5, h = 1.5 }, { color = C.ink, rotation = 40 })
  p:image("fish", "white", { x = bx + 12, y = by + 23.4, w = 5.5, h = 1.5 }, { color = C.ink, rotation = -40 })
  p:text("Keep exploring", bx + 30, by + 22, 12, { font = "ui", color = C.ink })
  p:hit("close", br)
  if m.ready and not m.member then
    -- .pond-room-signin: an underlined teal text link, not a button.
    local label = "Sign in to save catches"
    local sw = p:width(label, 12)
    local sr = { x = c.x + c.w - (shop and 26 or 24) - sw - 4, y = by, w = sw + 4, h = 44 }
    p:text(label, sr.x + 2, by + 22, 12, { color = C.teal_in })
    p:box({ x = sr.x + 2, y = by + 22 + 8, w = sw, h = 1 }, C.teal_in, 0)
    p:hit("signin", sr)
  end
  local clip = { x = c.x + 8, y = top, w = c.w - 16, h = foot - top }
  return clip, c.x + (shop and 20 or 24), top + (shop and 9 or 14), c.w - (shop and 40 or 46)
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
  if b.status == "guest" then return note(p, "Sign in to take on today's bounties. Guests can still fish with the free worm.", x, y, w) end
  if b.status == "error" then
    p:text("The bounty board could not be fetched just now.", x + w / 2, y + 16, 13, { pivot = "c", color = C.soft2 })
    button(p, "retry", "Try again", { x = x + w / 2 - 50, y = y + 34, w = 100, h = 40 }, nil, hex(0xb98a5e), C.ink)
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
    p:image("fish", "pearl-ui", { x = rr.x + 5, y = rr.y + 4.5, w = 15, h = 15 })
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
      button(p, "claim", label, { x = r.x + r.w - 17 - cw, y = fy, w = cw, h = 44.6 }, C.teal, C.line, C.cream,
        { shadow = hex(0x50291d, 0.45), disabled = b.claiming ~= nil, data = bo.id })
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
  local bw = (w - 12) / 3
  for i, b in ipairs(M.BOARDS) do
    local on = L.board == b.id
    local r = { x = x + (i - 1) * (bw + 6), y = y, w = bw, h = 34 }
    p:box(r, on and C.teal or C.tab_off, 17, { border = 2, edge = on and C.line or C.tab_off_edge })
    p:text(b.label, r.x + r.w / 2, r.y + 17, 12, { font = "ui", pivot = "c", color = on and C.cream or C.ink })
    p:hit("board", r, b.id)
  end
  y = y + 44
  local px = x
  for _, pe in ipairs(M.PERIODS) do
    local on = L.period == pe.id
    local pw = p:width(pe.label, 12, "ui") + 22
    local r = { x = px, y = y, w = pw, h = 36 }
    p:box(r, on and hex(0xfff3d6) or hex(0xf3e5d4), 18, on and { border = 2, edge = C.line } or nil)
    p:text(pe.label, r.x + pw / 2, r.y + 18, 12, { font = "ui", pivot = "c", color = on and C.ink or hex(0x8a5a42) })
    p:hit("period", r, pe.id)
    px = px + pw + 6
  end
  y = y + 42
  local reset = L.period == "all" and "Every catch since the pond opened" or ("Resets Monday · " .. M.countdown(M.next_monday(m.now) - m.now))
  p:text(reset, x, y + 6.5, 10.5 * 1.15, { color = C.soft2 })
  y = y + 21

  local data = L.data
  local above = data and data.me and type(data.me.above) == "table" and data.me.above or {}
  local guest = "Sign in to join the leaderboard. Guests can fish the pond, but the boards keep pearls for members."
  -- .pond-room-board-scroll owns only the rows; .pond-room-board-you is its pinned sibling.
  local guest_h = p:height(guest, 11.5, "body", w - 23) + 18
  -- .pond-room-board-you is margin-top 4 + a 2 px dashed rule + 10 px padding above the box, and the
  -- body keeps 6 px below it; the box therefore ends 6 px clear of the footer's dashed line (P2-14).
  local pinned_h = data and data.me and (88 + 15 * #above) or data and (guest_h + 20) or 0
  local rows_clip = { x = body.x, y = y, w = body.w, h = math.max(0, body.y + body.h - pinned_h - y) }
  p:scroll(rows_clip)
  local content = 0
  if L.status == "loading" then
    p:text("Hanging the board…", x + w / 2, y + 20, 13, { pivot = "c", color = C.soft2 })
    content = 40
  elseif L.status == "error" then
    p:text("The board could not be fetched just now.", x + w / 2, y + 16, 13, { pivot = "c", color = C.soft2 })
    button(p, "retry", "Try again", { x = x + w / 2 - 50, y = y + 34, w = 100, h = 40 }, nil, hex(0xb98a5e), C.ink)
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

  p:fixed()
  if data then
    y = rows_clip.y + rows_clip.h + 2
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
      for _, a in ipairs(above) do
        p:text("#" .. tostring(a.rank), x + 4, y + 6.5, 10 * 1.15, { color = C.soft2 })
        p:text(a.name or "", x + 48, y + 6.5, 10 * 1.15, { color = C.soft2 })
        p:text(M.primary_value(L.board, a), x + w - 4, y + 6.5, 10 * 1.15, { pivot = "e", color = C.soft2 })
        y = y + 15
      end
      p:text(M.pass_line(L.board, me), x + 2, y + 13.4, 11 * 1.1, { color = hex(0x7a4a34) })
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
  return content, rows_clip
end

-- The bait shop's three tabs.
local function shop_item(p, x, y, w, o)
  local text_w = w - 57 - (o.right_w or 0) - 22
  local fh = p:height(o.favours, 12, "body", text_w)
  local mh = p:height(o.meta, 11, "body", text_w)
  local h = math.max(38, 18 + 4 + fh + 3 + mh) + 22
  local r = { x = x, y = y, w = w, h = h }
  p:box(r, o.free and hex(0xf4fbf3) or hex(0xfffdf7), 12, { border = 3, edge = o.free and hex(0xa9cfb2) or hex(0xd8b892), shadow = hex(0x4a2e22, 0.12), dy = 3 })
  local er = { x = x + 11, y = y + h / 2 - 19, w = 38, h = 38 }
  p:box(er, hex(0xf5ecdb), 12, { border = 2, edge = hex(0xd8b892) })
  p:image(o.texture or "fish", o.icon, { x = er.x + 6, y = er.y + 6, w = 26, h = 26 }, { fit = true })
  p:text(o.name, x + 57, y + 11 + 9, 18, { font = "ui", color = C.ink2 })
  p:text(o.favours, x + 57, y + 33, 12, { pivot = "nw", wrap = text_w, color = hex(0x6a3d1f) })
  if o.meta_parts then
    p:rich(o.meta_parts, x + 57, y + 36 + fh + 11 * 0.6, 11, { color = hex(0x8a5a42) })
  else
    p:text(o.meta, x + 57, y + 36 + fh, 11, { pivot = "nw", wrap = text_w, color = hex(0x8a5a42) })
  end
  return r
end

function M.shop_bait(p, m, x, y, w)
  local s = m.shop or {}
  local st = m.pond
  local pearls = st and st.pearls or 0
  if not m.member then y = note(p, "Sign in to buy bait and the fishing net, and keep your pearls between visits.", x, y, w) end
  y = notice_box(p, s.notice, x, y, w)
  -- The worm's row is a card like the rest; its badge a dashed green pill (free-pill.png).
  local r = shop_item(p, x, y, w, { name = "Worm", favours = "Any fish might bite", meta = "Always free · never runs out", icon = "emoji-worm", right_w = 55 })
  p:image("fish", "free-pill", { x = r.x + r.w - 11 - 55, y = r.y + r.h / 2 - 16, w = 55, h = 32 })
  p:text("Free", r.x + r.w - 11 - 27.5, r.y + r.h / 2, 13, { pivot = "c", color = hex(0x3f7a52) })
  y = y + r.h + 10
  local owned_net = st and st.ownsNet
  local net_short = m.member and st ~= nil and pearls < M.NET_COST
  r = shop_item(p, x, y, w, { name = "Fishing net", favours = "Scoop the small fish that swim along the bank",
    meta = ("One-time buy · %s pearls · %s"):format(M.int(M.NET_COST), owned_net and "Owned" or "A gentler way to fish"), icon = "fish-net", right_w = 74 })
  local function buy_button(id, label, rr, disabled, data)
    button(p, id, label, rr, disabled and hex(0xf3e0e6) or C.pink, disabled and hex(0x4a2e22, 0.45) or C.ink2, disabled and hex(0x4a2e22, 0.55) or C.ink2,
      { shadow = not disabled and hex(0x4a2e22, 0.2) or nil, disabled = disabled, data = data })
  end
  if owned_net then
    p:text("Owned", r.x + r.w - 11 - 37, r.y + r.h / 2, 13, { pivot = "c", color = hex(0x3f7a52) })
  else
    local label = s.net_busy and "Buying…" or net_short and ("Need " .. M.int(M.NET_COST - pearls) .. " more") or "Buy"
    local bw = math.max(74, p:width(label, 12, "ui") + 26)
    -- A guest's Buy stays live, as the web's: the shop answers that it needs a sign-in.
    buy_button("net", label, { x = r.x + r.w - 11 - bw, y = r.y + r.h / 2 - 22, w = bw, h = 44 }, s.net_busy or s.busy ~= nil or net_short)
  end
  y = y + r.h + 10
  for _, b in ipairs(M.BAIT) do
    local owned = st and st.bait and tonumber(st.bait[b.id]) or 0
    local short = m.member and st ~= nil and pearls < b.price
    r = shop_item(p, x, y, w, { name = b.name, favours = b.favours, meta = ("Pack of %d · %s pearls · %d owned"):format(b.pack, M.int(b.price), owned),
      meta_parts = { ("Pack of %d · %s pearls · "):format(b.pack, M.int(b.price)), { tostring(owned) }, " owned" },
      icon = "emoji-" .. b.id, right_w = 74 })
    local label = s.busy == b.id and "Buying…" or short and ("Need " .. M.int(b.price - pearls) .. " more") or "Buy"
    local bw = math.max(74, p:width(label, 12, "ui") + 26)
    buy_button("bait", label, { x = r.x + r.w - 11 - bw, y = r.y + r.h / 2 - 22, w = bw, h = 44 }, s.busy ~= nil or s.net_busy or short, b.id)
    y = y + r.h + 10
  end
  local fp = "Packs go straight into your bait tin. Pearls come from catches, never from the shop."
  p:text(fp, x, y, 11, { pivot = "nw", wrap = w, color = C.soft2 })
  return y + p:height(fp, 11, "body", w) + 8
end

function M.shop_exchange(p, m, x, y, w)
  local e = (m.shop or {}).ex or {}
  local pearls = m.pond and m.pond.pearls or 0
  local max = M.exchange_max(pearls, e.remaining or M.EXCHANGE_DAILY)
  local amount = e.amount or M.EXCHANGE_PEARLS
  local stamps = math.floor(amount / M.EXCHANGE_PEARLS)
  -- .pond-room-exchange-head: a dashed pill with the rate alone, centred.
  local head = { x = x, y = y, w = w, h = 40 }
  p:box(head, hex(0xfff9ef), 12, { border = 2, edge = hex(0xd9b99c), dashed = true })
  p:text("10 pearls → 1 stamp", x + w / 2, y + 20, 14, { font = "ui", pivot = "c", color = hex(0x6e3b1c) })
  y = y + 50
  p:rich({ "Pond pearls ", { M.int(pearls) }, " · Museum wallet ", { M.int(m.wallet_balance or 0) }, " stamps" }, x + w / 2, y + 7.7, 11,
    { pivot = "c", color = hex(0x8a5a42) })
  y = y + 25.4
  if not m.member then y = note(p, "Sign in to turn pond pearls into museum stamps.", x, y, w) end
  y = notice_box(p, e.notice, x, y, w)
  local st = { x = x, y = y, w = w, h = 54 }
  p:box(st, hex(0xfffdf6), 14, { border = 2, edge = hex(0xe5ccb4) })
  local minus_off = not m.member or e.busy or amount <= M.EXCHANGE_PEARLS
  local plus_off = not m.member or e.busy or amount >= max
  for i, b in ipairs({ { "minus", "-", x + 10, minus_off }, { "plus", "+", x + w - 44, plus_off } }) do
    local r = { x = b[3], y = y + 10, w = 34, h = 34 }
    p:box(r, b[4] and hex(0xffc483, 0.45) or hex(0xffc483), 17, { shadow = hex(0x6d402e, 0.2), dy = 2 })
    p:text(b[2], r.x + 17, r.y + 16, 20, { pivot = "c", color = b[4] and hex(0x6d402e, 0.45) or hex(0x6d402e) })
    if not b[4] then p:hit(b[1], r) end
  end
  -- The readout: big numbers with small capital units, pearls in ink and stamps in teal.
  do
    local unit_p, unit_s = "PEARLS", stamps == 1 and "STAMP" or "STAMPS"
    local n1, n2 = M.int(amount), tostring(stamps)
    local parts = { { n1, 19, hex(0x6d402e) }, { " " .. unit_p, 10.5, hex(0x8a5a42) }, { "   →   ", 13, hex(0x8a5a42) },
      { n2, 19, C.teal }, { " " .. unit_s, 10.5, hex(0x8a5a42) } }
    local total = 0
    for _, part in ipairs(parts) do total = total + p:width(part[1], part[2]) end
    local at = x + w / 2 - total / 2
    for _, part in ipairs(parts) do
      p:text(part[1], at, y + 27 + (part[2] < 15 and 2 or 0), part[2], { color = part[3] })
      at = at + p:width(part[1], part[2])
    end
  end
  y = y + 64
  local can = m.member and not e.busy and amount >= M.EXCHANGE_PEARLS and amount <= max
  local label = e.busy and "Exchanging…" or ("Exchange for %d stamp%s"):format(stamps, stamps == 1 and "" or "s")
  local bw = p:width(label, 10, "ui") + 26
  -- .pond-room-panel .pond-room-button:disabled: faded tan, no shadow (P2-16).
  button(p, "exchange", label, { x = x, y = y, w = bw, h = 30 }, can and C.teal or hex(0xe7d6bd), can and C.line or hex(0xb89a80),
    can and C.cream or hex(0x8a6249), { px = 10, shadow = can and hex(0x50291d, 0.45) or nil, disabled = not can })
  p:text(e.confirmed and ("%d of %d stamps left today"):format(e.remaining, M.EXCHANGE_DAILY) or ("Up to %d stamps a day"):format(M.EXCHANGE_DAILY),
    x + bw + 10, y + 15, 11, { color = C.soft2 })
  y = y + 40
  if m.member and pearls < M.EXCHANGE_PEARLS then
    p:text(("You need at least %d pearls to make a stamp."):format(M.EXCHANGE_PEARLS), x, y + 8, 11, { color = C.soft2 })
    y = y + 24
  end
  return y
end

local TIER_EDGE = { common = hex(0x9fb5b0), uncommon = hex(0x6fa77e), rare = hex(0x6a8fc8), legendary = hex(0xd99a3b) }

function M.shop_odds(p, m, x, y, w)
  local o = (m.shop or {}).odds or {}
  local st = m.pond or {}
  local view = o.view or {}
  p:text("Tier odds", x, y + 20, 18, { font = "title", color = hex(0x6e3b1c) })
  y = y + 46
  local bx = x
  for _, b in ipairs(M.ODDS_BAIT) do
    local on = (o.bait or "worm") == b.id
    local bw = p:width(b.name, 10 * 1.2) + 20
    local r = { x = bx, y = y, w = bw, h = 22 }
    p:box(r, on and C.teal or C.tab_off, 11, { border = 1, edge = on and C.line or C.tab_off_edge })
    p:text(b.name, r.x + bw / 2, r.y + 11, 10 * 1.2, { pivot = "c", color = on and C.cream or C.ink })
    p:hit("odds_bait", r, b.id)
    bx = bx + bw + 4
  end
  y = y + 32
  if not m.member then y = note(p, "Sign in to see the live tier odds for the bait in your tin.", x, y, w) end
  if o.status == "loading" and m.member then p:text("Reading the water…", x + w / 2, y + 12, 13, { pivot = "c", color = C.soft2 }); y = y + 30 end
  if o.status == "error" then y = notice_box(p, { tone = "warn", text = "The odds could not be fetched just now." }, x, y, w) end
  local tiers = view.odds and view.odds.tiers
  if type(tiers) == "table" then
    local tw = (w - 6) / 2
    for i, t in ipairs(M.TIERS) do
      local r = { x = x + ((i - 1) % 2) * (tw + 6), y = y + math.floor((i - 1) / 2) * 39, w = tw, h = 33 }
      p:box(r, hex(0xf8ebdb), 9)
      p:box({ x = r.x, y = r.y, w = 4, h = r.h }, TIER_EDGE[t], 2)
      p:text(M.variant_label(t):upper(), r.x + 14, r.y + 16.5, 11 * 1.15, { color = hex(0x7a5a48) })
      p:text(M.percent(tonumber(tiers[t]) or 0), r.x + r.w - 10, r.y + 16.5, 14, { font = "ui", pivot = "e", color = C.ink2 })
    end
    y = y + 78 + 10
  end
  local moon = view.moon or st.moon or "other"
  local pity = view.pity or st.pity or 0
  local wagered = view.wageredToday or st.wageredToday or 0
  local lucky = view.lucky or st.lucky or 0
  -- Grades, legendary pity and the daily wager cap, each in its own box: measured first (dry), so the box
  -- is painted under its words.
  local function section(build)
    local top = y
    local h = build(x + 11, y + 14, w - 22, true) - top + 12
    p:box({ x = x, y = top, w = w, h = h }, hex(0xfffdf7), 12, { border = 2, edge = hex(0xf0dcc4) })
    build(x + 11, y + 14, w - 22, false)
    y = top + h + 10
  end
  local function heading(s, hx, hy) p:text(s, hx, hy + 9, 17, { font = "title", color = hex(0x6e3b1c) }) end
  local function grades(gx, gy, gw, dry)
    local yy = gy + 26.7
    if not dry then heading("Grades", gx, gy) end
    for i, v in ipairs(M.VARIANT_ODDS) do
      local full = v.id == "moonlit" and moon == "full"
      if not dry then
        p:image("fish", "disc", { x = gx, y = yy + 4, w = 30, h = 30 }, { color = hex(0xf3e6d5) })
        p:image("fish", M.catch_art("star-snapper", v.id), { x = gx + 2, y = yy + 6, w = 26, h = 26 }, { fit = true })
        -- pond-only.css at phone width: name 11 px, odds 10 px, note 9.5 px.
        p:text(v.label, gx + 40, yy + 19, 11, { color = C.ink2 })
        p:text("1 in " .. M.int(full and v.full_moon or v.odds), gx + gw, yy + 19, 10, { pivot = "e", color = C.ink2 })
        local n = v.id == "moonlit" and (full and "Full moon today" or "1 in 150 on full-moon days") or ("×" .. v.multiplier .. " pearls")
        p:text(n, gx + 40, yy + 41, 9.5, { color = C.soft })
        if i < #M.VARIANT_ODDS then p:image("fish", "white", { x = gx, y = yy + 57, w = gw, h = 1 }, { color = hex(0x8b5641, 0.18) }) end
      end
      yy = yy + 60.4
    end
    local line = M.moon_line(moon, lucky)
    if not dry then p:text(line, gx, yy + 4, 11, { pivot = "nw", wrap = gw, color = C.soft2 }) end
    return yy + 4 + p:height(line, 11, "body", gw)
  end
  local function pity_section(gx, gy, gw, dry)
    local copy = ("A legendary is guaranteed by your %dth cast without one. You are at %d. From cast %d the chance grows with every cast."):format(M.PITY_CERTAIN, pity, M.PITY_SOFT)
    local ch = p:height(copy, 11.5, "body", gw)
    if not dry then
      heading("Legendary pity", gx, gy)
      p:text(copy, gx, gy + 26.7, 11.5, { pivot = "nw", wrap = gw, color = hex(0x7d5a48) })
      local mr = { x = gx, y = gy + 32 + ch, w = gw, h = 9 }
      p:box(mr, hex(0xf0dfc9), 4.5)
      local pct = math.min(100, round(pity / M.PITY_CERTAIN * 100))
      if pct > 0 then p:box({ x = mr.x, y = mr.y, w = math.max(9, gw * pct / 100), h = 9 }, hex(0x7db779), 4.5) end
    end
    local yy = gy + 32 + ch + 9
    if pity >= M.PITY_CERTAIN then
      if not dry then notice_box(p, { tone = "ok", text = "Your next cast is guaranteed a legendary." }, gx, yy + 8, gw) end
      yy = yy + 8 + p:height("Your next cast is guaranteed a legendary.", 13, "body", gw - 20) + 16
    end
    return yy
  end
  local function wager_section(gx, gy, gw, dry)
    local copy = m.member and ("%s of %d pearls staked today (UTC)."):format(M.int(wagered), M.WAGER_CAP) or ("Members can stake up to %d pearls a day."):format(M.WAGER_CAP)
    local ch = p:height(copy, 11.5, "body", gw)
    if not dry then
      heading("Daily wager cap", gx, gy)
      p:text(copy, gx, gy + 26.7, 11.5, { pivot = "nw", wrap = gw, color = hex(0x7d5a48) })
      local mr = { x = gx, y = gy + 32 + ch, w = gw, h = 9 }
      p:box(mr, hex(0xf0dfc9), 4.5)
      local pct = math.min(100, round(wagered / M.WAGER_CAP * 100))
      if pct > 0 then p:box({ x = mr.x, y = mr.y, w = math.max(9, gw * pct / 100), h = 9 }, hex(0xe0892f), 4.5) end
    end
    return gy + 32 + ch + 9
  end
  section(grades)
  section(pity_section)
  section(wager_section)
  return y
end

function M.fishmonger(p, m, x, y, w)
  local s = m.shop or {}
  local quote = "“Evening, friend. Worms are on the house. Fancy trying a different bait?”"
  local qh = p:height(quote, 13, "body", w - 28)
  local wr = { x = x, y = y, w = w, h = 12 + 26 + qh + 12 }
  p:box(wr, hex(0xfffaf0), 4, { border = 2, edge = hex(0xd8b892), shadow = hex(0x4a2e22, 0.12), dy = 3 })
  p:text(M.SHOPKEEPER, x + 16, y + 12 + 12, 20, { font = "title", color = hex(0x8a2048) })
  p:text(quote, x + 16, y + 38, 13, { pivot = "nw", wrap = w - 28, color = C.ink })
  y = y + wr.h + 12
  local tw = (w - 12) / 3
  for i, t in ipairs(M.SHOP_TABS) do
    local on = (s.tab or "bait") == t.id
    local r = { x = x + (i - 1) * (tw + 6), y = y, w = tw, h = 42 }
    p:box(r, on and C.pink or hex(0xf5ecdb), 10, { border = 2, edge = C.ink2 })
    if on then p:box({ x = r.x + 2, y = r.y + r.h - 5, w = r.w - 4, h = 3 }, C.teal_in, 1) end
    p:text(t.label, r.x + r.w / 2, r.y + 21, 12, { font = "ui", pivot = "c", color = C.ink2 })
    p:hit("shop_tab", r, t.id)
  end
  y = y + 62
  if (s.tab or "bait") == "bait" then return M.shop_bait(p, m, x, y, w) end
  if s.tab == "exchange" then return M.shop_exchange(p, m, x, y, w) end
  return M.shop_odds(p, m, x, y, w)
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
  -- 374 (phone design) to 1040 (the web's 1100 card less its paper): the web's type stops growing at
  -- about 1.5x, and a short window takes less so the content still fits.
  local k = c.w <= 600 and c.w / 374 or math.max(1, math.min(1.55, c.w / 700, (p.H - 190) / 560))
  local d = m.dex or {}
  local entries = d.data and d.data.entries or {}
  local found = M.journal_found(entries)
  -- .pond-journal-head: desktop columns heading / progress / close; under 520 px the progress drops to
  -- a full-width second row, left aligned. Sizes from the web at 1920, 390 and 375.
  local wide = c.w > 600
  local pad = math.min(32, math.max(16, 0.03 * p.W))
  local x = c.x + 17 + pad
  local close_size = math.min(56, math.max(40, 0.05 * p.W))
  local close_y = c.y + (wide and 37 or 29)
  local close = { x = c.x + c.w - 17 - pad - close_size, y = close_y, w = close_size, h = close_size }
  p:box(close, hex(0xfff6e5), close_size / 2, { border = 3, edge = hex(0x432d20) })
  cross(p, close.x + close_size / 2, close.y + close_size / 2, 13, hex(0x432d20))
  p:hit("close", close)
  p:text(M.SIGN_NAME, x, c.y + 29 + 9, wide and 18 or 13, { font = "title", color = hex(0x8a2048) })
  p:text("Fish journal", x, c.y + 62 + 12, wide and 36 or 24, { font = "ui", color = C.ink2 })
  p:text("Every fish you’ve collected so far", x, c.y + 88 + 8, wide and 17 or 13, { color = C.ink2 })
  local progress_y = c.y + (wide and 37 or 116)
  local progress_px = wide and 20 or 14
  local count = (d.status == "loading" and "…" or tostring(found)) .. " / " .. M.JOURNAL_SIZE .. " found"
  local bar_w, bar_h = wide and 200 or 160, wide and 20 or 16
  local progress_x = wide and (close.x - 48 - bar_w) or x
  p:text(count, wide and (progress_x + bar_w) or progress_x, progress_y, progress_px,
    { color = C.ink2, pivot = wide and "e" or nil })
  local bar = { x = progress_x, y = progress_y + progress_px + 6, w = bar_w, h = bar_h }
  p:box(bar, hex(0xfffdf7), bar_h / 2, { border = 3, edge = hex(0x3d2f14) })
  if found > 0 then p:box({ x = bar.x + 3, y = bar.y + 3, w = math.max(10, (bar.w - 6) * found / M.JOURNAL_SIZE), h = bar.h - 6 }, hex(0x7bb64a), (bar.h - 6) / 2) end
  -- The body between its two bands; the grid inside.
  local bx, bw = c.x + 30 * k, c.w - 60 * k
  local band_top = c.y + 165
  p:box({ x = bx, y = band_top, w = bw, h = 8 }, hex(0xd8b892), 0)
  local y = band_top + 18
  if d.status == "guest" or d.status == "error" then
    -- .pond-journal-notice: 14 px body text, 8px 12px padding. The link is inline, so the first line
    -- starts after it while the wrapped lines return to the left edge (P2-15).
    local rest = d.status == "guest" and "to keep a fish journal. Guests can fish the pond, but the book stays empty."
      or "The journal could not be fetched just now. Try again"
    local link = d.status == "guest" and "Sign in" or nil
    local px, pad = 14, 12
    local full_w = bw - 2 * pad
    local line_h = p:height("Ag", px, "body")
    local h = p:height((link and (link .. " ") or "") .. rest, px, "body", full_w) + 16
    p:box({ x = bx, y = y, w = bw, h = h }, hex(0xf5ecdb), 10)
    if link then
      local link_w = p:width(link, px)
      local space_w = p:width(" ", px)
      local first_w = full_w - link_w - space_w
      local words = {}
      for word in rest:gmatch("%S+") do words[#words + 1] = word end
      local first, from = "", 1
      while from <= #words do
        local cand = first == "" and words[from] or (first .. " " .. words[from])
        if first ~= "" and p:width(cand, px) > first_w then break end
        first, from = cand, from + 1
      end
      p:text(link, bx + pad, y + 8, px, { pivot = "nw", color = hex(0xa52b50), underline = true })
      p:text(first, bx + pad + link_w + space_w, y + 8, px, { pivot = "nw", color = C.ink })
      if from <= #words then
        p:text(table.concat(words, " ", from), bx + pad, y + 8 + line_h, px, { pivot = "nw", wrap = full_w, color = C.ink })
      end
      p.meta = p.meta or {}
      p.meta.journal_signin = { x = bx, y = y, w = bw, h = h }
      p.meta.journal_link = { x = bx + pad, y = y + 8, w = link_w, px = px }
      p.meta.journal_tail = { x = bx + pad, y = y + 8 + line_h, w = 0, h = 0 }
    else
      p:text(rest, bx + pad, y + 8, px, { pivot = "nw", wrap = full_w, color = C.ink })
    end
    p:hit(d.status == "guest" and "signin" or "retry", { x = bx, y = y, w = bw, h = h })
    y = y + h + 8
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
  local ch = wide and cw / 1.75 or cw * 1.1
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
      p:box(r, is_found and hex(0xfff9ec) or hex(0xf3ebdd), 7, { border = 2, edge = is_special and hex(0xc22252) or is_found and hex(0xdeb446) or hex(0xe6dccb) })
      local art = { x = r.x + 5, y = r.y + 6, w = r.w - 10, h = r.h - 22 }
      local tint = hex(0x000000, 0.22)
      if is_found then tint = nil elseif is_special then tint = hex(0xffffff, 0.75) end
      p:image("fish", "catch-" .. item[1], art, { fit = true, color = tint })
      p:text(is_found and item[2] or "???", r.x + r.w / 2, r.y + r.h - 9, stat_px, { pivot = "c", wrap = r.w - 4, color = C.ink2 })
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
  local back = { x = bx + bw - 153.4, y = y + 18, w = 153.4, h = 48 }
  p:box(back, hex(0xf4b9d0), 24, { border = 4, edge = hex(0x512429) })
  p:text("Back to the pond", back.x + back.w / 2, back.y + 24, 13, { font = "ui", pivot = "c", color = hex(0x512429) })
  p:hit("close", back)
  return back.y + back.h + 18 - c.y
end

-- The pond rules sign (PondRules.tsx): the board art over the bottom of the screen, its words, buttons and
-- the noticeboard link under it; the place name plate up top.
function M.rules(p, m)
  local W, H = p.W, p.H
  local aw = math.min(W - 24, 440)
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
  p:text("Pond rules", bx + bw / 2, ay + 59.8 * s + 11 * s, 22.1 * s, { font = "ui", pivot = "c", color = hex(0x6b4530) })
  for i, rule in ipairs(M.RULES) do
    local ty = ay + M.RULE_TOPS[i] * s
    local nr = { x = ax + 39.9 * s, y = ty, w = 20 * s, h = 20 * s }
    p:box(nr, hex(0xf3bec8), 10 * s, { border = 1, edge = hex(0x4b271b) })
    p:text(tostring(i), nr.x + nr.w / 2, nr.y + nr.h / 2, 9.5 * s, { font = "ui", pivot = "c", color = hex(0x4b271b) })
    p:text(table.concat(rule, " "), ax + 69 * s, ty + 3.6 * s, 10.39 * s, { pivot = "nw", wrap = 258 * s, color = hex(0x3f2c1e) })
  end
  local sy = ay + 240.9 * s
  local sw = p:width("Catch today’s special fish to win a prize!", 10 * s, "ui") + 14 * s
  p:image("fish", "emoji-star", { x = bx + bw / 2 - sw / 2, y = sy - 4 * s, w = 9 * s, h = 9 * s }, { color = hex(0x72202c) })
  p:text("Catch today’s special fish to win a prize!", bx + bw / 2 + 7 * s, sy, 10 * s, { font = "ui", pivot = "c", color = hex(0x72202c) })
  if m.special then
    local c = M.catch(m.special.species, m.special.variant)
    local tail = (" · %s %s"):format(M.grade_label(m.special.variant), M.family(m.special.species).label:lower())
    local px = 7.28 * s
    local w1 = p:width("Today: ", px)
    local w2 = p:width(c.name, px * 1.05, "ui")
    local w3 = p:width(tail, px)
    local tx = bx + bw / 2 - (w1 + 22 * s + w2 + w3) / 2
    local ty = ay + 262.8 * s
    p:text("Today: ", tx, ty, px, { color = hex(0x3f2c1e) })
    p:image("fish", "catch-" .. c.id, { x = tx + w1, y = ty - 6 * s, w = 18 * s, h = 12 * s }, { fit = true })
    p:text(c.name, tx + w1 + 22 * s, ty, px * 1.05, { font = "ui", color = hex(0x3f2c1e) })
    p:text(tail, tx + w1 + 22 * s + w2, ty, px, { color = hex(0x3f2c1e) })
  end
  local by = ay + 313.2 * s
  button(p, "journal", "Fish journal", { x = ax + 49.4 * s, y = by, w = 109.3 * s, h = 30 * s }, hex(0xfff3e9), hex(0x3f2c1e), hex(0x3f2c1e), { px = 9.85 * s })
  button(p, "start", "Start fishing", { x = ax + 170.3 * s, y = by, w = 125.1 * s, h = 30 * s }, hex(0xf7b7cf), hex(0x4b221e), hex(0x4b221e), { px = 9.85 * s })
  local nw = p:width("Bounties & pond records", 12, "ui") + 28
  local nr = { x = W / 2 - nw / 2, y = ay + ah + 4, w = nw, h = 40 }
  p:box(nr, hex(0xfff3e9, 0.88), 20)
  p:text("Bounties & pond records", W / 2, nr.y + 20, 12, { font = "ui", pivot = "c", color = hex(0x4b221e), underline = true })
  p:hit("notice", nr)
end

-- The whole panel for model m at W x H: { ops, hits, clip, content } (content: the scrolled height).
function M.layout(m, W, H, measure)
  local p = M.painter(W, H, measure)
  p:box({ x = 0, y = 0, w = W, h = H }, m.kind == "rules" and hex(0x182216, 0.22) or C.scrim, 0)
  p:hit("scrim", { x = 0, y = 0, w = W, h = H })
  if m.kind == "rules" then M.rules(p, m); return { ops = p.ops, hits = p.hits, meta = p.meta } end
  if m.kind == "fishdex" then
    local c = M.card(W, H, "fishdex")
    local need = M.journal(M.painter(W, H, measure), m, c)
    c.h = math.min(H - 24, need)
    c.y = math.floor((H - c.h) / 2)
    p:hit("card", c)
    M.journal(p, m, c)
    return { ops = p.ops, hits = p.hits, card = c, meta = p.meta }
  end
  local c = M.card(W, H, m.kind)
  p:hit("card", c)
  local clip, x, y, w = frame(p, m, c)
  if m.kind == "leaderboard" then
    local content, rows_clip = M.leaderboard(p, m, x, y, w, clip)
    return { ops = p.ops, hits = p.hits, clip = rows_clip, content = content, card = c, meta = p.meta }
  end
  p:scroll(clip)
  local bottom
  if m.kind == "bounties" then bottom = M.bounties(p, m, x, y, w)
  else bottom = M.fishmonger(p, m, x, y, w) end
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

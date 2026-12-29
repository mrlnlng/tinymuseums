-- The bakery's screens. Each builder draws one from the game's state into v.screen (or v.top for a card over it),
-- and lists what can be pressed with v:button. The gui script owns when they are drawn and what a press does (v.act).
local Draw = require "main.bakery.view.draw"
local Layout = require "lua.bakery_layout"
local Catalog = require "lua.bakery_catalog"
local Icing = require "lua.bakery_icing"
local Tuning = require "lua.bakery_tuning"

local M = {}
local INK, CREAM, WINE = Draw.INK, Draw.CREAM, Draw.WINE
-- Width over height of the pictures (assets/bakery), so none is stretched.
local ASPECT = {
  mabel_happy = 0.875, mabel_waiting = 0.87, mabel_fidget = 0.833, otis_happy = 0.52, otis_waiting = 0.522, otis_fidget = 0.586,
  juniper_happy = 0.739, juniper_waiting = 0.736, juniper_fidget = 0.728, poppy_happy = 1.228, poppy_waiting = 1.233, poppy_fidget = 1.236,
  pip_idle = 0.736, pip_chat = 0.741,
}

local DAYS = {
  { "Opening morning", "Your first day behind the counter." },
  { "The sketchbook", "Every design you pipe is kept in the pattern book." },
  { "Rain at the window", "A quiet spell, then everyone at once." },
  { "Letters from regulars", "Quick sale or something ambitious? Your call." },
  { "Market morning", "The busiest day of the week." },
  { "Dress rehearsal", "The regulars are asking for their favorites." },
  { "The neighborhood table", "After the last order, the big cake." },
}
local MOOD = { -- icon and bar color: never color alone
  happy = { "i_heart", 0x6d9a4a }, waiting = { "i_timer", 0xe39a2d }, fidget = { "i_alert", 0xb5304c },
}

local function part(b, x, y, w, h) return { x = b.x + b.w * x, y = b.y + b.h * y, w = b.w * w, h = b.h * h } end
local function grow(b, d) return { x = b.x - d, y = b.y - d, w = b.w + 2 * d, h = b.h + 2 * d } end
local function window_box(v)
  local s = v.safe
  return { x = -s.left, y = -s.top, w = v.W + s.left + s.right, h = v.H + s.top + s.bottom }
end

-- The painted scene over the whole window, safe area included.
local function scene(v, art, b)
  local w = window_box(v)
  if not b then
    local k = math.max(w.w / 1536, w.h / 1024)
    b = { x = w.x + (w.w - 1536 * k) / 2, y = w.y + (w.h - 1024 * k) / 2, w = 1536 * k, h = 1024 * k }
  end
  Draw.box(v.screen, nil, w, 0x4b1c17)
  Draw.box(v.screen, art, b)
end

local function dim(v, parent) Draw.box(parent, nil, window_box(v), 0x2b120e, 0.6) end

local function paper(parent, b)
  Draw.round(parent, { x = b.x, y = b.y + 5, w = b.w, h = b.h }, 20, 0x3b1812, 0.35)
  Draw.round(parent, b, 20, 0x9a6238)
  Draw.round(parent, grow(b, -3), 17, CREAM)
end

local function coins(v, parent, b)
  Draw.round(parent, b, 20, CREAM)
  local d = math.min(b.h - 10, b.w * 0.36)
  Draw.picture(parent, "coin", { x = b.x + 5, y = b.y + (b.h - d) / 2, w = d, h = d }, 0.967)
  Draw.text(parent, tostring(v.g.s.coins), { x = b.x + d + 8, y = b.y, w = b.w - d - 14, h = b.h }, 20)
end

-- `lean` lets a full line stand shoulder to shoulder, each a little over the next (and Poppy's hat over both).
local function bust(parent, who, mood, b, lean)
  local art = who .. "_" .. mood
  if lean then b = { x = b.x - b.w * lean, y = b.y, w = b.w * (1 + 2 * lean), h = b.h } end
  return Draw.picture(parent, art, b, ASPECT[art], true)
end

M.bust = bust

-- The patience bar with the mood's icon at its left; v.bars moves it every frame.
local function patience(v, parent, b, ticket)
  local mood = MOOD[v.g:mood(ticket)]
  local track = { x = b.x + b.h * 0.7, y = b.y + b.h * 0.22, w = b.w - b.h * 0.7, h = b.h * 0.56 }
  Draw.round(parent, track, track.h / 2, INK)
  local clip = { x = track.x + b.h * 0.35, y = track.y + 2, w = track.w - b.h * 0.35 - 4, h = track.h - 4 }
  local fill = Draw.box(parent, nil, clip, mood[2])
  gui.set_pivot(fill, gui.PIVOT_W)
  gui.set_position(fill, vmath.vector3(clip.x, -clip.y - clip.h / 2, 0))
  Draw.kit(parent, mood[1], { x = b.x, y = b.y, w = b.h, h = b.h })
  v.bars[#v.bars + 1] = { node = fill, ticket = ticket, w = clip.w, h = clip.h }
end

---------------------------------------------------------------- the shop: the line at the counter and the bench

function M.shopfront(v)
  local s, a = v.g.s, v.g.s.active
  local L = Layout.shopfront(v.W, v.H, s.owned.pip)
  local wide = Layout.wide(v.W, v.H)
  v.shopfront = L
  -- The scene's counter edge (703 of its 1024 rows) meets the line the customers stand behind; the bench covers the rest.
  local w, panel, line = window_box(v), L.panel, L.places[1].line
  local k = math.max(((wide and panel.w or v.W) + v.safe.left + v.safe.right) / 1536, (line - w.y) / 703)
  local mid = wide and panel.w / 2 or v.W / 2
  Draw.box(v.screen, nil, w, 0x4b1c17)
  Draw.box(v.screen, "bg_counter", { x = mid - 768 * k, y = line - 703 * k, w = 1536 * k, h = 1024 * k })
  if wide then
    -- The second row stands behind a counter of its own: the same scene again, from just under the first one's edge.
    local under, second = L.places[1].tap.y + L.places[1].tap.h + 2, L.places[3].line
    local row = Draw.box(v.screen, nil, { x = w.x, y = under, w = panel.w - w.x, h = w.y + w.h - under }, 0x4b1c17)
    gui.set_clipping_mode(row, gui.CLIPPING_MODE_STENCIL)
    -- A child is placed from the middle of the box it hangs from.
    local cx, cy = (panel.w - w.x) / 2, (w.y + w.h - under) / 2
    Draw.box(row, "bg_counter", { x = mid - 768 * k - w.x - cx, y = second - 703 * k - under - cy, w = 1536 * k, h = 1024 * k })
  end
  local bench = wide and { x = panel.w, y = w.y, w = w.x + w.w - panel.w, h = w.h } or { x = w.x, y = panel.h, w = w.w, h = w.y + w.h - panel.h }
  local bk = math.max(bench.w / 1536, bench.h / 1024)
  Draw.box(v.screen, "bg_bench", { x = wide and bench.x or bench.x + (bench.w - 1536 * bk) / 2, y = bench.y, w = 1536 * bk, h = 1024 * bk })
  Draw.box(v.screen, nil, wide and { x = panel.w - 3, y = w.y, w = 5, h = w.h } or { x = w.x, y = panel.h - 3, w = w.w, h = 5 }, 0x5a2a1a)
  v:button(v.screen, "pause", nil, L.pause, v.act.pause, { icon = "pause" })
  v:button(v.screen, "book", nil, L.book, v.act.book, { art = "pattern_book", aspect = 0.878 })
  v:button(v.screen, "shop", nil, L.shop, v.act.shop, { icon = "shop" })
  coins(v, v.screen, L.coins)
  local motif = a and Catalog.get(a.motif)
  local title = s.phase == "practice" and motif.title or a and a.finale and "The big cake" or a and "For " .. a.name or "Day " .. s.day
  if not wide then Draw.round(v.screen, { x = L.title.x, y = L.title.y + 4, w = L.title.w, h = 36 }, 18, CREAM) end
  Draw.text(v.screen, title, grow(L.title, -2), 19)
  v.message_box = L.notice
  if not a then M.menu(v, L); return M.empty_bench(v, L) end

  local practice = s.phase == "practice"
  local step = v:step()
  if v:lesson() and #a.work.bits == 0 and not (v.g.trace and #v.g.trace.segments > 0) then
    v:button(v.screen, "skip", "Skip lesson", L.clear, v.act.skip, { color = "cream", size = 16 })
  else v:button(v.screen, "clear", v.topping and "Clear toppings" or "Clear icing", L.clear, v.act.clear, { color = "cream", size = 16 }) end
  if s.owned.scraper then
    v:button(v.screen, "scrape", a.scraped and "Scraper used" or "Scrape", L.scrape, v.act.scrape,
      { color = a.scraped and "gray" or "cream", size = 16, off = a.scraped })
  end
  v:button(v.screen, "serve", practice and "Done" or "Serve", L.serve, practice and v.act.finish_practice or v.act.serve, { color = step and step.kind == "serve" and "yellow" or "cream", size = 23, guard = true })
  v.spots.serve = L.serve
  if L.cat then Draw.picture(v.screen, "cat_sit", L.cat, 0.91, true) end
  local p = L.pastry
  if a.work.base then Draw.round(v.work, { x = p.x + p.w * 0.03, y = p.y + p.h * 0.05, w = p.w * 0.94, h = p.h * 0.95 }, p.w / 2, 0x7a4a22, 0.22) end
  local free, work = practice or a.finale, a.work
  local base = work.base or a.family
  local holder = Draw.group(v.work, 0, 0)
  local group, ox, oy, unit = Draw.pastry(holder, base, p)
  v.surface = { x = ox, y = oy, unit = unit }
  -- Only the base is see-through until it is picked: crossing see-through lines would show as dots.
  if not work.base then gui.set_alpha(holder, 0.5) end
  if not free then Draw.shade(Draw.group(v.work, ox, oy, unit), a) end
  group = Draw.group(v.work, ox, oy, unit)
  if work.design then
    Draw.ghost(group, work.design, s.settings.high_contrast)
    v.ink = Draw.icing(group, work.frosting or a.frosting)
  end
  v.placed = Draw.group(group, 0, 0)
  Draw.bits(v.placed, work.bits)
  M.menu(v, L)
end

local NAMES = { base = "Bases", design = "Designs", frosting = "Frostings", topping = "Toppings" }

-- Everything there is to work with, always out and always in the same place. What is in use is gold; what has not
-- come in yet is faint, with its day; the tab the order needs next is gold. A tick is for what the customer asked for.
local TABS = { base = "base", design = "design", frosting = "frosting", topping = "topping", place = "topping" }
M.TABS = TABS
function M.menu(v, L)
  local g, s, a = v.g, v.g.s, v.g.s.active
  local work = a and a.work or {}
  local set = a and (a.finale or s.phase == "practice")
  local menu = Layout.menu(L.tray, v.tab)
  local ids = { base = Catalog.FAMILY_ORDER, design = s.menu, frosting = Catalog.FROSTING_ORDER, topping = Catalog.TOPPING_ORDER }
  local info = { frosting = Catalog.FROSTINGS, topping = Catalog.TOPPINGS }
  local step = a and v:step()
  local need = step and TABS[step.kind]
  v.all_open = menu.all
  local b = L.tray
  Draw.round(v.work, { x = b.x - 4, y = b.y + menu.tabs.base.h - 5, w = b.w + 8, h = b.h - menu.tabs.base.h + 9 }, 14, 0x6b3520)
  for i, one in ipairs(Layout.KINDS) do
    local kind = one[1]
    local tab, open = menu.tabs[kind], menu.pages[kind]
    -- A folder tab: its page's cream when open, tan when not, gold when the order needs something from it.
    local color = need == kind and 0xffc93d or open and CREAM or 0xd9a66a
    Draw.round(v.work, { x = tab.x, y = tab.y, w = tab.w, h = tab.h + 12 }, 12, 0x6b3520)
    Draw.round(v.work, { x = tab.x + 2, y = tab.y + 2, w = tab.w - 4, h = tab.h + 12 }, 10, color)
    local done = a and g:matches(kind) and (kind ~= "topping" or #work.bits > 0)
    Draw.text(v.work, NAMES[kind], { x = tab.x + 5, y = tab.y + 3, w = tab.w - (done and 28 or 10), h = tab.h - 4 }, 16)
    if done then Draw.glyph(v.work, "tick", tab.x + tab.w - 14, tab.y + tab.h / 2, 16) end
    if not menu.all then v:button(v.work, "tab_" .. kind, nil, tab, function() v.act.tab(kind) end, { plain = true }) end
  end
  for _, one in ipairs(Layout.KINDS) do
    local kind = one[1]
    v.spots["tab_" .. kind] = menu.tabs[kind]
    if menu.pages[kind] then Draw.round(v.work, menu.pages[kind], 11, CREAM) end
    for i, b in ipairs(menu.cells[kind] or {}) do
      local id = ids[kind][i]
      local day = id and info[kind] and info[kind][id].day or 0
      local later = day > s.day
      local picked = id and (kind == "topping" and v.topping == id or kind ~= "topping" and work[kind] == id)
      Draw.round(v.work, b, 9, picked and 0x9a4a12 or 0x9a6238, (not id or later) and 0.35 or 1)
      Draw.round(v.work, grow(b, picked and -3 or -1.5), 8, picked and 0xffd45e or CREAM, (not id or later) and 0.45 or 1)
      if id then
        -- Its name beside the picture or under it, where there is room: a cookie and a cake look much alike this small.
        local side = math.min(b.w, b.h) - 6
        local c = { x = b.x + (b.w - side) / 2, y = b.y + (b.h - side) / 2, w = side, h = side }
        local name
        if kind ~= "design" and not later then
          if b.w > b.h * 2 then
            c.x = b.x + b.w * 0.3 - side / 2
            name = { x = c.x + side + 4, y = b.y, w = b.x + b.w - c.x - side - 8, h = b.h }
          elseif b.h >= 56 then
            side = math.min(b.w - 6, b.h - 22)
            c = { x = b.x + (b.w - side) / 2, y = b.y + (b.h - 16 - side) / 2, w = side, h = side }
            name = { x = b.x + 2, y = b.y + b.h - 19, w = b.w - 4, h = 16 }
          end
          if name then Draw.text(v.work, (id:gsub("^%l", string.upper)), name, 15, { font = "body" }) end
        end
        local holder = Draw.group(v.work, 0, 0)
        if kind == "design" then
          Draw.design(Draw.group(holder, c.x + c.w / 2, c.y + c.h / 2, c.w / 250), Catalog.get(id), 18, "chocolate")
        else Draw.picture(holder, (kind == "base" and "pastry_" or kind == "frosting" and "frost_" or "top_") .. id, c, 1) end
        if later then
          gui.set_alpha(holder, 0.25)
          Draw.text(v.work, "Day " .. day, c, 13, { font = "body" })
        elseif set and (kind == "base" or kind == "design") and not picked then gui.set_alpha(holder, 0.3) end
        v.spots[kind .. "_" .. id] = b
        local art = kind == "base" and "pastry_" or kind == "frosting" and "frost_" or kind == "topping" and "top_"
        v:button(v.work, kind .. "_" .. id, nil, b, function() v.act.pick(kind, id, later and day) end,
          { plain = true, item = { kind = kind, id = id, art = art and art .. id, later = later } })
      end
    end
  end
end

-- Nobody being served: the bell, the flowers and the cat on the bench.
function M.empty_bench(v, L)
  local b = L.still
  v.bell = Draw.picture(v.work, "bell", part(b, 0, 0.45, 0.26, 0.55), 1.15, true)
  Draw.picture(v.work, "cat_sleep", part(b, 0.28, 0.25, 0.44, 0.75), 1.36, true)
  Draw.picture(v.work, "flower_jar", part(b, 0.74, 0.1, 0.26, 0.9), 0.91, true)
end

-- An order over someone's head: the pastry with its finished decoration, on a bubble with a tail.
local function bubble(parent, b, look, now)
  local edge, face = now and 0x9a4a12 or 0x9a6238, now and 0xffd45e or 0xfffaf0
  local tail = { x = b.x + b.w / 2 - 6, y = b.y + b.h - 6, w = 12, h = 12 }
  Draw.round(parent, tail, 6, edge)
  Draw.round(parent, b, b.w * 0.28, edge)
  Draw.round(parent, grow(b, now and -3 or -2), b.w * 0.26, face)
  Draw.round(parent, grow(tail, -2), 4, face)
  Draw.treat(parent, grow(b, -b.w * 0.07), look)
end

-- Everyone at the counter, redrawn when someone comes, goes, changes mood or is served next. Each keeps the place
-- they took (v.places) until they leave.
function M.people(v, layer)
  local s, a, L = v.g.s, v.g.s.active, v.shopfront
  if a and (a.finale or s.phase == "practice") then
    -- The finale has the regulars looking on; practice has the design and the best so far.
    if a.finale then
      for i, id in ipairs(Catalog.REGULAR_ORDER) do bust(layer, id, "happy", L.places[i].bust, 0.08) end
    end
    local motif, best = Catalog.get(a.motif), s.book[a.motif]
    local shown = a.finale and {} or { { "The design", { family = motif.family, design = motif.id } },
      best and { "Your best", { family = best.family or motif.family, frosting = best.frosting, bits = best.bits, strokes = best.strokes } } or nil }
    for i, one in ipairs(shown) do
      local p = L.places[i]
      bubble(layer, p.bubble, one[2])
      Draw.round(layer, p.bar, p.bar.h / 2, CREAM)
      Draw.text(layer, one[1], grow(p.bar, -2), 14, { font = "body" })
    end
    return
  end
  local here = {}
  if a then here[1] = a end
  for _, t in ipairs(s.queue) do here[#here + 1] = t end
  for _, t in ipairs(here) do
    local i = v.places[t.id]
    local p, now = L.places[i], t == a
    local holder = Draw.group(layer, 0, 0)
    if now then Draw.round(holder, { x = p.tap.x + 1, y = p.bubble.y + p.bubble.h * 0.5, w = p.tap.w - 2, h = p.bar.y + p.bar.h + 2 - p.bubble.y - p.bubble.h * 0.5 }, 14, 0xffd45e, 0.55) end
    bust(holder, t.regular, now and "happy" or v.g:mood(t), p.bust, 0.08)
    bubble(holder, p.bubble, Draw.wanted(t), now)
    if not now and t.work.base then
      -- Set aside half done: their pastry as it is now.
      local d = p.bubble.w * 0.55
      local c = { x = math.min(p.bubble.x + p.bubble.w * 0.68, p.tap.x + p.tap.w - d), y = p.bubble.y + p.bubble.h - d * 0.8, w = d, h = d }
      Draw.round(holder, c, d / 2, 0x9a4a12)
      Draw.treat(holder, grow(c, -1), { family = t.work.base, frosting = t.work.frosting or t.frosting,
        strokes = t.work.strokes or {}, bits = t.work.bits })
    end
    if now then
      Draw.round(holder, p.bar, p.bar.h / 2, 0x9a4a12)
      Draw.round(holder, grow(p.bar, -2), p.bar.h / 2, 0xffd45e)
      Draw.text(holder, "Your order", grow(p.bar, -2), 14, { font = "body" })
    else
      patience(v, holder, p.bar, t)
    end
    v.spots["who" .. t.id] = p.bust
    v:button(holder, "cust" .. i, nil, p.tap, function() v.act.take(t.id) end, { plain = true })
    if v.arrived[t.id] then v:bounce(holder, 26) end
  end
  if L.pip then
    v.pip = bust(layer, "pip", v.pip_t and "chat" or "idle", L.pip)
    if v.pip_t then
      Draw.round(layer, L.pip_says, 10, CREAM)
      Draw.text(layer, "Not long!", grow(L.pip_says, -3), 14, { font = "body" })
    end
  end
end

---------------------------------------------------------------- how an order went

local REACT = {
  { 70, "happy", "heart_gold", { "Oh, it's lovely! Thank you!", "I almost don't want to eat it!", "Wait until they see this at home!" } },
  { 40, "waiting", "face", { "That'll taste wonderful. Thanks!", "Very homemade. I like it.", "Just the thing. Thank you!" } },
  { 0, "fidget", "heart_split", { "Oh. Well, it still smells good.", "Hm. Not quite what I pictured.", "It has... character." } },
}
function M.reaction(r)
  for _, one in ipairs(REACT) do
    if r.accuracy >= one[1] then return { mood = one[2], icon = one[3], words = one[4][(#r.made.strokes + #r.name) % 3 + 1] } end
  end
end

-- The slip beside the bench: what was ordered, what was made, and what it earned. Nothing on it is pressed.
function M.slip(v, layer, r)
  local b = v.shopfront.slip
  local slip = Draw.group(layer, 0, 0)
  Draw.round(slip, { x = b.x, y = b.y + 3, w = b.w, h = b.h }, 12, 0x3b1812, 0.35)
  Draw.round(slip, b, 12, 0x9a6238)
  Draw.round(slip, grow(b, -2), 10, CREAM)
  -- Stars rather than numbers: they read at a glance, and at any age.
  local function stars(c)
    local d = math.min(c.h, c.w / 3)
    for i = 1, 3 do
      local n = Draw.glyph(slip, "star", c.x + c.w / 2 + (i - 2) * d, c.y + c.h / 2, d * 0.95)
      if i > Icing.stars(r.accuracy) then gui.set_color(n, Draw.hex(0x7a4a22, 0.2)) end
    end
  end
  local function pair(c, label)
    local gap = label and 16 or 0
    local side = math.min(c.h - gap, (c.w - 4) / 2)
    for i = 1, 2 do
      local p = { x = c.x + c.w / 2 + (i == 1 and -side - 2 or 2), y = c.y, w = side, h = side }
      Draw.treat(slip, p, i == 1 and Draw.wanted(r.order) or r.made)
      if label then Draw.text(slip, i == 1 and "Order" or "Yours", { x = p.x, y = p.y + side, w = side, h = 15 }, 13, { font = "body" }) end
    end
  end
  local function earned(c)
    local d = math.min(c.h, 26)
    local w = math.min(c.w, d + 44)
    local x = c.x + (c.w - w) / 2
    Draw.picture(slip, "coin", { x = x, y = c.y + (c.h - d) / 2, w = d, h = d }, 0.967)
    Draw.text(slip, "+" .. r.total, { x = x + d + 2, y = c.y, w = w - d - 2, h = c.h }, 22, { left = true })
  end
  local i = grow(b, -6)
  if b.w > 2 * b.h then
    -- Upright window: one strip over the pastry.
    local pics = math.min(2 * i.h + 4, i.w * 0.36)
    pair({ x = i.x, y = i.y + (i.h - (pics - 4) / 2) / 2, w = pics, h = (pics - 4) / 2 })
    local x, right = i.x + pics + 8, 62
    local words = { x = x, y = i.y, w = i.w - pics - right * 2 - 26, h = i.h }
    Draw.text(slip, r.grade, part(words, 0, 0, 1, 0.42), 19, { left = true, color = WINE })
    Draw.text(slip, r.hint, part(words, 0, 0.42, 1, 0.58), 14, { left = true, font = "body", wrap = true })
    stars({ x = i.x + i.w - 2 * right - 8, y = i.y, w = right, h = i.h })
    earned({ x = i.x + i.w - right, y = i.y, w = right, h = i.h })
  elseif b.h < 150 then
    -- A phone on its side: the numbers, and the two pastries.
    pair(part(i, 0, 0, 1, 0.52))
    stars(part(i, 0, 0.53, 1, 0.23))
    earned(part(i, 0, 0.77, 1, 0.23))
  else
    Draw.text(slip, r.grade, part(i, 0, 0, 1, 0.14), 20, { color = WINE })
    pair(part(i, 0, 0.15, 1, 0.37), true)
    stars(part(i, 0, 0.53, 1, 0.12))
    earned(part(i, 0, 0.66, 1, 0.12))
    Draw.text(slip, r.hint, part(i, 0.01, 0.78, 0.98, 0.22), 14, { font = "body", wrap = true, color = 0x7a4a22 })
  end
  return slip
end

---------------------------------------------------------------- the morning, the summary, the finale's introduction

-- The sketch pinned behind the till, or a real piece in its place.
local function pinned(v, b, id, made, label)
  local motif = Catalog.get(id)
  local w = math.min(b.w, b.h * 0.95)
  local c = { x = b.x + (b.w - w) / 2, y = b.y, w = w, h = b.h }
  Draw.round(v.screen, c, 6, 0xc79a6a)
  Draw.round(v.screen, grow(c, -2), 5, 0xfffaf0)
  local side = math.min(c.w * 0.9, c.h - 36)
  local at = { x = c.x + (c.w - side) / 2, y = c.y + 10, w = side, h = side }
  if made then Draw.treat(v.screen, at, { family = made.family or motif.family, frosting = made.frosting, bits = made.bits, strokes = made.strokes })
  else Draw.design(Draw.pastry(v.screen, motif.family, at), motif, 9) end
  Draw.text(v.screen, label, { x = c.x + 6, y = c.y + c.h - 24, w = c.w - 12, h = 19 }, 15, { font = "body" })
  Draw.kit(v.screen, "i_pin_red", { x = c.x + c.w / 2 - 9, y = c.y - 9, w = 18, h = 24 })
end

local function card(v, title, sub, action, label, fn, no_extras)
  local L = Layout.card(v.W, v.H)
  scene(v, "bg_counter")
  dim(v, v.screen)
  paper(v.screen, L.panel)
  Draw.text(v.screen, title, L.title, 28, { color = WINE })
  Draw.text(v.screen, sub, L.sub, 17, { font = "body" })
  v:button(v.screen, "leave", nil, L.leave, v.act.leave, { icon = "close" })
  if no_extras then L.primary.w = math.max(L.primary.x + L.primary.w, L.book.x + L.book.w) - L.primary.x end
  v:button(v.screen, action, label, L.primary, fn, { color = "yellow", size = 21 })
  if not no_extras then
    v:button(v.screen, "shop", "Shop", L.shop, v.act.shop, { color = "cream", size = 17 })
    v:button(v.screen, "book", "Patterns", L.book, v.act.book, { color = "cream", size = 17 })
  end
  return L
end

function M.morning(v)
  local s = v.g.s
  local day = DAYS[s.day] or { "Open Day", "All twelve designs are on the menu." }
  local L = card(v, "Day " .. s.day .. ": " .. day[1], day[2], "open", "Open the shop", v.act.open)
  local new = {}
  for _, id in ipairs(Catalog.unlocked(s.day)) do if Catalog.get(id).day == s.day then new[#new + 1] = id end end
  local row = L.row
  Draw.text(v.screen, #new > 0 and "New today" or "Today's bases", part(row, 0, 0, 1, 0.17), 16, { color = 0x9a6238 })
  for i, b in ipairs(Layout.split(part(row, 0.03, 0.2, 0.94, 0.8), #new > 0 and #new or 3, 6)) do
    local side = math.min(b.w, b.h - 20)
    local pic = { x = b.x + (b.w - side) / 2, y = b.y, w = side, h = side }
    local label
    if new[i] then
      local motif = Catalog.get(new[i])
      Draw.design(Draw.pastry(v.screen, motif.family, pic), motif)
      label = motif.title .. " " .. motif.family
    else
      local family = Catalog.FAMILY_ORDER[i]
      Draw.picture(v.screen, "pastry_" .. family, pic, 1)
      label = Catalog.FAMILIES[family].title
    end
    Draw.text(v.screen, label, { x = b.x, y = b.y + side + 1, w = b.w, h = 18 }, 15, { font = "body" })
  end
  local body
  if s.finale then
    pinned(v, L.art, "doorway", s.finale, "Your neighborhood cake")
    body = "The pattern book keeps your best of every design. Tap one there to practice it, with no clock and no customers."
  elseif s.day == 2 and s.first_piece then
    pinned(v, L.art, s.first_piece.motif, s.first_piece, "Your first piece")
    body = "Your very first order is in the pattern book. New designs join it as you pipe them."
  else
    pinned(v, L.art, "doorway", nil, "For the neighborhood table")
    if s.day == 1 then
      body = s.taught.order and "Tap a customer, make what they ask for, and serve it." or "Your first customer is on the way.\nWe'll bake for them together!"
    elseif s.day == 6 then body = "Tomorrow's cake: an arch, a heart and a star. You know every line of it already."
    elseif s.day == 7 then body = "Look after today's orders first. The celebration cake is waiting for you after closing."
    elseif s.owned.pip then body = "Pip is in early, straightening the line. The sketch for the neighborhood cake is still behind the till."
    else body = "The sketch for the neighborhood cake is pinned behind the till. Each day's designs teach a bit of it." end
  end
  Draw.text(v.screen, body, L.body, 18, { font = "body", wrap = true })
end

function M.closed(v)
  local s = v.g.s
  local sum = s.summary
  local L = card(v, "Day " .. sum.day .. " is done", sum.day == 7 and "What a week. Open Days start tomorrow." or "The sign is turned to Closed.",
    "next_day", "Start day " .. (s.day + 1), v.act.next_day)
  local facts = { { "coin", sum.coins, "coins earned" }, { "tick", sum.served, "served" }, { "heart_broken", sum.walkouts, "walked out" } }
  for i, b in ipairs(Layout.split(L.row, 3, 6)) do
    local f = facts[i]
    Draw.round(v.screen, b, 14, 0xf6dfb8)
    local icon = part(b, 0.25, 0.08, 0.5, 0.32)
    if f[1] == "coin" then Draw.picture(v.screen, "coin", icon, 0.967)
    else Draw.glyph(v.screen, f[1], icon.x + icon.w / 2, icon.y + icon.h / 2, math.min(icon.w, icon.h)) end
    Draw.text(v.screen, tostring(f[2]), part(b, 0.05, 0.4, 0.9, 0.34), 30)
    Draw.text(v.screen, f[3], part(b, 0.05, 0.74, 0.9, 0.2), 15, { font = "body" })
  end
  local names = {}
  for i, id in ipairs(sum.missed) do names[i] = Catalog.REGULARS[id].name end
  if #names > 1 then names[#names - 1] = names[#names - 1] .. " and " .. table.remove(names) end
  local body = #names > 0 and table.concat(names, ", ") .. " couldn't wait today, but will be back."
    or "Everyone who came in left with something sweet."
  for _, item in ipairs(v.g:shop()) do
    if item.offered and not item.owned and item.affordable then
      body = body .. "\nYou have enough for: " .. item.title .. "."
      break
    end
  end
  pinned(v, L.art, "doorway", s.finale, s.finale and "Your neighborhood cake" or sum.day < 6 and (7 - sum.day) .. " days to go" or "Tomorrow!")
  Draw.text(v.screen, body, L.body, 18, { font = "body", wrap = true })
end

function M.finale(v)
  local L = card(v, "One more cake", "The last customer has gone home.", "decorate", "Decorate the cake", v.act.decorate, true)
  for i, b in ipairs(Layout.split(L.row, 4, 8)) do bust(v.screen, Catalog.REGULAR_ORDER[i], "happy", b) end
  pinned(v, L.art, "doorway", nil, "The bakery's own door")
  Draw.text(v.screen, "The table by the museum window is laid and the regulars are all there. Pipe the arch, the heart window and the star above. Any frosting and toppings you like. No clock tonight.",
    L.body, 18, { font = "body", wrap = true })
end

function M.table(v)
  local s = v.g.s
  local L = Layout.table(v.W, v.H)
  scene(v, "bg_table", L.bg)
  -- Seen from the side like the stand it is on, so the drawing lies along the plate.
  local side = L.cake.side
  local cake = Draw.group(v.screen, L.cake.x, L.cake.y)
  gui.set_scale(cake, vmath.vector3(1, 0.62, 1))
  local top = Draw.pastry(cake, "cake", { x = -side / 2, y = -side / 2, w = side, h = side })
  Draw.icing(top, s.finale.frosting or "berry"):sync({ version = 0, segments = s.finale.strokes })
  Draw.bits(Draw.group(top, 0, 0), s.finale.bits)
  for i, id in ipairs(Catalog.REGULAR_ORDER) do v:bounce(bust(v.screen, id, "happy", L.regulars[i]), 8 + 4 * i) end
  paper(v.screen, L.caption)
  local a = s.finale.accuracy
  Draw.text(v.screen, (a >= 70 and "“That's our door! You can almost hear the bell.”" or a >= 40 and "“It's our door, all right. It leans just like the real one!”"
    or "“Is it a door? It's a very good cake.” Everyone wants a slice.") .. "\nYour cake is on the neighborhood table.",
    L.text, 18, { font = "body", wrap = true })
  v:button(v.screen, "next", "Close up", L.next, v.act.next, { color = "green", size = 20, guard = true })
end

---------------------------------------------------------------- cards over a screen

-- One wobbly heart under each nozzle, scored by the game's own rules.
local examples
local function wobble(wide)
  local t = Icing.new("heart", wide)
  for i, p in ipairs(Catalog.get("heart").paths[1].pts) do
    local d = 1 + 0.17 * math.sin(i * 0.55)
    t[i == 1 and "down" or "move"](t, p[1] * d, (p[2] - 12) * d + 12)
  end
  t:up()
  return t
end
local function nozzle_example(parent, b)
  examples = examples or { wobble(false), wobble(true) }
  for i, half in ipairs(Layout.split(b, 2, 8)) do
    Draw.round(parent, half, 10, 0xf0cf98)
    local side = math.min(half.h - 8, half.w * 0.55)
    local g = Draw.pastry(parent, "cookie", { x = half.x + 4, y = half.y + (half.h - side) / 2, w = side, h = side })
    -- The pale band is how far from the line icing still counts.
    Draw.band(g, "heart", Tuning.nozzle[i == 1 and "plain" or "wide"][2] * 2)
    Draw.piece(g, "berry", examples[i].segments)
    local words = { x = half.x + side + 8, y = half.y + 4, w = half.w - side - 12, h = half.h - 8 }
    Draw.text(parent, i == 1 and "Plain" or "Forgiving", part(words, 0, 0.12, 1, 0.3), 15, { font = "body" })
    Draw.text(parent, ("%d%%"):format(examples[i]:score().accuracy + 0.5), part(words, 0, 0.42, 1, 0.42), 24, { color = i == 2 and 0x4d7a2c or INK })
  end
end

local EFFECT = {
  nozzle = "Icing counts from farther off the line. The same wobbly heart with each:",
  pip = "Pip chats with the line, so patience drains at 0.6 of its speed: 48 seconds becomes 80.",
  scraper = "Once per order, lift off your last stroke and keep the rest.",
}
function M.shop(v)
  local L, s = Layout.shop(v.W, v.H), v.g.s
  local top = v.top
  dim(v, top)
  paper(top, L.panel)
  Draw.text(top, "Shop", L.title, 28, { left = true, color = WINE })
  coins(v, top, L.coins)
  v:button(top, "close", nil, L.close, v.act.close, { icon = "close" })
  local art = { nozzle = { "nozzle", 0.883 }, pip = { "pip_idle", ASPECT.pip_idle }, scraper = { "scraper", 1.24 } }
  for i, item in ipairs(v.g:shop()) do
    local o = L.offers[i]
    Draw.round(top, o.box, 14, 0xfae8c8)
    Draw.picture(top, art[item.id][1], o.art, art[item.id][2])
    Draw.text(top, item.title, o.title, 19, { left = true })
    Draw.text(top, EFFECT[item.id], o.text, 16, { left = true, top = true, font = "body", wrap = true })
    if o.example then nozzle_example(top, o.example) end
    local later = s.phase == "morning" and " · once open"
    local can = item.offered and not item.owned and item.affordable and not later
    local label = item.owned and "Yours" or not item.offered and "From day 5" or later and item.price .. later
      or can and "Buy · " .. item.price or item.price .. " · need " .. (item.price - s.coins) .. " more"
    v:button(top, "buy_" .. item.id, label, o.buy, function() v.act.buy(item.id) end,
      { color = item.owned and "green" or can and "yellow" or "gray", size = 17, off = not can })
  end
end

function M.book(v)
  local L, s = Layout.book(v.W, v.H), v.g.s
  local top = v.top
  dim(v, top)
  paper(top, L.panel)
  local practice = s.finale and (s.phase == "morning" or s.phase == "closed")
  Draw.text(top, "Pattern book", L.title, 26, { left = true, color = WINE })
  Draw.text(top, practice and "Tap a design to practice it." or s.finale and "Practice from the morning or closing card." or "Your best of each design. Practice opens after day 7.",
    L.sub, 15, { left = true, font = "body" })
  v:button(top, "close", nil, L.close, v.act.close, { icon = "close" })
  for i, id in ipairs(Catalog.ORDER) do
    local b, motif, best = L.cells[i], Catalog.get(id), s.book[id]
    local known = best or s.finale or motif.day <= s.day and id ~= "doorway"
    if practice then v:button(top, "practice_" .. id, nil, b, function() v.act.practice(id) end, { plain = true }) end
    Draw.round(top, b, 12, 0xf6dfb8)
    local side = math.min(b.w - 8, b.h - 42)
    local at = { x = b.x + (b.w - side) / 2, y = b.y + (b.h - 36 - side) / 2, w = side, h = side }
    if best then Draw.treat(top, at, { family = best.family or motif.family, frosting = best.frosting, bits = best.bits, strokes = best.strokes })
    else
      local group = Draw.pastry(top, motif.family, at)
      if known then Draw.ghost(group, id) end
    end
    Draw.text(top, known and motif.title or "Day " .. motif.day, { x = b.x + 4, y = b.y + b.h - 36, w = b.w - 8, h = 18 }, 15)
    Draw.text(top, best and ("best %d%%"):format(math.floor(best.accuracy + 0.5)) or known and "not yet piped" or "a surprise",
      { x = b.x + 4, y = b.y + b.h - 19, w = b.w - 8, h = 16 }, 13, { font = "body" })
  end
end

function M.pause(v)
  local L, set = Layout.pause(v.W, v.H), v.g.s.settings
  local top = v.top
  dim(v, top)
  paper(top, L.panel)
  Draw.text(top, "The shop is waiting", L.title, 26, { color = WINE })
  local rows = { { "mute", "Mute the bakery" }, { "reduced_motion", "Less motion" }, { "high_contrast", "Bold guide line" } }
  for i, row in ipairs(rows) do
    local b, on = L.toggles[i], set[row[1]]
    v:button(top, row[1], nil, b, function() v.act.toggle(row[1]) end, { plain = true })
    Draw.round(top, b, 14, 0xf6dfb8)
    Draw.text(top, row[2], { x = b.x + 14, y = b.y, w = b.w - 130, h = b.h }, 17, { left = true })
    Draw.text(top, on and "On" or "Off", { x = b.x + b.w - 112, y = b.y, w = 36, h = b.h }, 16, { font = "body" })
    Draw.kit(top, on and "toggle_on" or "toggle_off", { x = b.x + b.w - 68, y = b.y + b.h / 2 - 14, w = 56, h = 28 })
  end
  Draw.text(top, "Tap a customer and make the picture over their head.\nYou can swap customers any time: what you have made is kept.",
    part(L.help, 0, 0, 1, 0.6), 18, { font = "body", wrap = true })
  local phase, a = v.g.s.phase, v.g.s.active
  if phase == "morning" or phase == "open" or phase == "piping" and not a.finale then
    v:button(top, "teach", "Show me how", part(L.help, 0.1, 0.64, 0.8, 0.36), v.act.teach, { color = "cream", size = 18 })
  end
  v:button(top, "leave", "Leave the bakery", L.leave, v.act.leave, { color = "cream", size = 17 })
  v:button(top, "resume", "Back to it", L.resume, v.act.close, { color = "yellow", size = 20 })
end

-- What a practice attempt was worth.
function M.practiced(v)
  local r = v.practiced
  local L = Layout.pause(v.W, v.H)
  local top, p = v.top, L.panel
  dim(v, top)
  paper(top, p)
  Draw.text(top, r.improved and "Your best yet!" or "Nicely practiced", L.title, 26, { color = WINE })
  local a = v.g.s.active
  local best = v.g.s.book[a.motif]
  local shown = { { "This time", r.accuracy, { family = a.work.base, frosting = a.work.frosting, bits = a.work.bits, strokes = v.g.trace.segments } },
    { "Your best", r.best, { family = best.family or a.family, frosting = best.frosting, bits = best.bits, strokes = best.strokes } } }
  local area = { x = p.x + 20, y = p.y + 56, w = p.w - 40, h = math.min(L.leave.y, L.resume.y) - p.y - 66 }
  for i, b in ipairs(Layout.split(area, 2, 12)) do
    local side = math.min(b.w, b.h - 52)
    Draw.treat(top, { x = b.x + (b.w - side) / 2, y = b.y + (b.h - 52 - side) / 2, w = side, h = side }, shown[i][3])
    Draw.text(top, shown[i][1], { x = b.x, y = b.y + b.h - 50, w = b.w, h = 20 }, 16, { font = "body" })
    Draw.text(top, ("%d%%"):format(math.floor(shown[i][2] + 0.5)), { x = b.x, y = b.y + b.h - 30, w = b.w, h = 30 }, 26)
  end
  v:button(top, "again", "Try again", L.resume, v.act.again, { color = "yellow", size = 20 })
  v:button(top, "done", "Put it away", L.leave, v.act.leave_practice, { color = "cream", size = 17 })
end

return M

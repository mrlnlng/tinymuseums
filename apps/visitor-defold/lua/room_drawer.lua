-- The personal room's catalog drawer (F1-A) and its phone layouts (F12-A/B/C), as data and geometry.
-- Pure: no Defold calls, so the tabs, badges and every layout are unit tested under test/run.lua.
--
-- The drawer is a bottom panel with a block of ten picture-only tabs on its left, the items in two
-- scrolling rows, and the put-away basket at the right end. Upright phones keep the bottom panel at
-- about 30% of the screen with a scrolling tab column; landscape and short phones move the same
-- drawer to the right side, with two tile columns and a tall basket. While an item is dragged the
-- drawer ducks to a thin strip and the basket stays as the drop target.
local Catalog = require "lua.catalog"
local M = {}

M.PAD = 8
M.HEADER = 34
M.MIN_TILE = 64

-- Ten picture tabs. `icon` is real art from the room atlas (texture "room") or the decor atlas.
M.TABS = {
  { id = "all", label = "All", icon = "sparkle", texture = "decor" },
  { id = "furniture", label = "Furniture", icon = "prop-armchair", texture = "room" },
  { id = "wall", label = "Wall things", icon = "prop-portrait-otter", texture = "room" },
  { id = "small", label = "Small things", icon = "prop-mug", texture = "room" },
  { id = "plants", label = "Plants", icon = "prop-plant", texture = "room" },
  { id = "rugs", label = "Rugs", icon = "prop-lily-stitch-rug", texture = "room" },
  { id = "lights", label = "Lights", icon = "prop-reading-lamp", texture = "room" },
  { id = "wallpaper", label = "Wallpaper", icon = "swatch-wallpaper-pink-stripes", texture = "decor" },
  { id = "floors", label = "Floors", icon = "floor", texture = "room" },
  { id = "trophies", label = "Trophies", icon = "prop-fish-star-snapper", texture = "room" },
}

M.TAB_BY_ID = {}
for i, tab in ipairs(M.TABS) do M.TAB_BY_ID[tab.id] = tab; tab.index = i end

-- The four starter themes (F10-B): a picture card each, drawn from real art. The model lane applies
-- them (the GUI only chooses and confirms).
M.THEMES = {
  { id = "cozy", label = "Cozy", wallpaper = "wallpaper-peach-stripes", props = { "armchair", "reading-lamp", "lily-stitch-rug" } },
  { id = "ocean", label = "Ocean", wallpaper = "wallpaper-blue-floral", props = { "fish-star-snapper", "fish-crab", "moonwake-rug" } },
  { id = "garden", label = "Garden", wallpaper = "wallpaper-cream", props = { "plant", "tulip-vase", "pressed-fern" } },
  { id = "museum", label = "Museum", wallpaper = "wallpaper-ornate", props = { "column", "gold-frame", "ammonite-display" } },
}

local function is_prop(ref) return Catalog.ITEMS["prop:" .. ref] ~= nil end

-- Which tab a prop belongs to. Grouped by what it is, not by room (Toca, F1).
function M.tab_of(ref)
  return require("lua.decorate").tabOf(ref)
end

-- The GUI hands the generated spec in once (lua/cozy_spec.lua); cards use it when present.
function M.use_spec(spec) M.spec = spec end

function M.tab(id) return M.TAB_BY_ID[id] end

function M.label(ref)
  local name = ref:gsub("-", " ")
  return name:sub(1, 1):upper() .. name:sub(2)
end

-- The Keep it? chip's title. A free finish is still a try-on, but it has no price to show.
function M.keep_label(price)
  local p = tonumber(price)
  if not p or p <= 0 then return "Keep it?" end
  return ("Keep it? %d"):format(p)
end

-- The art a tile draws: the real prop picture, a finish swatch, or the floor itself.
function M.art_for(kind, ref)
  if kind == "floor" or kind == "prop" then return "prop-" .. ref, "room" end
  if kind == "finish" then
    if ref:match("^wallpaper%-") or ref:match("^baseboard%-") then return "swatch-" .. ref, "decor" end
    return "swatch-" .. ref, "decor"
  end
  return nil, nil
end

-- Cards for a tab. view is decor.lua's Shared.view:
--   items (wallet ids), placements, new_refs, balance, is_member.
-- o: label(ref), price(item), spec, refs (all catalog prop refs in order), is_member.
function M.cards(view, tab, o)
  view, o = view or {}, o or {}
  local spec = o.spec or M.spec or {}
  local counts = require("lua.room_ui").counts(view.items)
  local placed = {}
  local finish_at = {}
  for _, p in ipairs(view.placements or {}) do
    if p.kind == "prop" then placed[p.ref] = (placed[p.ref] or 0) + 1
    elseif p.kind == "finish" then finish_at[p.zone] = p.ref end
  end
  local label = o.label or M.label
  local price = o.price or function(item) local it = Catalog.ITEMS[item] return it and it.price or nil end
  local member = o.is_member ~= nil and o.is_member or view.is_member
  local out = {}
  local function add_prop(ref)
    local known = is_prop(ref)
    local owned = (counts["prop:" .. ref] or 0) > 0
    local count = counts["prop:" .. ref] or 0
    local inroom = placed[ref] or 0
    local item = "prop:" .. ref
    -- Earned things (Pond fish, keepsakes) are not for sale; only owned ones appear.
    if not owned and not (member and known and Catalog.is_buyable(item)) then return end
    local cost = price(item)
    out[#out + 1] = {
      kind = "prop", ref = ref, item = item, tab = M.tab_of(ref), label = label(ref),
      owned = owned, count = count, placed = inroom, allout = owned and count > 0 and inroom >= count,
      new = view.new_refs and view.new_refs[ref] == true,
      price = owned and nil or cost,
      art = "prop-" .. ref, texture = "room", aspect = (spec.aspect or {})[ref],
    }
  end
  local function add_finish(zone, ref)
    local owned = (counts["finish:" .. ref] or 0) > 0
    local current = finish_at[zone] == ref
    if not owned and not (member and Catalog.ITEMS["finish:" .. ref]) then return end
    out[#out + 1] = {
      kind = "finish", zone = zone, ref = ref, item = "finish:" .. ref, tab = zone == "flooring" and "floors" or "wallpaper",
      label = label(ref), owned = owned or current, count = counts["finish:" .. ref] or 0,
      placed = current and 1 or 0, current = current, allout = false,
      price = owned and nil or price("finish:" .. ref),
      art = "swatch-" .. ref, texture = "decor",
    }
  end
  local function add_floor(ref)
    local zoneSpec = spec.finishes and spec.finishes.flooring
    local default = zoneSpec and zoneSpec.default or "floor-oak"
    local owned = ref == "floor-oak" or (counts["finish:" .. ref] or 0) > 0
    local current = finish_at.flooring == ref or (finish_at.flooring == nil and ref == default)
    owned = owned or current
    local cost
    if not owned then cost = price("finish:" .. ref) end
    out[#out + 1] = {
      kind = "floor", zone = "flooring", ref = ref, item = "finish:" .. ref, tab = "floors", label = label(ref),
      owned = owned, count = counts["finish:" .. ref] or 0, placed = current and 1 or 0,
      current = current, allout = false, price = cost,
      art = ref == "floor-oak" and "floor" or ref, texture = "room",
    }
  end

  if tab == "wallpaper" then
    for _, zone in ipairs({ "wallpaper", "baseboard" }) do
      local zoneSpec = spec.finishes and spec.finishes[zone]
      for _, ref in ipairs(zoneSpec and zoneSpec.ids or {}) do add_finish(zone, ref) end
    end
  elseif tab == "floors" then
    local zoneSpec = spec.finishes and spec.finishes.flooring
    for _, ref in ipairs(zoneSpec and zoneSpec.ids or {}) do add_floor(ref) end
  else
    local refs = o.refs
    if not refs then
      refs = {}
      for _, item in ipairs(Catalog.ORDER) do
        local ref = item:match("^prop:(.+)$")
        if ref then refs[#refs + 1] = ref end
      end
    end
    for _, ref in ipairs(refs) do
      if (spec.aspect or {})[ref] ~= nil then
        local which = M.tab_of(ref)
        if tab == "all" or which == tab then add_prop(ref) end
      end
    end
  end
  -- Owned things first (so a first-time player sees what they can use), then catalog order.
  local order = {}
  for i, c in ipairs(out) do order[c] = i end
  table.sort(out, function(a, b)
    if a.owned ~= b.owned then return a.owned end
    if (a.price or 0) ~= (b.price or 0) and not a.owned then return (a.price or 0) < (b.price or 0) end
    return order[a] < order[b]
  end)
  return out
end

function M.empty_text(tab, has_owned)
  if tab == "wallpaper" then return "No wallpapers to show yet." end
  if tab == "floors" then return "Floor finishes are still being painted." end
  if not has_owned then return "Nothing here yet. Visit the shop, or catch a fish in the Pond." end
  if tab == "all" then return "Everything you own is already out in the room." end
  return "Nothing of that kind left to place."
end

-- The drawer's geometry, in CSS px with y down. o: phone, side, duck, safe {left,right,bottom}.
function M.layout(W, H, o)
  o = o or {}
  local safe = o.safe or {}
  local pad = M.PAD
  local L = { mode = o.side and "side" or "bottom", duck = o.duck == true, phone = o.phone == true, W = W, H = H }

  if L.duck then
    if L.mode == "side" then
      local w = 76
      L.panel = { x = W - w - (safe.right or 0), y = 0, w = w, h = H }
      -- The strip's basket sits in the same corner as the chat button (main/presence/chat.lua:
      -- ~48 CSS px, ~15 off the bottom). Lift it clear so the drop target is never under chat.
      L.basket = { x = L.panel.x + (w - 64) / 2, y = H - 64 - 12 - M.CHAT_LIFT - (safe.bottom or 0), w = 64, h = 64 }
    else
      local h = 64 + (safe.bottom or 0)
      L.panel = { x = 0, y = H - h, w = W, h = h }
      L.basket = { x = W - 64 - 12 - (safe.right or 0), y = H - h + (h - 64 - (safe.bottom or 0)) / 2, w = 64, h = 64 }
    end
    L.tabs, L.tab_area, L.grid = {}, nil, nil
    L.basket_label = { x = L.basket.x + 32, y = L.basket.y + L.basket.h + 2 }
    return L
  end

  if L.mode == "side" then
    local w = math.min(300, math.max(238, math.floor(W * 0.34)))
    w = math.min(w, W - 220)
    L.panel = { x = W - w - (safe.right or 0), y = 0, w = w, h = H }
    -- A sideways phone keeps the house and gear over the room's top-right corner: the drawer's own
    -- content starts below them, so the title, save dot and first cards are never under the gear.
    local top = 8 + (o.top_inset or 0)
    local rail = 64
    -- A thumb's target: 58 was 40.6 CSS px on an 844x390 phone after the panel boost. 64 is 44.8.
    local tabs_w = 64
    L.tab_area = { x = L.panel.x + 6, y = top, w = tabs_w, h = H - 2 * top - (safe.bottom or 0) }
    L.tab_cols, L.tab_w = 1, tabs_w
    L.tab_gap = 5
    -- A thumb's target on every short phone: 64 layout px is 44.8 CSS px after the panel boost. The
    -- rail scrolls (tab_scroll_max) when four of those do not fit in the drawer's height.
    L.tab_h = 64
    L.tab_rows = math.max(1, math.floor((L.tab_area.h + L.tab_gap) / (L.tab_h + L.tab_gap)))
    L.tab_scroll_max = math.max(0, 10 * (L.tab_h + L.tab_gap) - L.tab_gap - L.tab_area.h)
    local gx = L.tab_area.x + tabs_w + 8
    L.gap = 6
    L.cols = 2
    local gw = L.panel.x + w - 10 - gx
    L.tile = math.min(84, math.floor((gw - L.gap) / 2), math.floor((L.tab_area.h - 2 * L.gap) / 3))
    L.basket = { x = L.panel.x + (w - rail) / 2, y = H - 64 - 20 - (safe.bottom or 0), w = rail, h = 64 }
    -- Themes is a button too: 52 was 36.4 CSS px on an 844x390 phone. 64 is 44.8.
    L.themes = { x = L.basket.x, y = L.basket.y - 8 - 64, w = rail, h = 64 }
    -- Keep the three-row grid only when it fits above the Themes + basket rail (a short sideways
    -- phone drops to two rows rather than drawing the rail over the tiles).
    local room_for_rows = H - (top + 22) - 150 - (safe.bottom or 0)
    L.rows = math.max(2, math.min(3, math.floor((room_for_rows + L.gap) / (L.tile + L.gap))))
    L.grid = { x = gx, y = top + 22, w = L.tile * 2 + L.gap, h = L.rows * L.tile + (L.rows - 1) * L.gap }
    L.header = { x = gx, y = top, w = L.panel.x + w - 10 - gx, h = 20 }
    -- The save dot keeps clear of the top-right chrome (the house/gear sit over the drawer's corner).
    L.dot = { x = L.panel.x + w - 100, y = top + 6, w = 10, h = 10 }
    L.status = { x = L.panel.x + 10, y = top + 6, w = w - 36 }
    L.basket_label = { x = L.basket.x + rail / 2, y = L.basket.y + rail + 2 }
    L.themes_label = { x = L.themes.x + rail / 2, y = L.themes.y + L.themes.h + 1 }
    L.stars = nil
    return L
  end

  -- Bottom drawer: desktop and upright phone.
  local is_phone = L.phone
  local header = is_phone and 30 or M.HEADER
  local h
  if is_phone then
    h = math.floor(H * 0.32)
    h = math.max(236, math.min(h, 290)) + (safe.bottom or 0)
  else
    local room = H * 0.30 - header - 2 * pad
    local tile = math.max(M.MIN_TILE, math.min(84, math.floor((room - 8) / 2)))
    h = 2 * tile + 8 + header + 2 * pad
  end
  L.panel = { x = 0, y = H - h, w = W, h = h }
  local top = L.panel.y + pad
  local rail = is_phone and 68 or 76
  local right = W - pad - (safe.right or 0)
  if is_phone then
    L.tab_area = { x = pad, y = top, w = 76, h = h - 2 * pad }
    L.tab_cols, L.tab_w, L.tab_gap = 1, 76, 6
    L.tab_h = math.min(84, math.floor((L.tab_area.h - 2 * L.tab_gap) / 3))
    L.tab_rows = math.max(1, math.floor((L.tab_area.h + L.tab_gap) / (L.tab_h + L.tab_gap)))
    L.gap = 6
    L.rows, L.cols = 2, 2
    local gx = L.tab_area.x + L.tab_w + 10
    local gw = right - rail - 10 - gx
    L.grid = { x = gx, y = top + header + 4, w = gw, h = 2 * math.min(84, math.floor((L.tab_area.h - header - 8 - L.gap) / 2)) + L.gap }
    L.tile = math.min(84, math.floor((L.grid.h - L.gap) / 2))
    L.grid.h = 2 * L.tile + L.gap
    L.header = { x = gx, y = top, w = right - rail - 10 - gx, h = header - 2 }
    L.themes = { x = right - rail, y = top, w = rail, h = 50 }
    L.basket = { x = right - rail, y = top + 50 + 8, w = rail, h = 64 }
  else
    L.tab_area = { x = pad + 2, y = top, w = 5 * 60 + 4 * 6, h = h - 2 * pad }
    L.tab_cols, L.tab_w, L.tab_gap = 5, 60, 6
    L.tab_h = math.min(72, math.floor((L.tab_area.h - L.tab_gap) / 2))
    L.tab_rows = 2
    L.tab_scroll_max = 0
    L.gap = 8
    L.rows, L.cols = 2, nil
    local gx = L.tab_area.x + L.tab_area.w + 12
    local gw = right - rail - 10 - gx
    L.tile = math.min(84, math.floor((h - 2 * pad - header - L.gap) / 2))
    L.grid = { x = gx, y = top + header, w = gw, h = 2 * L.tile + L.gap }
    L.header = { x = gx, y = top + 4, w = right - rail - 10 - gx, h = header - 4 }
    L.themes = { x = right - rail, y = top + 4, w = rail, h = 52 }
    L.basket = { x = right - rail, y = top + 4 + 52 + 8, w = rail, h = 64 }
  end
  L.tab_scroll_max = L.tab_scroll_max or math.max(0, 10 * (L.tab_h + L.tab_gap) - L.tab_gap - L.tab_area.h)
  L.dot = { x = L.header.x + L.header.w - 14, y = L.header.y + 6, w = 10, h = 10 }
  L.status = { x = L.header.x, y = L.header.y + 6, w = math.max(0, L.header.w - 24) }
  L.stars = (not is_phone) and { x = right - rail - 10 - 120, y = L.header.y + 3, w = 110, h = 20 } or nil
  L.basket_label = { x = L.basket.x + rail / 2, y = L.basket.y + 64 + 2 }
  L.themes_label = { x = L.themes.x + rail / 2, y = L.themes.y + L.themes.h + 1 }
  return L
end

-- A tab's rect. `scroll` is the vertical tab-column offset in phone/side layouts.
function M.tab_rect(L, i, scroll)
  if not L.tab_area then return nil end
  local cols, rows = L.tab_cols or 1, L.tab_rows or 2
  local col = (i - 1) % cols
  local row = math.floor((i - 1) / cols)
  local s = (cols == 1 and (scroll or 0) or 0)
  return {
    x = L.tab_area.x + col * (L.tab_w + (L.tab_gap or 6)),
    y = L.tab_area.y + row * (L.tab_h + (L.tab_gap or 6)) - s,
    w = L.tab_w, h = L.tab_h,
  }
end

-- A tile's rect; bottom layouts scroll sideways, side layouts scroll down.
function M.tile_rect(L, i, scroll)
  if not L.grid then return nil end
  scroll = scroll or 0
  if L.mode == "side" then
    local cols = L.cols or 2
    local col = (i - 1) % cols
    local row = math.floor((i - 1) / cols)
    return { x = L.grid.x + col * (L.tile + L.gap), y = L.grid.y + row * (L.tile + L.gap) - scroll, w = L.tile, h = L.tile }
  end
  local rows = L.rows or 2
  local col = math.floor((i - 1) / rows)
  local row = (i - 1) % rows
  return { x = L.grid.x + col * (L.tile + L.gap) - scroll, y = L.grid.y + row * (L.tile + L.gap), w = L.tile, h = L.tile }
end

-- How far the tiles can scroll for n cards.
function M.scroll_max(L, n)
  if not L.grid then return 0 end
  if L.mode == "side" then
    local cols = L.cols or 2
    local rows = math.ceil((n or 0) / cols)
    return math.max(0, rows * L.tile + math.max(0, rows - 1) * L.gap - L.grid.h)
  end
  local rows = L.rows or 2
  local cols = math.ceil((n or 0) / rows)
  return math.max(0, cols * L.tile + math.max(0, cols - 1) * L.gap - L.grid.w)
end

-- Visible columns/rows, for the tests and the scroll hint.
function M.visible(L)
  if not L.grid then return 0, 0 end
  return math.max(1, math.floor((L.grid.w + L.gap) / (L.tile + L.gap))),
    math.max(1, math.floor((L.grid.h + L.gap) / (L.tile + L.gap)))
end

-- The big round Decorate/Done button (F2-A/B). In edit mode it sits above the drawer.
function M.action(W, H, L, safe, edit)
  safe = safe or {}
  local d = 64
  if edit and L and L.panel then
    if L.mode == "side" then
      return { x = L.panel.x - 12 - d, y = H - 16 - d - (safe.bottom or 0), w = d, h = d }
    end
    return { x = W - 16 - d - (safe.right or 0), y = L.panel.y - 12 - d, w = d, h = d }
  end
  return { x = W - 16 - d - (safe.right or 0), y = H - M.CHAT_CLEAR - d - (safe.bottom or 0), w = d, h = d }
end
-- The chat button (main/presence/chat.lua: up to 56 px, 18 px off the bottom) owns the corner and is
-- drawn over this GUI, so the idle button sits 12 px above it.
M.CHAT_CLEAR = 18 + 56 + 12
-- On a sideways phone the chat disc's own corner (the drawer's duck strip) needs the same clearance
-- in the 600-tall layout: chat is ~48 CSS px tall with ~15 below it, about 78 layout px at s = 0.65.
M.CHAT_LIFT = 78

return M

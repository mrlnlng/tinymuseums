-- Personal room editor categories, inventory cards and layout in stage coordinates.
local Catalog = require "lua.catalog"
local Decorate = require "lua.decorate"
local Room = require "lua.room"
local RoomUI = require "lua.room_ui"
local M = {}

M.TABS = {
  { id = "furniture", label = "Furniture", icon = "tab_furniture" },
  { id = "wall", label = "Wall decor", icon = "tab_wall_decor" },
  { id = "surfaces", label = "Walls & floors", icon = "tab_walls_floors" },
  { id = "lights", label = "Lights", icon = "tab_lights" },
  { id = "plants", label = "Plants", icon = "tab_plants" },
}

M.TAB_BY_ID = {}
for i, tab in ipairs(M.TABS) do M.TAB_BY_ID[tab.id] = tab; tab.index = i end

-- The starter themes (F10-B): a picture card each, drawn from real art. The model lane applies
-- them (the GUI only chooses and confirms).
M.THEMES = {
  { id = "cozy", label = "Grandma’s Reading Nook", preview = "reading_preview", preview_aspect = 166 / 94,
    description = "Floral wallpaper, shelves full of books and a chair to settle into.", flavor = "A quiet corner for a good book." },
  { id = "ocean", label = "Coastal Beach House", preview = "coastal_preview", preview_aspect = 683 / 384,
    description = "Seafoam walls, sandy floors and a starfish door. Sea breeze included.", flavor = "Perfect for beachcombers and shell collectors." },
  { id = "garden", label = "Cottagecore Garden", preview = "garden_preview", preview_aspect = 683 / 384,
    description = "Mint florals, woodland stools and a little mushroom table.", flavor = "Bring the garden indoors." },
  { id = "space", label = "Starry Night", preview = "space_preview", preview_aspect = 683 / 384,
    description = "Starfield walls, a moon lamp and a cozy blue beanbag.", flavor = "A room for staying up with the stars." },
  { id = "museum", label = "Gallery of Olympus", preview = "olympus_preview",
    description = "Ornate paper, gold frames and a display of small treasures.", flavor = "Make room for a personal collection." },
}

local function is_prop(ref) return Catalog.ITEMS["prop:" .. ref] ~= nil end

-- Which tab a prop belongs to. Grouped by what it is, not by room (Toca, F1).
function M.tab_of(ref)
  local category = Decorate.tabOf(ref)
  if category == "trophies" then return "wall" end
  if category == "small" or category == "rugs" then return "furniture" end
  return category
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

-- Cards for a tab. view is decor.lua's Shared.view:
--   items (wallet ids), placements, new_refs, balance, is_member.
-- o: label(ref), price(item), spec, refs (all catalog prop refs in order), is_member, market.
-- The drawer holds what the member owns and has not put out. market: everything sold instead, each with its
-- price and how many they have; what is kept once (a wall, a floor, an original) is marked as theirs and last.
function M.cards(view, tab, o)
  view, o = view or {}, o or {}
  local spec = o.spec or M.spec or {}
  local counts = RoomUI.counts(view.items)
  local placed = {}
  local finish_at = {}
  for _, p in ipairs(view.placements or {}) do
    if p.kind == "prop" then placed[p.ref] = (placed[p.ref] or 0) + 1
    elseif p.kind == "finish" then finish_at[p.zone] = p.ref end
  end
  local label = o.label or M.label
  local price = o.price or function(item) local it = Catalog.ITEMS[item] return it and it.price or nil end
  local member = o.is_member
  if member == nil then member = view.is_member end
  local out = {}
  local market = o.market == true
  local function add_prop(ref)
    local known = is_prop(ref)
    local owned = (counts["prop:" .. ref] or 0) > 0
    local count = counts["prop:" .. ref] or 0
    if Decorate.isRetired(ref) then return end
    local item = "prop:" .. ref
    if market then
      owned = owned or placed[ref] ~= nil
      count = math.max(count, placed[ref] or 0)
      -- Earned things (Pond fish, keepsakes) are not for sale, nor is what a room started with.
      if not (member and known and Catalog.is_buyable(item)) or owned and Catalog.ITEMS[item].starter then return end
    else
      count = count - (placed[ref] or 0)
      if count <= 0 then return end
    end
    local cost = price(item)
    local again = market and owned and Catalog.can_buy_again(item)
    out[#out + 1] = {
      kind = "prop", ref = ref, item = item, tab = M.tab_of(ref), label = label(ref),
      owned = owned, count = count,
      market = market or nil, new = not market and view.new_refs and view.new_refs[ref] == true,
      again = again or nil, price = (not owned or again) and cost or nil,
      art = Room.prop_image(ref), texture = "room", aspect = (spec.aspect or {})[ref],
    }
  end
  local function add_finish(zone, ref)
    if Decorate.isRetiredFinish(ref) then return end
    local current = (finish_at[zone] or spec.finishes[zone].default) == ref
    local owned = current or (counts["finish:" .. ref] or 0) > 0
    local sold = Catalog.ITEMS["finish:" .. ref]
    if market and (not (member and sold) or owned and sold.starter) or not market and not owned then return end
    out[#out + 1] = {
      kind = "finish", zone = zone, ref = ref, item = "finish:" .. ref, tab = "surfaces",
      label = label(ref), owned = owned or current, count = counts["finish:" .. ref] or 0,
      market = market or nil, current = current,
      price = not owned and price("finish:" .. ref) or nil,
      art = "surface-" .. ref, texture = "editor",
    }
  end
  local function add_floor(ref)
    if Decorate.isRetiredFinish(ref) then return end
    local zoneSpec = spec.finishes and spec.finishes.flooring
    local default = zoneSpec and zoneSpec.default or "floor-oak"
    local owned = ref == "floor-oak" or (counts["finish:" .. ref] or 0) > 0
    local current = finish_at.flooring == ref or (finish_at.flooring == nil and ref == default)
    owned = owned or current
    local cost
    if not owned then cost = price("finish:" .. ref) end
    local sold = Catalog.ITEMS["finish:" .. ref]
    if market and (not (member and sold) or owned and sold.starter) or not market and not owned then return end
    out[#out + 1] = {
      kind = "floor", zone = "flooring", ref = ref, item = "finish:" .. ref, tab = "surfaces", label = label(ref),
      market = market or nil, owned = owned, current = current, price = cost,
      art = "surface-" .. ref, texture = "editor",
    }
  end

  if tab == "surfaces" then
    for _, zone in ipairs({ "wallpaper", "baseboard" }) do
      local zoneSpec = spec.finishes and spec.finishes[zone]
      for _, ref in ipairs(zoneSpec and zoneSpec.ids or {}) do add_finish(zone, ref) end
    end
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
  if not market then return out end
  -- For sale first, walls and floors in their groups and things by price; then what is already theirs.
  local order = {}
  for i, c in ipairs(out) do order[c] = i end
  table.sort(out, function(a, b)
    local mine, other = a.owned and not a.again, b.owned and not b.again
    if mine ~= other then return other end
    if tab ~= "surfaces" and (a.price or 0) ~= (b.price or 0) then return (a.price or 0) < (b.price or 0) end
    return order[a] < order[b]
  end)
  return out
end

function M.empty_text(market)
  if market then return "The market is closed right now. Try again soon!" end
  return "Nothing left to put out here. Tap the market to find more!"
end

-- The market's sign, "Market" and the balance: at the end of the tab line, or above it where the tabs fill it.
function M.sign_rect(L, w)
  if not L.tab_area then return nil end
  local h, right = 38 * L.scale, L.panel.x + L.panel.w - 14 * L.scale
  local beside = right - w >= L.tab_area.x + L.tab_area.w + 10 * L.scale
  return { x = right - w, y = (beside and L.panel.y or L.tab_area.y) - h - 8 * L.scale, w = w, h = h }
end

function M.layout(W, H, o)
  o = o or {}
  local safe = o.safe or {}
  local k = math.max(0.72, math.min(W / 1366, H / 768))
  local left = (safe.left or 0) + 14 * k
  local right = W - (safe.right or 0) - 14 * k
  local bottom = H - (safe.bottom or 0) - 10 * k
  local target = o.min_target or 0
  local L = { mode = "bottom", duck = o.duck == true, W = W, H = H, scale = k }
  local function rect(x, y, w, h) return { x = x, y = y, w = w, h = h } end
  local compact = right - left < 580
  local rail = math.max((compact and 64 or 72) * k, target)
  local rail_h = math.max((compact and 72 or 80) * k, target)
  local inset = (compact and 14 or 30) * k
  local gap = 12 * k
  if L.duck then
    L.panel = rect(left, bottom - rail_h - 16 * k, right - left, rail_h + 16 * k)
    L.basket = rect(right - inset - rail, bottom - rail_h - 8 * k, rail, rail_h)
    return L
  end

  local tile = math.max(104 * k, target)
  -- Keep both rows on short screens and leave room above the tabs for the placement area.
  local tile_h = math.max(math.min(112 * k, H * 0.17), target)
  local grid_h = 2 * tile_h + gap
  local panel_h = grid_h + (compact and 32 or 56) * k
  L.panel = rect(left, bottom - panel_h, right - left, panel_h)
  L.tile, L.tile_h, L.gap, L.rows = tile, tile_h, gap, 2
  local grid_y = L.panel.y + (panel_h - grid_h) / 2
  local rail_y = L.panel.y + (panel_h - rail_h) / 2
  L.basket = rect(right - inset - rail, compact and (rail_y + (rail_h + gap) / 2) or rail_y, rail, rail_h)
  L.themes = rect(compact and L.basket.x or (L.basket.x - gap - rail),
    compact and (rail_y - (rail_h + gap) / 2) or rail_y, rail, rail_h)
  L.divider = rect(L.themes.x - (compact and 0 or 18) * k, rail_y, 2 * k, rail_h)
  if compact then L.divider = nil end
  -- An arrow on each side of the cards. The drawn disc can be narrower than the area a finger can press.
  local disc = (compact and 42 or 56) * k
  local press_w, press_h = math.max(disc, target), math.max(62 * k, target)
  local lane = compact and 2 * k or 12 * k
  local prev_x, next_x = left + lane, L.themes.x - (compact and 3 or 34) * k - disc
  local arrow_y = L.panel.y + (panel_h - press_h) / 2
  L.arrow = disc
  L.prev = rect(math.max(left, prev_x - (press_w - disc)), arrow_y, press_w, press_h)
  L.next = rect(math.min(next_x, L.themes.x - press_w), arrow_y, press_w, press_h)
  L.prev_disc = rect(prev_x, arrow_y, disc, press_h)
  L.next_disc = rect(next_x, arrow_y, disc, press_h)
  local grid_x = prev_x + disc + (compact and 3 or 8) * k
  L.grid = rect(grid_x, grid_y, next_x - (compact and 3 or 8) * k - grid_x, grid_h)
  L.cols = math.max(compact and 3 or 1, math.floor((L.grid.w + gap) / (tile + gap)))
  L.tile = math.min(tile, (L.grid.w - (L.cols - 1) * gap) / L.cols)
  -- The columns spread to the grid's edge, so a full page has no gap at its end.
  L.step = (L.grid.w - L.tile) / math.max(1, L.cols - 1)
  L.page = L.step * L.cols

  L.tab_axis, L.tab_w, L.tab_h, L.tab_gap = "x", 140 * k, math.max(80 * k, target + 20 * k), 8 * k
  if compact then L.tab_w = 108 * k; L.tab_gap = 4 * k end
  L.tab_extra = compact and 0 or 10 * k
  L.line_join = 10 * k
  local line_x = left + inset
  local line_y = L.panel.y + L.line_join - L.tab_h
  local content_w = #M.TABS * (L.tab_w + L.tab_gap) - L.tab_gap + L.tab_extra
  L.tab_area = rect(line_x, line_y, math.min(content_w, right - line_x - 8 * k), L.tab_h)
  L.tab_line = L.tab_area
  L.tab_scroll_max = math.max(0, content_w - L.tab_area.w)
  local top = (safe.top or 0)
  L.undo = rect(left, top + 24 * k, math.max(60 * k, target), math.max(66 * k, target))
  L.redo = rect(left + L.undo.w + 10 * k, L.undo.y, L.undo.w, L.undo.h)
  local save_w = math.max(76 * k, target)
  L.done = rect(right - save_w - 10 * k, top + 14 * k, save_w, math.max(86 * k, target))
  L.actions_row = rect(left, top + 14 * k, right - left, math.max(L.done.h, 10 * k + L.undo.h))
  return L
end

-- The tabs sit above the panel and also cover the room while the drawer is open.
function M.room_edge(L)
  return L.tab_area and math.min(L.panel.y, L.tab_area.y) or L.panel.y
end

-- A tab's rect. Bottom drawers scroll sideways; side drawers scroll the vertical rail.
function M.tab_rect(L, i, scroll, active)
  if not L.tab_area then return nil end
  local k = L.scale
  local extra = L.tab_extra
  local on = active == i
  local x = L.tab_area.x + (i - 1) * (L.tab_w + L.tab_gap) - (scroll or 0)
  if active and active < i then x = x + extra end
  return { x = x, y = L.tab_area.y + (on and 0 or 10 * k), w = L.tab_w + (on and extra or 0),
    h = L.tab_h - (on and 0 or 10 * k) }
end

-- A tile's rect: the top row fills first, then the one under it, then the next page.
function M.tile_rect(L, i, scroll)
  if not L.grid then return nil end
  scroll = scroll or 0
  local on_page = L.cols * L.rows
  local page, at = math.floor((i - 1) / on_page), (i - 1) % on_page
  local col, row = at % L.cols, math.floor(at / L.cols)
  return { x = L.grid.x + page * L.page + col * L.step - scroll, y = L.grid.y + row * (L.tile_h + L.gap), w = L.tile, h = L.tile_h }
end

-- The picture inside a tile, inset so the badges have room.
function M.tile_art(tile, inset)
  inset = inset or 10
  return { x = tile.x + inset, y = tile.y + inset, w = math.max(0, tile.w - 2 * inset), h = math.max(0, tile.h - 2 * inset) }
end

-- How far the tiles can scroll for n cards.
function M.scroll_max(L, n)
  if not L.grid then return 0 end
  return math.max(0, math.ceil((n or 0) / (L.cols * L.rows)) - 1) * L.page
end

-- Visible columns/rows, for the tests and the scroll hint.
function M.visible(L)
  if not L.grid then return 0, 0 end
  return L.cols, L.rows
end

-- Idle roller stays above the live toolbar when it is present.
function M.action(W, H, safe, tidy, toolbar_band)
  local k = math.max(0.65, math.min(W / 1366, H / 768))
  local size = (tidy and 84 or 104) * k
  local bottom = H - math.max((safe.bottom or 0) + 20 * k, (toolbar_band or 0) + 12)
  return { x = W - (safe.right or 0) - 26 * k - size,
    y = bottom - size, w = size, h = size }
end

return M

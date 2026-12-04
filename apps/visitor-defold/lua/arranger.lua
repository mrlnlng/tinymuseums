-- The hall arranger (rooms/decorate/HallArranger.tsx, opened from Museum.tsx's "Arrange hall"): the
-- hall-owner artist orders the paintings that hang in the hall, saves a draft and publishes it.
-- The order rules (decorate/logic.ts currentHallOrder, hallPlacements) and the card's layout in CSS px,
-- y down (museum.css .arranger-*, inside MinigameFrame's .sketchbook card), checked against the web's
-- boxes at 390x844 (test/arranger_test.lua). No Defold calls.
local M = {}

-- logic.ts paintingOrder / currentHallOrder: the paintings by x (then id). The working copy is
-- the draft once one was saved (draftVersion > 0), even when that draft is empty: taking every
-- painting down must not fall back to the published hall. Without a version, an empty draft means
-- "never saved", as the older callers assumed.
function M.current_order(draft, published, draftVersion)
  local version = tonumber(draftVersion)
  local use_draft = version ~= nil and version > 0 or version == nil and type(draft) == "table" and #draft > 0
  local source = use_draft and (type(draft) == "table" and draft or {}) or (type(published) == "table" and published or {})
  local list = {}
  for _, p in ipairs(source) do if p.kind == "painting" then list[#list + 1] = p end end
  table.sort(list, function(a, b)
    if a.x ~= b.x then return (a.x or 0) < (b.x or 0) end
    return tostring(a.id) < tostring(b.id)
  end)
  local order = {}
  for i, p in ipairs(list) do order[i] = p.ref end
  return order
end

-- core locations.ts startingRow: a hall that was never arranged (no saved draft, nothing
-- published) shows the studio floor's order, not an empty hall. /api/rooms/paintings already
-- returns the artist's flattened paintings in that order, so the first save adds to the hall
-- instead of leaving only the painting just placed. `framed` is the set of piece ids a fixed frame
-- already holds: those hang elsewhere, not here (the web's startingRow excludes them too).
function M.starting_order(paintings, framed)
  local order = {}
  for _, p in ipairs(type(paintings) == "table" and paintings or {}) do
    if type(p) == "table" and type(p.id) == "string" and not (framed and framed[p.id]) then
      order[#order + 1] = p.id
    end
  end
  return order
end

-- logic.ts hallPlacements: one wall painting every 10 units, its id from the piece's.
function M.placements(order)
  local out = {}
  for i, piece in ipairs(order) do
    out[i] = { id = "p-" .. piece:gsub("-", ""):sub(1, 12), kind = "painting", ref = piece, zone = "wall", x = (i - 1) * 10 }
  end
  return out
end

-- The draft body: { "placements": [...] }, the keys in the web's order.
function M.encode(order)
  local parts = {}
  for i, p in ipairs(M.placements(order)) do
    parts[i] = ('{"id":%q,"kind":"painting","ref":%q,"zone":"wall","x":%d}'):format(p.id, p.ref, p.x)
  end
  return '{"placements":[' .. table.concat(parts, ",") .. "]}"
end

local function copy(t) local c = {}; for i, v in ipairs(t) do c[i] = v end; return c end

-- move(index, delta): swapped with its neighbour; nil at either end.
function M.move(order, index, delta)
  local target = index + delta
  if target < 1 or target > #order then return nil end
  local next = copy(order)
  next[index], next[target] = next[target], next[index]
  return next
end

function M.remove(order, id)
  local next = {}
  for _, v in ipairs(order) do if v ~= id then next[#next + 1] = v end end
  return next
end

function M.add(order, id)
  for _, v in ipairs(order) do if v == id then return order end end
  local next = copy(order)
  next[#next + 1] = id
  return next
end

function M.unplaced(paintings, order)
  local placed, out = {}, {}
  for _, v in ipairs(order) do placed[v] = true end
  for _, p in ipairs(paintings or {}) do if not placed[p.id] then out[#out + 1] = p end end
  return out
end

-- The server's refusal (decorate/logic.ts reasonLabel lives in lua/decorate.lua).
M.SAVE_FAILED = "The hall could not be saved just now."
M.PUBLISH_FAILED = "The hall could not be published just now."
M.PAINTINGS_FAILED = "The paintings could not be loaded."
M.EMPTY_HALL = "Nothing is hanging yet. Add a painting below."
M.LOADING = "Loading paintings…"
M.ALL_PLACED = "Every painting is already in the hall."

M.ROW_H, M.ROW_GAP, M.HEADING_H, M.FOOTER_H = 44, 6, 16.5, 28.6
M.EMPTY_H = 16.8 -- .arranger-empty: one 12 px line at 1.4

-- The "Arrange hall" button (.arranger-open): 16 px from the left and the bottom; w is its label's width.
function M.open_button(W, H, label_w, safe_bottom)
  local w = label_w + 28 + 4
  return { x = 16, y = H - 16 - (safe_bottom or 0) - 27, w = w, h = 27 }
end

-- o: { placed, unplaced (row counts; nil while the paintings load), error_lines (0 when none) }.
-- Rows scroll inside their column: 24% of the height for the hall's, 18% for the ones to add
-- (museum.css max-width 560px), so each list has a viewport and its full content height.
function M.layout(W, H, o)
  local w = math.min(W - 32, 380, math.min(720, 0.94 * W))
  local inner = w - 28
  local function list(n, cap)
    if not n or n == 0 then return M.EMPTY_H, M.EMPTY_H, true end
    local full = n * M.ROW_H + (n - 1) * M.ROW_GAP
    return math.min(full, cap), full, false
  end
  local h1, full1, empty1 = list(o.placed, 0.24 * H)
  local h2, full2, empty2 = list(o.unplaced, 0.18 * H)
  local err_h = (o.error_lines or 0) > 0 and (14 + o.error_lines * 15.6) or 0
  local body = (err_h > 0 and err_h + 10 or 0) + (M.HEADING_H + 6 + h1) + 10 + (M.HEADING_H + 6 + h2) + 10 + M.FOOTER_H
  local h = 22 + 26 + 10 + body + 16
  local L = { card = { x = (W - w) / 2, y = (H - h) / 2, w = w, h = h } }
  local x, y = L.card.x + 14, L.card.y + 22
  L.header = { x = x, y = y, w = inner, h = 26 }
  L.title = { x = x + 66, y = y, w = inner - 66 - 22, h = 26 }
  L.close = { x = x + inner - 22, y = y, w = 22, h = 26 }
  y = y + 26 + 10
  if err_h > 0 then L.error = { x = x, y = y, w = inner, h = err_h }; y = y + err_h + 10 end
  L.heading1 = { x = x, y = y, w = inner, h = M.HEADING_H }
  L.list1 = { x = x, y = y + M.HEADING_H + 6, w = inner - 2, h = h1, full = full1, empty = empty1 }
  y = y + M.HEADING_H + 6 + h1 + 10
  L.heading2 = { x = x, y = y, w = inner, h = M.HEADING_H }
  L.list2 = { x = x, y = y + M.HEADING_H + 6, w = inner - 2, h = h2, full = full2, empty = empty2 }
  y = y + M.HEADING_H + 6 + h2 + 10
  L.footer = { x = x, y = y, w = inner, h = M.FOOTER_H }
  return L
end

-- A row's parts, from its top left (.arranger-row: 1.5 px border, 5 / 6 px padding, 6 px gaps).
-- `index` is shown for the hall's rows; actions are the buttons' widths, right to left.
function M.row(r, has_index, button_ws)
  local x0, cy = r.x + 1.5 + 6, r.y + M.ROW_H / 2
  local out = { box = { x = r.x, y = r.y, w = r.w, h = M.ROW_H } }
  local x = x0
  if has_index then out.index = { x = x, y = cy - 5, w = 15, h = 10 }; x = x + 15 + 6 end
  out.thumb = { x = x, y = cy - 16, w = 40, h = 32 }
  x = x + 40 + 6
  local right = r.x + r.w - 1.5 - 6
  out.buttons = {}
  for i = #button_ws, 1, -1 do
    local bw = button_ws[i]
    out.buttons[i] = { x = right - bw, y = cy - 9.75, w = bw, h = 19.5 }
    right = right - bw - 3
  end
  out.name = { x = x, y = cy - 7.2, w = math.max(0, right + 3 - 6 - x), h = 14.4 }
  return out
end

return M

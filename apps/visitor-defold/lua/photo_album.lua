-- The photo album panel's pure parts (main/gui/album.gui_script): its layout in CSS px (y down) and its words.
local P = require "lua.pondphoto"
local TextInput = require "lua.text_input"
local M = {}

M.CELL, M.GAP, M.EDGE, M.STRIP = 176, 18, 8, 30 -- least polaroid width, space between, paper edge, caption strip
M.CAPTION_MAX = 120 -- packages/core/src/domain/pond-photos.ts

local PLACES = { hall = "Main hall", atelier = "Atelier", pond = "Pond", personal = "My room" }

-- The server's rows worth showing.
function M.photos(rows)
  local out = {}
  for _, r in ipairs(rows) do
    if type(r) == "table" and type(r.id) == "string" and type(r.url) == "string" then
      out[#out + 1] = {
        id = r.id, url = r.url, at = r.at, place = PLACES[r.place] and r.place or nil,
        caption = type(r.caption) == "string" and r.caption or nil,
      }
    end
  end
  return out
end

function M.caption(photo)
  if type(photo.caption) == "string" and photo.caption ~= "" then return photo.caption end
  local date, place = P.date_label(photo.at), PLACES[photo.place]
  if date == "" then return place or "" end
  return place and place .. " · " .. date or date
end

function M.fit_caption(value, width, measure)
  if measure(value) <= width then return value end
  local chars = TextInput.chars(value)
  local low, high = 0, #chars
  while low < high do
    local mid = math.floor((low + high + 1) / 2)
    if measure(table.concat(chars, "", 1, mid) .. "…") <= width then low = mid
    else high = mid - 1 end
  end
  return table.concat(chars, "", 1, low) .. "…"
end

-- Heading (or nil) and words for a state with no photos to show.
function M.message(state)
  if state == "loading" then return nil, "Opening your album…" end
  if state == "guest" then return "Your album", "Make an account or sign in to see the photos you took." end
  if state == "failed" then return "The album didn't open", "Check your connection and try again." end
  return "No photos yet", "Take one with your camera and it lands here."
end

-- A rect of the given aspect, centred in r with `pad` around it.
function M.contain(r, aspect, pad)
  local w, h = r.w - 2 * pad, r.h - 2 * pad
  if w / h > aspect then w = h * aspect else h = w / aspect end
  return { x = r.x + (r.w - w) / 2, y = r.y + (r.h - h) / 2, w = w, h = h }
end

-- The card, its title, the scrolling body, and the polaroids that show.
function M.layout(W, H, safe, count, scroll)
  safe = safe or {}
  local left, right = math.max(12, safe.left or 0), math.max(12, safe.right or 0)
  local top, bottom = math.max(12, safe.top or 0), math.max(12, safe.bottom or 0)
  local w, h = math.min(860, W - left - right), math.min(680, H - top - bottom)
  local card = { x = left + (W - left - right - w) / 2, y = top + (H - top - bottom - h) / 2, w = w, h = h }
  local pad = w < 420 and 14 or 22
  local close = { x = card.x + w - pad - 40, y = card.y + 10, w = 40, h = 40 }
  local body = { x = card.x + pad, y = card.y + 60, w = w - 2 * pad, h = h - 60 - 14 }
  local inner = 8 -- so a tilted corner is not cut by the clip
  local span = body.w - 2 * inner
  local cols = math.max(2, math.min(4, math.floor((span + M.GAP) / (M.CELL + M.GAP))))
  local cw = (span - (cols - 1) * M.GAP) / cols
  local pw = cw - 2 * M.EDGE
  local ch = M.EDGE + pw * 3 / 4 + M.STRIP
  local rows = math.ceil(count / cols)
  local total = rows * ch + math.max(0, rows - 1) * M.GAP + 2 * inner
  local max_scroll = math.max(0, total - body.h)
  scroll = math.max(0, math.min(max_scroll, scroll or 0))
  local cells = {}
  for i = 1, count do
    local col, row = (i - 1) % cols, math.floor((i - 1) / cols)
    local x, y = body.x + inner + col * (cw + M.GAP), body.y + inner + row * (ch + M.GAP) - scroll
    if y + ch > body.y and y < body.y + body.h then
      cells[#cells + 1] = { index = i, rect = { x = x, y = y, w = cw, h = ch },
        pic = { x = x + M.EDGE, y = y + M.EDGE, w = pw, h = pw * 3 / 4 } }
    end
  end
  return { card = card, title = { x = card.x + pad, y = card.y + 17 }, close = close, body = body, cols = cols, cells = cells,
    max_scroll = max_scroll, scroll = scroll }
end

return M

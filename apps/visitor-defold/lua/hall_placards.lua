-- The words with each painting (overlay.ts Placards, museum.css .placard / .placard-title): the artist's
-- line on the plaque under it, and the title written in script above it, seen being written once it is
-- well inside the view. World units throughout; px values are the web's CSS pixels. No Defold calls.
local M = {}

M.PLAQUE_W = 0.86        -- config.ts plaque.width
M.TITLE_W = 2.02         -- config.ts plaque.titleWidth
M.TITLE_GAP = 0.07       -- config.ts displayTitleGap
M.LINES = 5              -- .placard line-clamp
M.LEADING = { plaque = 1.25, title = 1.15 }
M.REVEAL = 0.9           -- seconds (.placard-title-ink transition)
M.INSET = 0.12           -- share of the view's width a title must be inside before it is written
M.PLAQUE_INK = { 0x6d / 255, 0x40 / 255, 0x2e / 255 } -- --plaque-ink
M.HALL_INK = { 0xfd / 255, 0xeb / 255, 0xc8 / 255 }   -- --hall-ink

-- Sizes for a view `view_w` world units across, shown `css_w` CSS pixels wide.
function M.sizes(view_w, css_w)
  local per_px = view_w / css_w
  local plaque_px = M.PLAQUE_W / per_px
  local title_px = M.TITLE_W / per_px
  return {
    plaque = { width = M.PLAQUE_W * 0.78, em = math.max(7, plaque_px * 0.058) * per_px },
    title = { width = M.TITLE_W, em = math.max(12, title_px * 0.069) * per_px },
    per_px = per_px,
  }
end

-- Where a painting { x, y, h } puts its title's bottom edge; a title taller than the room above it stays
-- 4 px under the view's top (overlay.ts place, anchor bottom).
function M.title_y(p, title_h, view_top, per_px)
  return math.min(p.y + p.h / 2 + M.TITLE_GAP, view_top - title_h - 4 * per_px)
end

-- text clamped to M.LINES lines as measured by lines_of(text) -> count, ending in an ellipsis when cut.
function M.clamp(text, lines_of)
  text = text or ""
  if lines_of(text) <= M.LINES then return text end
  local words = {}
  for w in text:gmatch("%S+") do words[#words + 1] = w end
  local lo, hi = 0, #words
  while lo < hi do
    local mid = math.floor((lo + hi + 1) / 2)
    if lines_of(table.concat(words, " ", 1, mid) .. "…") <= M.LINES then lo = mid else hi = mid - 1 end
  end
  return table.concat(words, " ", 1, lo) .. "…"
end

-- True once a title at x is inside the view's middle (camera_x, view_w), where it starts being written.
function M.in_middle(x, camera_x, view_w)
  return math.abs(x - camera_x) <= view_w * (0.5 - M.INSET)
end

-- How far through being written a title is `t` seconds after it started: the share of it shown, its
-- opacity and how far below its place it still stands (in ems). cubic-bezier(0.22, 1, 0.36, 1), close enough.
function M.reveal(t, still)
  if still then return 1, 1, 0 end
  local k = math.min(1, math.max(0, t / M.REVEAL))
  local e = 1 - (1 - k) ^ 4
  return e, e, 0.35 * (1 - e)
end

-- The first `share` of a title's characters (UTF-8 aware), at least one once started.
function M.prefix(text, share)
  local chars = {}
  for ch in text:gmatch("[%z\1-\127\194-\244][\128-\191]*") do chars[#chars + 1] = ch end
  local n = share <= 0 and 0 or math.max(1, math.floor(#chars * share + 0.5))
  return table.concat(chars, "", 1, math.min(n, #chars))
end

return M

-- The words with each painting (overlay.ts Placards, museum.css .placard / .placard-title): the artist's
-- line on the plaque under it, and the title written in script above it, seen being written once it is
-- well inside the view. World units throughout; px values are the web's CSS pixels. No Defold calls.
local Plan = require "lua.hall_plan"
local Hang = require("lua.hall_plan_data").hang
local M = {}

M.PLAQUE_W, M.PLAQUE_H = Hang.plaque_w * Plan.U, Hang.plaque_w * Hang.plaque_aspect * Plan.U
M.TITLE_W = 430 * Plan.U -- what is seen across on a phone, less a little
M.TITLE_EM = 21 * Plan.U -- as large beside the frame as the web's
M.TITLE_GAP = 0.07       -- config.ts displayTitleGap
M.LINES = 5              -- .placard line-clamp; sizes() lowers it where five do not fit the plaque
M.LEADING = { plaque = 1.25, title = 1.15 }
M.REVEAL = 0.9           -- seconds (.placard-title-ink transition)
M.INSET = 0.04            -- share of the view's width a title must be inside before it is written: a frame in sight has its name
M.PLAQUE_INK = { 0x6d / 255, 0x40 / 255, 0x2e / 255 } -- --plaque-ink
M.HALL_INK = { 0xfd / 255, 0xeb / 255, 0xc8 / 255 }   -- --hall-ink

-- The plaque's cream face (assets/hall/plaque.png): rows 5 to 367 of 400, so it stands 0.035 of the
-- plaque's height above the sprite's middle (the rest is the board's shadow). The words keep inside
-- FACE of the plaque's height (the face is 0.905 of it).
M.FACE = 0.9
M.FACE_LIFT = 0.035

-- How many plaque lines fit on the face at `em` (world units): n lines of 1.25em hold (1.25n - 0.25)em
-- of ink (no half-leading above the first or below the last). Five at most, as the web's line clamp.
-- Computers fit all five; on a phone the 8 px text floor makes five lines taller than the plaque (they
-- spilled over its top and bottom), so the words are clamped, with an ellipsis, to the lines that fit.
-- The whole description is in the viewer, which opens when the painting is tapped.
function M.lines_fit(plaque_h, em)
  local n = math.floor((M.FACE * plaque_h / em + 0.25) / M.LEADING.plaque + 1e-6)
  return math.max(1, math.min(5, n))
end

-- Sizes for a view `view_w` world units across, shown `css_w` CSS pixels wide. shrink: the sideways
-- phone's scene shrink (1 elsewhere), so the web's 8/12 px floors stay real CSS px on the phone
-- instead of shrinking to 4.5/7.8 px with the scene.
function M.sizes(view_w, css_w, shrink)
  local per_px = view_w / css_w
  local fit = 1 / (shrink or 1)
  local plaque_px = M.PLAQUE_W / per_px
  local plaque_em = math.max(8 * fit, plaque_px * 0.058) * per_px
  M.LINES = M.lines_fit(M.PLAQUE_H, plaque_em)
  return {
    plaque = { width = M.PLAQUE_W * 0.78, em = plaque_em },
    title = { width = M.TITLE_W, em = math.max(12 * fit * per_px, M.TITLE_EM), least = 12 * fit * per_px },
    per_px = per_px,
  }
end

-- The em of a title `width` ems long: smaller to stay on one line, under the tinsel, but never less than can be read.
function M.title_em(title, width)
  return math.max(title.least, math.min(title.em, title.width / width))
end

-- Where a painting { x, y, h } puts its title's bottom edge.
function M.title_y(p) return p.y + p.h / 2 + M.TITLE_GAP end

-- text clamped to M.LINES lines as measured by lines_of(text) -> count, ending in an ellipsis when cut.
function M.clamp(text, lines_of, limit)
  text = text or ""
  limit = limit or M.LINES
  if lines_of(text) <= limit then return text end
  local words = {}
  for w in text:gmatch("%S+") do words[#words + 1] = w end
  local lo, hi = 0, #words
  while lo < hi do
    local mid = math.floor((lo + hi + 1) / 2)
    if lines_of(table.concat(words, " ", 1, mid) .. "…") <= limit then lo = mid else hi = mid - 1 end
  end
  return table.concat(words, " ", 1, lo) .. "…"
end

-- The words broken into the same number of lines a greedy wrap gives, but balanced (CSS text-wrap:
-- balance): every break keeps the widest line as narrow as it can be. measure(text) is the line's width.
-- Returns the text with "\n" at the chosen breaks (Defold's label wraps no further if each line fits).
function M.balance(text, max_width, measure)
  text = text or ""
  local words = {}
  for w in text:gmatch("%S+") do words[#words + 1] = w end
  if #words < 3 then return text end
  local function line_width(i, j) return measure(table.concat(words, " ", i, j)) end
  -- The greedy number of lines (what the label would have used).
  local lines, first = 0, 1
  for i = 1, #words do
    if line_width(first, i) > max_width and i > first then lines, first = lines + 1, i end
  end
  lines = lines + 1
  if lines < 2 then return text end
  -- Dynamic programming: exactly `lines` lines, least sum of squared line widths.
  local n, best, back = #words, {}, {}
  for i = 1, n do best[i] = {} end
  for i = 1, n do
    local w = line_width(1, i)
    if w <= max_width * 1.0001 then best[i][1] = w * w end
  end
  for l = 2, lines do
    for i = l, n do
      for j = l - 1, i - 1 do
        if best[j][l - 1] then
          local w = line_width(j + 1, i)
          if w <= max_width * 1.0001 then
            local c = best[j][l - 1] + w * w
            if not best[i][l] or c < best[i][l] then best[i][l] = c; back[i] = back[i] or {}; back[i][l] = j end
          end
        end
      end
    end
  end
  if not best[n][lines] then return text end
  local parts, i, l = {}, n, lines
  while l > 1 do
    local j = back[i][l]
    parts[#parts + 1] = table.concat(words, " ", j + 1, i)
    i, l = j, l - 1
  end
  parts[#parts + 1] = table.concat(words, " ", 1, i)
  local out = {}
  for k = #parts, 1, -1 do out[#out + 1] = parts[k] end
  return table.concat(out, "\n")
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

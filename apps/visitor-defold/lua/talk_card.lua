-- The paged NPC speech card first built for Peanut's help desk (main/sheets/sheets.gui_script) and now
-- shared by the pond's Marlow card: a page's paragraphs stream in at a calm typing speed, NEXT finishes
-- the page before it turns it, and the last page offers the page's own actions. A page may set
-- `last = true` so the card offers its closing actions without the help desk's "report" link.
-- Layout in CSS px, y down. No Defold calls.
local M = {}

M.SPEED = 35               -- characters a second: the owner asked for a calm 30-40
M.SENTENCE_PAUSE = 0.16    -- after . ! ? and the ellipsis
M.CLAUSE_PAUSE = 0.05      -- after , ; : and a dash
M.PARAGRAPH_PAUSE = 0.18   -- between the card's paragraphs
M.GUIDE_ASPECT = 419 / 460
M.PEANUT = "PEANUT · VISITOR SERVICES"
M.EXIT_LABEL, M.NEXT_LABEL, M.DONE_LABEL = "EXIT CHAT", "NEXT >", "DONE"
M.REPORT = "Something not working? Tell us"

local function clamp(lo, v, hi) return math.max(lo, math.min(hi, v)) end

function M.page_text(page)
  return table.concat(page.paragraphs or {}, "\n\n")
end

-- UTF-8 characters, so an accented word is not revealed in the middle of a byte sequence.
function M.chars(text)
  local out = {}
  for ch in (text or ""):gmatch("[%z\1-\127\194-\244][\128-\191]*") do out[#out + 1] = ch end
  return out
end

function M.visible(text, n)
  if not n or n <= 0 then return "" end
  local out, i = {}, 0
  for ch in (text or ""):gmatch("[%z\1-\127\194-\244][\128-\191]*") do
    i = i + 1
    if i > n then break end
    out[#out + 1] = ch
  end
  return table.concat(out)
end

function M.pause(ch)
  if ch == "." or ch == "!" or ch == "?" or ch == "…" then return M.SENTENCE_PAUSE end
  if ch == "," or ch == ";" or ch == ":" or ch == "–" or ch == "—" then return M.CLAUSE_PAUSE end
  return 0
end

-- How long the whole page takes to stream, pauses included. Tapping NEXT while streaming sets the
-- clock to this, so the page is complete at once.
function M.duration(paragraphs, opts)
  opts = opts or {}
  local speed = opts.speed or M.SPEED
  local t = 0
  for i, text in ipairs(paragraphs or {}) do
    for _, ch in ipairs(M.chars(text)) do t = t + 1 / speed + M.pause(ch) end
    if i < #paragraphs then t = t + M.PARAGRAPH_PAUSE end
  end
  return t
end

-- counts[i] characters of paragraph i are on screen at `elapsed`; complete when all are.
-- opts.instant (reduced motion) shows the page at once.
function M.reveal(paragraphs, elapsed, opts)
  opts = opts or {}
  local speed = opts.speed or M.SPEED
  local counts, t = {}, 0
  for i = 1, #(paragraphs or {}) do counts[i] = 0 end
  for i, text in ipairs(paragraphs or {}) do
    local chars = M.chars(text)
    if opts.instant then
      counts[i] = #chars
    else
      for j, ch in ipairs(chars) do
        t = t + 1 / speed
        if elapsed < t then return counts, false end
        counts[i] = j
        t = t + M.pause(ch)
      end
    end
    if i < #paragraphs then t = t + M.PARAGRAPH_PAUSE end
  end
  return counts, true
end

-- The card's boxes in CSS px: a compact dialogue card anchored to the bottom of the screen (at most 38 %
-- of its height, 190 px on a sideways phone, 640 px wide), a round portrait overlapping its top-left, the
-- name strip beside it, the page's copy in a well sized to its text, and the two small buttons bottom-right.
-- `lines(text, px, width)` returns the wrapped line count (the GUI passes the font's real metrics); the
-- font steps down until the page's paragraphs fit.
-- opts: safe_top, label_text, report_text and the three button labels, so another NPC's card reuses the
-- same layout with its own face and words.
function M.card_layout(W, H, page, lines, opts)
  page = page or { paragraphs = {} }
  lines = lines or function() return 1 end
  opts = opts or {}
  local label_text = opts.label_text or M.PEANUT
  local report_text = opts.report_text or M.REPORT
  local exit_label = opts.exit_label or M.EXIT_LABEL
  local next_label = opts.next_label or M.NEXT_LABEL
  local done_label = opts.done_label or M.DONE_LABEL
  local portrait = W < H
  local short = H < 400
  local margin_x = W <= 480 and 10 or 24
  local bottom = short and 8 or 14
  local cw = math.min(640, W - 2 * margin_x)
  local x = (W - cw) / 2
  local cap = short and 190 or H * 0.38
  local pad = short and 8 or 12
  local ps = short and 60 or 72                 -- portrait disc
  local overlap = ps * 0.45                     -- how far it rises above the card
  local label_h = short and 22 or 26
  local btn_h = short and 26 or 32
  local btn_w = short and 84 or 92
  local inset = short and 7 or 9                               -- the well's padding around the copy
  -- Card top to the well's top: the portrait's bottom edge clears the name strip and the well.
  local well_dy = math.max(pad + label_h + 6, ps - overlap + 6)
  local chrome = well_dy + 2 * inset + 8 + btn_h + pad
  local text_w = math.max(80, cw - 2 * pad - 2 * inset)
  local base, min, ratio, gap = (portrait or short) and 17 or 19, short and 12 or 13, short and 1.32 or 1.38, short and 6 or 8
  local font, boxes, total = base, {}, 0
  while true do
    total, boxes = 0, {}
    for i, text in ipairs(page.paragraphs or {}) do
      local n = math.max(1, lines(text, font, text_w) or 1)
      local h = n * font * ratio
      boxes[i] = { text = text, lines = n, w = text_w, h = h, dy = total }
      total = total + h + (i < #page.paragraphs and gap or 0)
    end
    if chrome + total <= cap or font <= min then break end
    font = font - 1
  end
  local ch = chrome + total
  local safe = opts.safe_top or 0
  local card = { x = x, y = H - bottom - ch, w = cw, h = ch }
  if card.y - overlap < safe + 4 then card.y = safe + 4 + overlap; card.h = H - bottom - card.y end
  local well = { x = x + pad, y = card.y + well_dy, w = cw - 2 * pad, h = total + 2 * inset }
  for _, b in ipairs(boxes) do b.x, b.y = well.x + inset, well.y + inset + b.dy; b.dy = nil end
  local by = card.y + card.h - pad - btn_h
  local right = x + cw - pad
  local exit = { x = right - 2 * btn_w - 8, y = by, w = btn_w, h = btn_h, label = exit_label }
  local next_button = { x = right - btn_w, y = by, w = btn_w, h = btn_h,
    label = (page.report or page.last) and done_label or next_label }
  -- btn_round_cream's art is 36.33 x 41.33 (its lip is the bottom 24 %): keep that shape, ps tall.
  local panel = { x = x + 10, y = card.y - overlap, w = ps * 36.33 / 41.33, h = ps }
  -- Peanut (the hall's 419 x 460 cat) inside the disc's face, between its top lip and bottom lip.
  local gh = ps * 0.62
  local gw = gh * M.GUIDE_ASPECT
  local guide = { x = panel.x + (panel.w - gw) / 2, y = panel.y + ps * 0.08 + (ps * 0.68 - gh) / 2, w = gw, h = gh }
  local lx = panel.x + panel.w + 8
  local label_w = math.min(x + cw - pad - lx, 300)
  local label = { x = lx, y = card.y + pad, w = label_w, h = label_h, text = label_text }
  local report
  if page.report then
    local rfont = short and 11 or 12
    report = { x = well.x, y = by + (btn_h - rfont * 1.4) / 2, w = math.min(300, exit.x - well.x - 8),
      h = rfont * 1.4, text = report_text, font = rfont }
  end
  return {
    mode = portrait and "portrait" or "landscape", page = page, card = card, panel = panel, well = well,
    guide = guide, label = label, exit = exit, next = next_button, report = report,
    text = { x = well.x + inset, y = well.y + inset, w = text_w, h = total }, paragraphs = boxes,
    font_px = font, line_px = font * ratio, paragraph_gap = gap,
    button_font = short and 12 or 13,
    label_font = short and 12 or 13,
    report_font = short and 11 or 12,
    fonts_fit = chrome + total <= cap,
  }
end

return M

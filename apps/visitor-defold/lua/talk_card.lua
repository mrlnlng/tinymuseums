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
M.ASPECT = 811 / 1039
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

-- The card's boxes in CSS px. `lines(text, px, width)` returns the wrapped line count (the GUI passes
-- the font's real metrics); the font steps down until the page's paragraphs fit the text column.
-- opts: safe_top, aspect (the portrait panel's art aspect), guide_aspect, label_text, report_text and
-- the three button labels, so another NPC's card reuses the same layout with its own face and words.
function M.card_layout(W, H, page, lines, opts)
  page = page or { paragraphs = {} }
  lines = lines or function() return 1 end
  opts = opts or {}
  local aspect = opts.aspect or M.ASPECT
  local guide_aspect = opts.guide_aspect or M.GUIDE_ASPECT
  local label_text = opts.label_text or M.PEANUT
  local report_text = opts.report_text or M.REPORT
  local exit_label = opts.exit_label or M.EXIT_LABEL
  local next_label = opts.next_label or M.NEXT_LABEL
  local done_label = opts.done_label or M.DONE_LABEL
  local safe = opts.safe_top or 0
  local portrait = W < H
  local margin_x, top, bottom
  if portrait then
    margin_x = clamp(10, W * 0.03, 16)
    top, bottom = clamp(12, H * 0.025, 24), clamp(12, H * 0.025, 24)
  elseif H < 600 then
    margin_x = clamp(10, W * 0.02, 18)
    top, bottom = clamp(8, H * 0.035, 16), clamp(8, H * 0.035, 16)
  else
    margin_x = clamp(24, W * 0.05, 68)
    top, bottom = math.max(24, H * 0.16), math.max(20, H * 0.12)
  end
  local card = { x = margin_x, y = top + safe, w = W - 2 * margin_x, h = H - top - bottom - safe }
  local pad = portrait and 10 or (H < 600 and 8 or 12)
  local exit_w = portrait and 104 or (H < 600 and 100 or 126)
  local exit_h = portrait and 32 or (H < 600 and 30 or 37)
  local next_w = portrait and 104 or (H < 600 and 100 or 125)
  local next_h = portrait and 34 or (H < 600 and 32 or 39)
  local button_right = card.x + card.w - (portrait and pad + 2 or (H < 600 and 12 or 14))
  local exit_y = card.y + (portrait and pad or (H < 600 and 10 or 20))
  local next_y = card.y + card.h - (portrait and 12 or (H < 600 and 10 or 28)) - next_h
  local exit = { x = button_right - exit_w, y = exit_y, w = exit_w, h = exit_h, label = exit_label }
  local next_button = { x = button_right - next_w, y = next_y, w = next_w, h = next_h,
    label = (page.report or page.last) and done_label or next_label }
  local panel, text_x, text_right, text_top
  if portrait then
    -- Stacked: the panel above the copy, as the owner asked for Peanut's desk.
    local panel_h = clamp(240, card.h * 0.42, 360)
    panel = { x = card.x + pad, y = card.y + pad + exit_h + 10, w = card.w - 2 * pad, h = panel_h }
    text_x = card.x + pad + 12
    text_right = card.x + card.w - (pad + 12)
    text_top = panel.y + panel.h + 18
  else
    local left_ratio = card.w >= 900 and 0.335 or 0.31
    panel = { x = card.x + pad, y = card.y + pad, w = card.w * left_ratio, h = card.h - 2 * pad }
    local gap = H < 600 and 18 or 46
    text_x = panel.x + panel.w + gap
    text_right = card.x + card.w - (H < 600 and 22 or math.max(28, card.w * 0.05))
    text_top = card.y + (H < 600 and 52 or 96)
  end
  local text_bottom = next_button.y - (portrait and 14 or (H < 600 and 10 or 16))
  local text_w = math.max(80, text_right - text_x)
  local text_h = math.max(20, text_bottom - text_top)
  local base, min, ratio, gap
  if portrait then base, min, ratio, gap = 20, 14, 1.4, 12
  elseif H < 600 then base, min, ratio, gap = 20, 14, 1.36, 10
  else base, min, ratio, gap = 28, 17, 1.42, 22 end
  local font, boxes = base, {}
  while true do
    local y = 0
    boxes = {}
    for i, text in ipairs(page.paragraphs or {}) do
      local n = math.max(1, lines(text, font, text_w) or 1)
      local h = n * font * ratio
      boxes[i] = { text = text, lines = n, x = text_x, y = text_top + y, w = text_w, h = h }
      y = y + h + (i < #page.paragraphs and gap or 0)
    end
    if y <= text_h or font <= min then break end
    font = font - 1
  end
  local label_h = portrait and 30 or (H < 600 and 24 or 34)
  local panel_pad = portrait and 14 or (H < 600 and 12 or 24)
  local label_gap = portrait and 10 or (H < 600 and 10 or 14)
  local booth_max_h = panel.h - label_h - 2 * panel_pad - label_gap
  local booth_h = math.min(booth_max_h, (panel.w - 2 * panel_pad) / aspect)
  booth_h = math.max(1, booth_h) * (portrait and 0.9 or (H < 600 and 0.94 or 0.96))
  local booth_w = booth_h * aspect
  local booth = { x = panel.x + (panel.w - booth_w) / 2, y = panel.y + panel_pad + (booth_max_h - booth_h) / 2,
    w = booth_w, h = booth_h }
  -- Peanut at the hall's own scale: 1.27 of the 3.467 booth, centred 0.114 booth heights below its middle
  -- (main/fixture.lua), so the head sits under the awning and the counter hides the paws.
  local guide_h = booth.h * (1.27 / 3.467)
  local guide_w = guide_h * guide_aspect
  local guide = { x = booth.x + (booth.w - guide_w) / 2, y = booth.y + booth.h * (0.5 + 0.395 / 3.467) - guide_h / 2,
    w = guide_w, h = guide_h }
  local label_w = math.min(panel.w - 2 * panel_pad, math.max(160, panel.w * 0.76))
  local label = { x = panel.x + (panel.w - label_w) / 2, y = panel.y + panel.h - panel_pad - label_h,
    w = label_w, h = label_h, text = label_text }
  local report
  if page.report then
    local rfont = portrait and 12 or (H < 600 and 11 or 13)
    report = { x = text_x, y = next_button.y + (next_button.h - rfont * 1.4) / 2, w = math.min(300, text_w),
      h = rfont * 1.4, text = report_text, font = rfont }
  end
  return {
    mode = portrait and "portrait" or "landscape", page = page, card = card, panel = panel, booth = booth,
    guide = guide, label = label, exit = exit, next = next_button, report = report,
    text = { x = text_x, y = text_top, w = text_w, h = text_h }, paragraphs = boxes,
    font_px = font, line_px = font * ratio, paragraph_gap = gap,
    button_font = portrait and 17 or (H < 600 and 15 or 22),
    label_font = portrait and 16 or (H < 600 and 13 or 20),
    report_font = portrait and 12 or (H < 600 and 11 or 13),
    fonts_fit = (function()
      local b = boxes[#boxes]
      return not b or b.y + b.h <= text_top + text_h
    end)(),
  }
end

return M

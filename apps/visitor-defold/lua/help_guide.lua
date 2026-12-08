-- The help guide (features/hall/components/HelpGuide.tsx, museum.css .help-*): the help-center booth with
-- the three tips on its panel, scaled down until it fits the screen. Layout in CSS px, y down. No Defold
-- calls.
local M = {}

M.AWNING, M.COUNTER, M.ASPECT = 0.462, 0.725, 811 / 1039
M.BOOTH_WIDTH, M.COVER_WIDTH, M.COUNTER_CROP, M.MIN_SCALE, M.SCALE_STEP = 140, 136, 0.75, 0.75, 0.01

M.TOUCH_STEPS = {
  "Swipe left and right to take a guilt-free scroll through the museum.",
  "Interact: tap any painting that catches your eye to view more details.",
  "Explore: hidden easter eggs are tucked all around the museum!",
}
M.POINTER_STEPS = {
  "Drag or use the arrow keys to take a guilt-free scroll through the museum.",
  "Interact: click any painting that catches your eye to view more details.",
  M.TOUCH_STEPS[3],
}
M.REPORT = "Something not working? Tell us"

local function clamp(lo, v, hi) return math.max(lo, math.min(hi, v)) end

-- A sideways phone lays the guide in a column derived from the screen's height, the way a computer
-- keeps it in the stage's 60 %-of-the-height column. Using the full landscape width made the booth
-- larger than the screen (its sign alone filled a phone); a height-derived column keeps its share.
M.PHONE_LANDSCAPE_COLUMN = 0.62
function M.landscape_width(screen_h) return screen_h * M.PHONE_LANDSCAPE_COLUMN end

function M.fit_width(scale) return math.max(M.BOOTH_WIDTH, M.COVER_WIDTH / scale) end

-- The booth at one scale, unscaled (its own px). lines(text, font_px, width_px) -> wrapped line count.
function M.booth(screen_w, scale, steps, lines)
  local bw = screen_w * M.fit_width(scale) / 100
  local booth_h = bw / M.ASPECT
  local font = clamp(12, 0.034 * bw, 19)  -- .help-steps: clamp(12px, 3.4cqw, 19px), line-height 1.4
  local report_font = clamp(11, 0.03 * bw, 16)
  local left, right = 0.26 * bw, 0.20 * bw
  local text_w = bw - left - right
  local li_pad = 0.2 * font
  local awning_h = booth_h * M.AWNING
  local y = awning_h + 0.07 * bw
  local items = {}
  for i, step in ipairs(steps) do
    local n = lines(step, font, text_w - li_pad)
    items[i] = { x = left + li_pad, y = y, w = text_w - li_pad, h = n * 1.4 * font, lines = n, marker_x = left }
    y = y + n * 1.4 * font + (i < #steps and 0.85 * font or 0)
  end
  y = y + 0.09 * bw
  -- .help-report: margin -4% auto 0, padding 0 20% 7% 26%; one line of normal height (1.25em in Sniglet).
  local report_y = y - 0.04 * bw
  local report = { x = left, y = report_y, w = text_w, h = 1.25 * report_font }
  local middle_h = report_y + report.h + 0.07 * bw - awning_h
  local counter_h = booth_h * (1 - M.COUNTER)
  return {
    w = bw, h = awning_h + middle_h + counter_h, font = font, report_font = report_font,
    awning = { y = 0, h = awning_h }, middle = { y = awning_h, h = middle_h }, counter = { y = awning_h + middle_h, h = counter_h },
    steps = items, report = report,
  }
end

-- The largest scale (1 down to 0.75 in 0.01 steps) at which the booth, its counter cropped by a quarter,
-- fits the screen's height; then the booth placed in screen px: { scale, x, y, booth }.
function M.layout(screen_w, screen_h, steps, lines)
  local chosen, booth = M.MIN_SCALE, nil
  local candidate = 1
  while candidate > M.MIN_SCALE + 1e-9 do
    local b = M.booth(screen_w, candidate, steps, lines)
    if (b.h - b.counter.h * M.COUNTER_CROP) * candidate <= screen_h then chosen, booth = candidate, b break end
    candidate = candidate - M.SCALE_STEP
  end
  booth = booth or M.booth(screen_w, chosen, steps, lines)
  -- .help-guide centres the unscaled box (safe center: from the top when it overflows); the scale is
  -- about its top centre.
  local top = math.max(0, (screen_h - booth.h) / 2)
  return { scale = chosen, x = screen_w / 2 - booth.w * chosen / 2, y = top, booth = booth }
end

-- HelpGuide's booth drop-in, motion's { type: 'spring', bounce: 0.18, duration: 0.5 }: damping ratio
-- 1 - bounce, and a frequency that settles the envelope to 0.1% by the duration. 0 at t = 0, 1 at rest.
M.SPRING = { bounce = 0.18, duration = 0.5, from_y = -28 }
function M.spring(t)
  if t >= M.SPRING.duration then return 1 end
  local zeta = 1 - M.SPRING.bounce
  local w0 = math.log(1000) / (zeta * M.SPRING.duration)
  local wd = w0 * math.sqrt(1 - zeta * zeta)
  return 1 - math.exp(-zeta * w0 * t) * (math.cos(wd * t) + zeta * w0 / wd * math.sin(wd * t))
end

-- The help desk card (the owner's 2026-12-07 helpdesk mock): Peanut's booth on the left, three pages of
-- copy on the right, EXIT CHAT top-right and NEXT (DONE on the last page) bottom-right. Laid out in CSS
-- px, y down, like every sheet. The booth is the hall's existing help-center art, the cat is the hall's
-- existing help-cat-1 portrait, and the backdrop is the landing's theatre curtain. No new art.
M.SPEED = 35               -- characters a second: the owner asked for a calm 30-40
M.SENTENCE_PAUSE = 0.16    -- after . ! ? and the ellipsis
M.CLAUSE_PAUSE = 0.05      -- after , ; : and a dash
M.PARAGRAPH_PAUSE = 0.18   -- between the card's paragraphs
M.GUIDE_ASPECT = 419 / 460
M.PEANUT = "PEANUT · VISITOR SERVICES"
M.EXIT_LABEL, M.NEXT_LABEL, M.DONE_LABEL = "EXIT CHAT", "NEXT >", "DONE"

-- Page one is the mock's welcome. The other two carry the help guide's existing tips, so the restyle
-- does not lose what the booth used to say. A page's `report` is the "Something not working? Tell us"
-- link, kept on the last page only.
function M.pages(touch)
  local steps = touch and M.TOUCH_STEPS or M.POINTER_STEPS
  return {
    { id = "welcome", paragraphs = {
      "Hi! Welcome to Tiny Museum! I'm Peanut, the visitor guide.",
      "Tiny museum is a place full of paintings with stories behind them. You can explore the galleries, find hidden games and surprises, and even curate your own gallery room.",
      "Go ahead and visit the museum at your own pace. If you ever get lost, we have a map on hand for you.",
    }, report = false },
    { id = "looking", paragraphs = { steps[1], steps[2] }, report = false },
    { id = "explore", paragraphs = { steps[3] }, report = true },
  }
end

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

-- The card's boxes in CSS px. `lines(text, px, width)` returns the wrapped line count (sheets.gui_script
-- passes the font's real metrics); the font steps down until the page's paragraphs fit the text column.
function M.card_layout(W, H, page, lines, opts)
  page = page or M.pages(false)[1]
  lines = lines or function() return 1 end
  opts = opts or {}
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
  local exit = { x = button_right - exit_w, y = exit_y, w = exit_w, h = exit_h, label = M.EXIT_LABEL }
  local next_button = { x = button_right - next_w, y = next_y, w = next_w, h = next_h,
    label = page.report and M.DONE_LABEL or M.NEXT_LABEL }
  local panel, text_x, text_right, text_top
  if portrait then
    -- Stacked: the booth panel above the copy, as the owner asked.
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
  local booth_h = math.min(booth_max_h, (panel.w - 2 * panel_pad) / M.ASPECT)
  booth_h = math.max(1, booth_h) * (portrait and 0.9 or (H < 600 and 0.94 or 0.96))
  local booth_w = booth_h * M.ASPECT
  local booth = { x = panel.x + (panel.w - booth_w) / 2, y = panel.y + panel_pad + (booth_max_h - booth_h) / 2,
    w = booth_w, h = booth_h }
  -- Peanut at the hall's own scale: 1.27 of the 3.467 booth, centred 0.114 booth heights below its middle
  -- (main/fixture.lua), so the head sits under the awning and the counter hides the paws.
  local guide_h = booth.h * (1.27 / 3.467)
  local guide_w = guide_h * M.GUIDE_ASPECT
  local guide = { x = booth.x + (booth.w - guide_w) / 2, y = booth.y + booth.h * (0.5 + 0.395 / 3.467) - guide_h / 2,
    w = guide_w, h = guide_h }
  local label_w = math.min(panel.w - 2 * panel_pad, math.max(160, panel.w * 0.76))
  local label = { x = panel.x + (panel.w - label_w) / 2, y = panel.y + panel.h - panel_pad - label_h,
    w = label_w, h = label_h, text = M.PEANUT }
  local report
  if page.report then
    local rfont = portrait and 12 or (H < 600 and 11 or 13)
    report = { x = text_x, y = next_button.y + (next_button.h - rfont * 1.4) / 2, w = math.min(300, text_w),
      h = rfont * 1.4, text = M.REPORT, font = rfont }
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

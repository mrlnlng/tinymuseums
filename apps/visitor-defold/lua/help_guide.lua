-- The help guide (features/hall/components/HelpGuide.tsx, museum.css .help-*): the help-center booth with
-- the three tips on its panel, scaled down until it fits the screen. The paged speech card itself is
-- shared with the pond's NPC cards (lua/talk_card.lua). Layout in CSS px, y down. No Defold calls.
local Card = require "lua.talk_card"
local M = {}

local function clamp(lo, v, hi) return math.max(lo, math.min(hi, v)) end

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
M.REPORT = Card.REPORT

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
M.SPEED = Card.SPEED
M.SENTENCE_PAUSE = Card.SENTENCE_PAUSE
M.CLAUSE_PAUSE = Card.CLAUSE_PAUSE
M.PARAGRAPH_PAUSE = Card.PARAGRAPH_PAUSE
M.ASPECT = Card.ASPECT
M.GUIDE_ASPECT = Card.GUIDE_ASPECT
M.PEANUT = Card.PEANUT
M.EXIT_LABEL, M.NEXT_LABEL, M.DONE_LABEL = Card.EXIT_LABEL, Card.NEXT_LABEL, Card.DONE_LABEL
M.page_text = Card.page_text
M.chars, M.visible, M.pause = Card.chars, Card.visible, Card.pause
M.duration, M.reveal = Card.duration, Card.reveal
M.card_layout = Card.card_layout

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

return M

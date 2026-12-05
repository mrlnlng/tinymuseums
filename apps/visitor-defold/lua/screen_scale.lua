-- Phones play sideways, laid out like a computer screen VIRTUAL_HEIGHT tall and shrunk as one picture
-- (apps/web shared/lib/screen-scale.ts and globals.css in c328e34). Pure: no Defold calls.
--
-- Two shared caps keep that picture usable on a short screen with the browser's bars showing:
--   * corner controls are 44-52 real CSS px (the Apple minimum is 44), never a boost beyond what the
--     visible height can afford;
--   * a panel keeps the web's larger-for-touch boost only while its designed size still fits the
--     visible window less PANEL_MARGIN; fit() is the one rule every panel script uses.
local M = {}

M.VIRTUAL_HEIGHT = 600
M.MIN_SCALE = 0.45 -- below this the layout would grow taller than VIRTUAL_HEIGHT
M.PHONE_SHORT = 500 -- an upright coarse screen this narrow is a phone, asked to turn

-- Corner controls (Home, settings, chat): 56 is the phone disc's nominal CSS size in globals.css.
M.CORNER_REF = 56
M.CORNER_PHONE = 48 -- what a corner control should be on a phone, real CSS px
M.CORNER_MIN = 44 -- Apple's minimum touch target
M.CORNER_MAX = 52
M.CORNER_SHARE = 0.15 -- ...but no more than this share of a short visible height

-- Panels and drawers: 8 real CSS px clear of every visible edge, and the web's 0.7/s touch boost.
M.PANEL_MARGIN = 8
M.PANEL_TOUCH = 0.7

-- How large a corner control may be on a window `css_h` tall: 48 px normally, squeezed towards the
-- 44 px minimum on the shortest phones and never past 52. Real CSS px.
function M.corner_css(css_h, want)
  want = want or M.CORNER_PHONE
  local by_height = css_h * M.CORNER_SHARE
  return math.max(M.CORNER_MIN, math.min(M.CORNER_MAX, math.min(want, by_height)))
end

-- A box w x h never exceeds avail_w x avail_h less margin. Returns the factor to multiply both by,
-- in [0, 1]. The one rule for panels, drawers, sheets and settings: callers lay out at their own
-- size, then shrink by this factor instead of clipping past the edge.
function M.fit(w, h, avail_w, avail_h, margin)
  margin = margin or M.PANEL_MARGIN
  if not w or not h or w <= 0 or h <= 0 then return 1 end
  local fw = (avail_w - 2 * margin) / w
  local fh = (avail_h - 2 * margin) / h
  return math.max(0, math.min(1, fw, fh))
end

-- css_w, css_h: the window in CSS px; coarse: primary pointer is a finger.
-- Returns { mode, s, w, h, boost, panel_boost }: w x h is the virtual layout size (CSS px / s),
-- boost the extra scale for corner controls and the HUD, panel_boost for panels and drawers.
function M.decide(css_w, css_h, coarse)
  local mode, s = coarse and "tablet" or "desktop", 1
  local boost, panel_boost = 1, 1
  if coarse and css_w > css_h and css_h < M.VIRTUAL_HEIGHT then
    mode, s = "phone_landscape", math.max(M.MIN_SCALE, css_h / M.VIRTUAL_HEIGHT)
    -- The web's boost draws a 56 px corner control at 0.85/s CSS px; a short screen may not afford
    -- that, so cap it to the corner size the visible height allows. The cap is never below 1.
    local corner = M.corner_css(css_h, M.CORNER_PHONE)
    boost = math.max(1, math.min(0.85 / s, corner / (M.CORNER_REF * s)))
    -- The web's panel boost is the touch size; it stays the target, and fit() (below) is what a panel
    -- calls when its own layout is taller or wider than the visible window.
    panel_boost = math.max(1, M.PANEL_TOUCH / s)
  elseif coarse and css_w <= css_h and css_w <= M.PHONE_SHORT then
    mode = "phone_portrait"
  end
  return {
    mode = mode, s = s, w = css_w / s, h = css_h / s,
    boost = boost,
    panel_boost = panel_boost,
  }
end

return M

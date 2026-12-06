-- Phones play sideways as an exact, uniformly shrunk copy of the desktop page.
--
-- The owner's rule (2026-12-05): a sideways phone shows the browser version at a window of
-- (css_w / s) x (css_h / s) CSS px, with s = css_h / 600, shrunk by s. The web template scales the
-- desktop stage into the phone's beige page (web/engine_template.html stage()); this module tells the
-- game which desktop layout it is drawing, so no phone-specific screen layout applies.
--
-- decide() is still the one switch point: phone_landscape means "this is the desktop layout", and the
-- returned w/h are the *desktop stage* inside that virtual window (1024x576 for a 1808x600 page),
-- not the page. There is no boost and no panel boost: a shrunk copy keeps every desktop size.
-- Pure: no Defold calls.
local M = {}

M.VIRTUAL_HEIGHT = 600
M.MIN_SCALE = 0.45 -- below this the desktop page would be taller than 600 CSS px
M.PHONE_SHORT = 500 -- an upright coarse screen this narrow is a phone, asked to turn

-- The web player's frame (apps/web/src/styles/globals.css and web/engine_template.html stage()):
-- a 12 px margin, a stage at most 16:9 and at most 430 px wide, rounded by 20 px. Kept in sync with
-- that template; the lab compares the two layouts pixel for pixel.
M.MARGIN = 12
M.BASE_W = 430
M.MAX_RATIO = 16 / 9

-- Panels keep the shared fit rule as a last-resort guard (a computer window can be shorter than a
-- panel). On a sideways phone the desktop stage is the visible window, so fit() normally returns 1.
M.PANEL_MARGIN = 8

-- Corner-control sizing helpers are kept for the few callers that still pass phone sizes; a sideways
-- phone now reports mode "desktop", so they resolve to the computer size.
M.CORNER_REF = 56
M.CORNER_PHONE = 48
M.CORNER_MIN = 44
M.CORNER_MAX = 52
M.CORNER_SHARE = 0.15

-- How large a corner control may be on a window `css_h` tall (kept for the desktop/portrait paths).
function M.corner_css(css_h, want)
  want = want or M.CORNER_PHONE
  local by_height = css_h * M.CORNER_SHARE
  return math.max(M.CORNER_MIN, math.min(M.CORNER_MAX, math.min(want, by_height)))
end

-- A box w x h never exceeds avail_w x avail_h less margin. Returns the factor to multiply both by,
-- in [0, 1]. Used by panels as a guard.
function M.fit(w, h, avail_w, avail_h, margin)
  margin = margin or M.PANEL_MARGIN
  if not w or not h or w <= 0 or h <= 0 then return 1 end
  local fw = (avail_w - 2 * margin) / w
  local fh = (avail_h - 2 * margin) / h
  return math.max(0, math.min(1, fw, fh))
end

-- The desktop stage inside a page css_w x css_h: where the web template puts #app-container. Returns
-- w, h, x, y in page CSS px. Mirrors web/engine_template.html stage() exactly.
function M.stage(css_w, css_h)
  if not css_w or not css_h or css_w <= 2 * M.MARGIN or css_h <= 2 * M.MARGIN then
    return math.max(css_w or 0, 1), math.max(css_h or 0, 1), 0, 0
  end
  local base = math.min(M.BASE_W, css_w - 2 * M.MARGIN, (css_h - 2 * M.MARGIN) * 9 / 16)
  local w = math.max(base, math.min(css_w - 2 * M.MARGIN, (css_h - 2 * M.MARGIN) * M.MAX_RATIO))
  local h = css_h - 2 * M.MARGIN
  return w, h, (css_w - w) / 2, M.MARGIN
end

-- css_w, css_h: the browser window in CSS px; coarse: primary pointer is a finger.
-- Returns { mode, s, w, h, page_w, page_h, boost, panel_boost }:
--   * phone_landscape: w x h is the desktop stage to lay out (the engine canvas box), the page is
--     page_w x page_h and every layout px is s real CSS px;
--   * every other mode: w x h is the canvas box (page_w/page_h the same), s = 1 and no boost.
function M.decide(css_w, css_h, coarse)
  local mode, s = coarse and "tablet" or "desktop", 1
  local w, h = css_w, css_h
  if coarse and css_w > css_h and css_h < M.VIRTUAL_HEIGHT then
    mode, s = "phone_landscape", math.max(M.MIN_SCALE, css_h / M.VIRTUAL_HEIGHT)
    w, h = M.stage(css_w / s, css_h / s)
  elseif coarse and css_w <= css_h and css_w <= M.PHONE_SHORT then
    mode = "phone_portrait"
  end
  return {
    mode = mode, s = s, w = w, h = h,
    page_w = css_w / s, page_h = css_h / s,
    -- A shrunk desktop copy has the desktop's sizes: no tap boost, no panel boost.
    boost = 1,
    panel_boost = 1,
  }
end

return M

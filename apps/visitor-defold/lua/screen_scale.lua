-- Phones play sideways, laid out like a computer screen VIRTUAL_HEIGHT tall and shrunk as one picture
-- (apps/web shared/lib/screen-scale.ts and globals.css in c328e34). Pure: no Defold calls.
local M = {}

M.VIRTUAL_HEIGHT = 600
M.MIN_SCALE = 0.45 -- below this the layout would grow taller than VIRTUAL_HEIGHT
M.PHONE_SHORT = 500 -- an upright coarse screen this narrow is a phone, asked to turn

-- css_w, css_h: the window in CSS px; coarse: primary pointer is a finger.
-- Returns { mode, s, w, h, boost, panel_boost }: w x h is the virtual layout size (CSS px / s),
-- boost the extra scale for corner controls and the HUD, panel_boost for panels and drawers.
function M.decide(css_w, css_h, coarse)
  local mode, s = coarse and "tablet" or "desktop", 1
  if coarse and css_w > css_h and css_h < M.VIRTUAL_HEIGHT then
    mode, s = "phone_landscape", math.max(M.MIN_SCALE, css_h / M.VIRTUAL_HEIGHT)
  elseif coarse and css_w <= css_h and css_w <= M.PHONE_SHORT then
    mode = "phone_portrait"
  end
  return {
    mode = mode, s = s, w = css_w / s, h = css_h / s,
    boost = math.max(1, 0.85 / s),
    panel_boost = math.max(1, 0.7 / s),
  }
end

return M

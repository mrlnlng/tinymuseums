-- The landing page's boxes, from apps/web/src/app/page.tsx and globals.css at 390x844
-- (getBoundingClientRect; tools/measure-landing.mjs). CSS px, y down; no Defold calls.
local M = {}

M.PLAQUE_ASPECT = 487 / 987

function M.layout(w, h)
  local u = math.min(w / 100, h / 178)
  local lift = math.max(0, h - u * 178) * 0.4
  local top = u * 49.3 + lift
  local pw = u * 62
  local ph = pw * M.PLAQUE_ASPECT
  local function box(x, y, bw, bh) return { x = x, y = y, w = bw, h = bh } end
  local plaque = box((w - pw) / 2, top, pw, ph)
  local bw, bh = u * 43, u * 11.5
  local bx = (w - bw) / 2
  return {
    u = u,
    plaque = plaque,
    kicker = box(w / 2, top + u * 4.59, u * 30, u * 5.35),
    title = box(w / 2, top + u * 11.13, pw, u * 13.5),
    tagline = box(w / 2, top + u * 32.28, pw, u * 3.7),
    start = box(bx, top + u * 41.9, bw, bh),
    create = box(bx, top + u * 56.2, bw, bh),
    login = box(w / 2, top + u * 70.97, u * 9, u * 4.3),
  }
end

return M

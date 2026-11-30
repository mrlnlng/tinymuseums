-- The painting viewer's layout and walk through an artist's wall (artwork/components/Walkthrough.tsx,
-- styles/museum.css .wt-*). Sizes are CSS pixels with y down from the top, as the web lays them out;
-- the GUI flips y. Container units follow the page: cqi is the viewer's content width (92% of the
-- screen), and inside the stage it is the stage's own width. Checked against the web viewer's measured
-- boxes at 390x844 (test/viewer_test.lua). No Defold calls.
local M = {}

local function clamp(lo, v, hi) return math.max(lo, math.min(v, hi)) end

-- W, H: the screen in CSS px; safe_top: the notch; aspect: the framed piece's width / height;
-- title_h: the title's laid-out height (its min-height is 2.3 lines). Returns rects { x, y, w, h }.
function M.layout(W, H, safe_top, aspect, title_h)
  local pad = 0.04 * W
  local cqi = W - 2 * pad                      -- content width
  local cqh = H - clamp(8, 0.02 * H, 18)       -- content height (no bottom padding)
  local gap = clamp(4, 0.011 * H, 10)
  local font = clamp(16, 0.036 * cqh, 25)
  local title_pad = clamp(46, 0.15 * cqi, 80)
  local L = { font = font, body_font = clamp(9, 0.02 * cqh, 12.5) }
  local top = clamp(8, 0.02 * H, 18) + safe_top + clamp(22, 0.05 * cqh, 40)
  title_h = math.max(2.3 * font, title_h or 0)
  L.title = { x = pad + title_pad, y = top, w = cqi - 2 * title_pad, h = title_h }
  local y = top + title_h - clamp(2, 0.008 * cqh, 8) + gap
  -- .wt-stage: 95.5cqi / aspect tall, 80.4% wide for a portrait frame; the frame fills it, foot down.
  local wide = aspect > 1
  local stage_w, stage_h = (wide and 1 or 0.804) * cqi, 0.955 * cqi / aspect
  local fh = math.min(stage_h, stage_w / aspect)
  L.frame = { x = (W - fh * aspect) / 2, y = y + stage_h - fh, w = fh * aspect, h = fh }
  y = y + stage_h + gap
  local pw = math.min(0.6 * cqi, 420)
  L.plaque = { x = (W - pw) / 2, y = y, w = pw, h = pw / 2.0267 }
  -- Padding 4% 7%: percentages of the containing block's width, the content width.
  L.text = { x = L.plaque.x + 0.07 * cqi, y = y + 0.04 * cqi, w = pw - 0.14 * cqi, h = L.plaque.h - 0.08 * cqi }
  L.actions_y = y + L.plaque.h + gap
  local nw, nh = clamp(26, 0.08 * cqi, 56), clamp(38, 0.118 * cqi, 82)
  L.prev = { x = 0.0463 * W, y = 0.6133 * H - nh / 2, w = nw, h = nh }
  L.next = { x = W - 0.0463 * W - nw, y = L.prev.y, w = nw, h = nh }
  -- Inside the stage, cqi is the stage's width.
  local np = clamp(22, 0.072 * stage_w, 40)
  L.no_photos = { x = L.frame.x + L.frame.w + clamp(2, 0.008 * stage_w, 6) - np,
    y = L.frame.y + L.frame.h + clamp(8, 0.03 * stage_w, 20) - np, w = np, h = np }
  -- .screen .wt-column: a portrait frame only, 32.6cqi wide, standing on the floor, its right edge
  -- (100% - 108.7cqi) / 2 - 10.87cqi past the content box's.
  if not wide then
    local cw = 0.326 * cqi
    local ch = cw * 527 / 269
    local right = W - pad - ((cqi - 1.087 * cqi) / 2 - 0.1087 * cqi)
    L.column = { x = right - cw, y = H - ch, w = cw, h = ch }
  end
  L.close = { x = 12 - 3, y = 12 - 3 + safe_top, w = 40, h = 40 }
  return L
end

-- GET /api/artists/<slug>/pieces in wall order (orderIndex), keeping those the game can draw (a PNG tier).
function M.ordered(pieces)
  local out = {}
  for _, p in ipairs(type(pieces) == "table" and pieces or {}) do
    if type(p) == "table" and type(p.id) == "string" and type(p.framePngUrls) == "table" then out[#out + 1] = p end
  end
  table.sort(out, function(a, b)
    local ai, bi = tonumber(a.orderIndex) or 0, tonumber(b.orderIndex) or 0
    if ai ~= bi then return ai < bi end
    return a.id < b.id
  end)
  return out
end

function M.find(list, id)
  for i, p in ipairs(list) do if p.id == id then return i end end
  return nil
end

-- Walkthrough step(): around the wall in either direction.
function M.step(index, n, dir) return (index - 1 + dir) % n + 1 end

-- Walkthrough.tsx:132: both neighbours of the open piece, next then previous, wrapping, once each.
-- The prefetch is 0-based there; this takes the 1-based index used by M.step.
function M.around(index, n)
  local out = {}
  if n < 2 then return out end
  local next_i, prev_i = index % n + 1, (index - 2) % n + 1
  out[1] = next_i
  if prev_i ~= next_i then out[2] = prev_i end
  return out
end

local function sign(v) return v > 0 and 1 or (v < 0 and -1 or 0) end

-- Walkthrough.tsx has no swipe handler; the web's only horizontal swipe is the atelier mirror
-- (hall/scene/mirror.ts settle): one place for a drag past a fifth of the surface's width, or a
-- flick over 0.4 px/ms the same way, after the pointer has moved more than 6 px and mostly sideways.
-- A leftward swipe goes to the next piece, as the mirror's position - sign(drag) does.
function M.swipe(dx, dy, width, velocity)
  dx, dy, velocity = dx or 0, dy or 0, velocity or 0
  if math.abs(dx) <= 6 or math.abs(dx) <= math.abs(dy) then return 0 end
  local far = math.abs(dx) > (width or 0) * 0.2
  local flick = math.abs(velocity) > 0.4 and sign(velocity) == sign(dx)
  if not (far or flick) then return 0 end
  return -sign(dx)
end

-- Walkthrough.tsx:26-30: the incoming piece starts 50 px to the side it comes from and the outgoing
-- one leaves the other way; both fade. 0.7 s spring, bounce 0 (Walkthrough.tsx:263).
M.SLIDE_SECONDS, M.SLIDE_PX = 0.7, 50
function M.slide(dir)
  local d = dir > 0 and 1 or -1
  return { from = d * M.SLIDE_PX, to = -d * M.SLIDE_PX }
end

-- .wt-loading (museum.css:501): margin auto in the .wt flex column, so centred in the content box
-- below its top padding.
function M.loading_point(W, H, safe_top)
  local pad_top = clamp(8, 0.02 * H, 18)
  return { x = W / 2, y = (pad_top + (safe_top or 0) + H) / 2 }
end

-- The text the web's dialog offers a reader: its <h2> title. The page has no live region of its own;
-- the viewer mirrors this one on html5.
function M.announcement(piece)
  local title = tostring(piece and piece.title or ""):gsub("%s+", " "):gsub("^ ", ""):gsub(" $", "")
  return title ~= "" and title or "Artwork"
end

return M

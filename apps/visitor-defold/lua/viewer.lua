-- The painting viewer's layout and walk through an artist's wall (artwork/components/Walkthrough.tsx,
-- styles/museum.css .wt-*). Sizes are CSS pixels with y down from the top, as the web lays them out;
-- the GUI flips y. Container units follow the page: cqi is the viewer's content width (92% of the
-- screen), and inside the stage it is the stage's own width. Checked against the web viewer's measured
-- boxes at 390x844 (test/viewer_test.lua). No Defold calls.
local M = {}

local function clamp(lo, v, hi) return math.max(lo, math.min(v, hi)) end

-- W, H: the viewer's content column and the screen in CSS px; safe_top: the notch; aspect: the framed
-- piece's width / height; title_h: the title's laid-out height (its min-height is 2.3 lines). The web's
-- .wt is a flex column: the stage shrinks when the title, plaque, action buttons and rope do not fit
-- (so on a wide desktop the stage is shorter than 95.5cqi). opts: x0 (the column's left edge), links,
-- button_h, button_rows, close_face. Returns rects { x, y, w, h }.
function M.layout(W, H, safe_top, aspect, title_h, opts)
  opts = opts or {}
  local x0 = opts.x0 or 0
  local pad = 0.04 * W
  local cqi = W - 2 * pad                      -- content width
  local pad_top = clamp(8, 0.02 * H, 18)
  local cqh = H - pad_top                      -- .wt's content box: cqh for its children
  local gap = clamp(4, 0.011 * cqh, 10)
  local font = clamp(16, 0.036 * cqh, 25)
  local title_pad = clamp(46, 0.15 * cqi, 80)
  local L = { font = font, body_font = clamp(9, 0.02 * cqh, 12.5) }
  local top = pad_top + (safe_top or 0) + clamp(22, 0.05 * cqh, 40)
  local title_mb = clamp(2, 0.008 * cqh, 8)
  title_h = math.max(2.3 * font, title_h or 0)
  L.title = { x = x0 + pad + title_pad, y = top, w = cqi - 2 * title_pad, h = title_h }
  local stage_top = top + title_h - title_mb + gap
  -- .wt-stage: 95.5cqi / aspect tall, 80.4% wide for a portrait frame; the frame fills it, foot down.
  local wide = aspect > 1
  local stage_w, base_stage_h = (wide and 1 or 0.804) * cqi, 0.955 * cqi / aspect
  local pw = math.min(0.6 * cqi, 420)
  local plaque_h = pw / 2.0267
  -- .wt-rope: fixed 6.14cqh for a portrait frame; for a wide one, its own height with the same minimum.
  local rope_h = wide and math.max(0.0614 * cqh, cqi / 2.284) or 0.0614 * cqh
  local rope_y = H - rope_h - gap
  -- .wt-actions: the 12/20 px buttons with a 10 px gap; measured by the caller from the text.
  local links = opts.links or 0
  local button_h = opts.button_h or 0
  local rows = opts.button_rows or (links > 0 and 1 or 0)
  local actions_h = links > 0 and (rows * button_h + (rows - 1) * 10) or 0
  -- The stage takes what the plaque, actions and rope leave (flex-shrink: 1, min-height: 0).
  local available
  if actions_h > 0 then
    available = rope_y - gap - actions_h - gap - plaque_h - gap - stage_top
  else
    available = rope_y - gap - plaque_h - gap - stage_top
  end
  local stage_h = math.max(0, math.min(base_stage_h, available))
  local fh = math.min(stage_h, stage_w / aspect)
  L.frame = { x = x0 + (W - fh * aspect) / 2, y = stage_top + stage_h - fh, w = fh * aspect, h = fh }
  L.plaque = { x = x0 + (W - pw) / 2, y = stage_top + stage_h + gap, w = pw, h = plaque_h }
  -- Padding 4% 7%: percentages of the containing block's width, the content width.
  L.text = { x = L.plaque.x + 0.07 * cqi, y = L.plaque.y + 0.04 * cqi, w = pw - 0.14 * cqi, h = plaque_h - 0.08 * cqi }
  L.actions_y = L.plaque.y + plaque_h + gap
  L.rope = { x = x0 + pad, y = rope_y, w = cqi, h = rope_h }
  local nw, nh = clamp(26, 0.08 * cqi, 56), clamp(38, 0.118 * cqi, 82)
  L.prev = { x = x0 + 0.0463 * W, y = 0.6133 * H - nh / 2, w = nw, h = nh }
  L.next = { x = x0 + W - 0.0463 * W - nw, y = L.prev.y, w = nw, h = nh }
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
    L.column = { x = x0 + right - cw, y = H - ch, w = cw, h = ch }
  end
  -- .wt-icon: a 34 px face (40 on a phone) in a 3 px cream ring at 12,12 from the frame's corner.
  local face = opts.close_face or 34
  L.close = { x = 12 - 3, y = 12 - 3 + (safe_top or 0), w = face + 6, h = face + 6 }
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

-- .wt-actions .button (museum.css:583): the font is clamp(12, 2.1cqh, 16) with clamp(8, 1.8cqh, 12)
-- above and below and 20 px at the sides; line-height 1.2.
function M.button_style(H)
  local cqh = H - clamp(8, 0.02 * H, 18)
  local font = clamp(12, 0.021 * cqh, 16)
  local pad_y = clamp(8, 0.018 * cqh, 12)
  return { font = font, pad_x = 20, pad_y = pad_y, h = font * 1.2 + 2 * pad_y, gap = 10 }
end

-- .wt-loading (museum.css:501): margin auto in the .wt flex column, so centred in the content box
-- below its top padding.
function M.loading_point(W, H, safe_top)
  local pad_top = clamp(8, 0.02 * H, 18)
  return { x = W / 2, y = (pad_top + (safe_top or 0) + H) / 2 }
end

-- globals.css h2 { text-wrap: balance }: the browser splits a title into the fewest lines with the
-- narrowest longest line, not greedily. Returns the text with newlines and the line count.
function M.balanced(text, avail, width, min_lines)
  local words = {}
  for w in tostring(text):gmatch("%S+") do words[#words + 1] = w end
  if #words == 0 then return "", 0 end
  local function line(a, b) return table.concat(words, " ", a, b) end
  if (min_lines or 1) <= 1 and width(line(1, #words)) <= avail then return line(1, #words), 1 end
  local INF = math.huge
  for n = math.max(2, min_lines or 1), #words do
    local best, prev = {}, {}
    for k = 1, n do best[k], prev[k] = {}, {} end
    for i = 1, #words do best[1][i], prev[1][i] = width(line(1, i)), 0 end
    for k = 2, n do
      for i = k, #words do
        local b, p = INF, nil
        for j = k - 1, i - 1 do
          local m = math.max(best[k - 1][j], width(line(j + 1, i)))
          if m < b then b, p = m, j end
        end
        best[k][i], prev[k][i] = b, p
      end
    end
    if best[n][#words] <= avail or n == (min_lines or 0) then
      local breaks, i = {}, #words
      for k = n, 2, -1 do local j = prev[k][i]; breaks[#breaks + 1] = j; i = j end
      table.sort(breaks)
      local out, from = {}, 1
      for _, j in ipairs(breaks) do out[#out + 1] = line(from, j); from = j + 1 end
      out[#out + 1] = line(from, #words)
      return table.concat(out, "\n"), n
    end
  end
  return line(1, #words), 1
end

-- The text the web's dialog offers a reader: its <h2> title. The page has no live region of its own;
-- the viewer mirrors this one on html5.
function M.announcement(piece)
  local title = tostring(piece and piece.title or ""):gsub("%s+", " "):gsub("^ ", ""):gsub(" $", "")
  return title ~= "" and title or "Artwork"
end

return M

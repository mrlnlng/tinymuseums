-- The painting viewer's layout and walk through an artist's wall (artwork/components/Walkthrough.tsx,
-- styles/museum.css .wt-*). Sizes are CSS pixels with y down from the top, as the web lays them out;
-- the GUI flips y. Container units follow the page: cqi is the viewer's content width (92% of the
-- screen), and inside the stage it is the stage's own width. Checked against the web viewer's measured
-- boxes at 390x844 (test/viewer_test.lua). No Defold calls.
local M = {}

local function clamp(lo, v, hi) return math.max(lo, math.min(v, hi)) end

-- The web's frame ornament (public/assets/manifest.json frame.window / frameLandscape.window): the
-- transparent opening the painting shows through, as fractions of the frame's own box. The GUI script
-- lays the raw painting into it with cover, scaled 1.1 (painting_rect), as the web does.
M.FRAME_WINDOW = {
  portrait = { x = 0.1993, y = 0.1554, w = 0.5899, h = 0.659 },
  landscape = { x = 0.1856, y = 0.1993, w = 0.659, h = 0.5899 },
}
M.PAINTING_SCALE = 1.1

-- The viewer's two backdrop animations. The bootstrap atlas carries the 1x copies (main/viewer/) so a
-- first visit downloads a quarter of the 2x pixels; these page-served 2x PNGs are fetched lazily after
-- the hall has settled (or on the first open) and swapped in. They must never return to viewer.atlas.
M.BACKDROP_ART = {
  { anim = "viewer-backdrop", url = "pieces/scenery-viewer-backdrop@2x.png" },
  { anim = "viewer-backdrop-wide", url = "pieces/scenery-viewer-backdrop-wide@2x.png" },
}
-- The hall's own art queue is still busy well past the first few seconds (26 wall pieces at 4 in
-- flight), so 4 s was not "settled": the 1.4 MB fetch competed with the paintings the visitor was
-- walking past. Wait until the hall is quiet; if the viewer opens first, show() starts it after the
-- open painting and the neighbours instead.
M.BACKDROP_LAZY_AFTER = 15.0

-- The 2x backdrop is a convenience, not a gate: request it only once the open painting's own request
-- and its neighbours' prefetches have been issued (browsers queue connections in issue order). An idle
-- hall has no painting to wait for, so its timer may fetch at once. The GUI script passes whether a
-- viewer is open and the two request milestones.
function M.art_ready(open, painting_started, neighbours_started)
  if not open then return true end
  return painting_started == true and neighbours_started == true
end

-- The sideways phone's viewer (globals.css html.is-scaled .screen .wt): the painting fills the middle
-- of the screen's height, its arrows flank it, and the title, plaque and buttons stand in the right
-- column. W x H are the real CSS window (not the 600-tall scene). Returns the grid's measurements.
function M.sideways_metrics(W, H, aspect)
  local gap = 0.012 * W
  local arrow_w, arrow_h = 56, 82
  local stage_w = math.min(0.48 * W, 0.90 * H * (aspect or 1))
  -- The right column's title must clear the 44 px chrome buttons 12 px into the corner: the title
  -- starts at 64 px (CHROME_BOTTOM), and the shorter action buttons and plaque keep the column in.
  local pad = { top = 0.06 * H, right = 0.03 * W, bottom = 8, left = 0 }
  local free = W - pad.right - 2 * arrow_w - stage_w - 4 * gap
  local right_w = math.min(free, math.max(free / 2, 0.32 * W))
  local left_w = math.max(0, free - right_w)
  local stage_x = pad.left + left_w + gap + arrow_w + gap
  return {
    W = W, H = H, gap = gap, row_gap = 12, pad = pad, chrome_bottom = 64,
    arrow_w = arrow_w, arrow_h = arrow_h, stage_w = stage_w,
    left_w = left_w, right_w = right_w,
    prev_x = pad.left + left_w + gap, stage_x = stage_x,
    next_x = stage_x + stage_w + gap, right_x = stage_x + stage_w + gap + arrow_w + gap,
    -- globals.css html.is-scaled .wt-plaque: width min(100%, 460px) of the 32%+ right column, so
    -- the description gets the whole column and needs fewer lines before it clamps.
    title_font = 30, body_font = 16, plaque_w = math.min(right_w, 460),
    plaque_pad = 16,
  }
end

local function sideways(W, H, safe_top, aspect, title_h, opts)
  local Mx = M.sideways_metrics(W, H, aspect)
  local gap, pad = Mx.row_gap, Mx.pad
  local plaque_h = Mx.plaque_w / 2.0267
  local actions_h = opts.actions_h or 0
  local content = title_h + gap + plaque_h + (actions_h > 0 and gap + actions_h or 0)
  local extra = math.max(0, (H - pad.top - pad.bottom - content) / 2)
  local ty = math.max(Mx.chrome_bottom, pad.top + extra)
  local py = ty + title_h + gap
  local ay = py + plaque_h + gap
  local fh = Mx.stage_w / (aspect or 1)
  local L = {
    font = Mx.title_font, body_font = Mx.body_font, sideways = true,
    title = { x = Mx.right_x, y = ty, w = Mx.right_w, h = title_h },
    frame = { x = Mx.stage_x, y = (H - fh) / 2, w = Mx.stage_w, h = fh },
    plaque = { x = Mx.right_x + (Mx.right_w - Mx.plaque_w) / 2, y = py, w = Mx.plaque_w, h = plaque_h },
    text = { x = Mx.right_x + (Mx.right_w - Mx.plaque_w) / 2 + Mx.plaque_pad,
      y = py + Mx.plaque_pad, w = Mx.plaque_w - 2 * Mx.plaque_pad, h = plaque_h - 2 * Mx.plaque_pad },
    actions_y = ay,
    prev = { x = Mx.prev_x, y = (H - Mx.arrow_h) / 2, w = Mx.arrow_w, h = Mx.arrow_h },
    next = { x = Mx.next_x, y = (H - Mx.arrow_h) / 2, w = Mx.arrow_w, h = Mx.arrow_h },
    close = { x = 12 - 3, y = 12 - 3 + (safe_top or 0), w = (opts.close_face or 40) + 6, h = (opts.close_face or 40) + 6 },
    right_x = Mx.right_x, right_w = Mx.right_w,
  }
  local np = clamp(22, 0.072 * Mx.stage_w, 40)
  L.no_photos = { x = L.frame.x + L.frame.w + clamp(2, 0.008 * Mx.stage_w, 6) - np,
    y = L.frame.y + L.frame.h + clamp(8, 0.03 * Mx.stage_w, 20) - np, w = np, h = np }
  -- .wt-column: the pillar at the left edge, standing on the floor. On the widest, shortest phones
  -- (828x309) the stage takes all of the free width (left_w = 0), so the pillar lands on the Previous
  -- arrow; the decoration goes rather than covering a control.
  local cw = 0.11 * W
  if Mx.prev_x >= 0.03 * W + cw then
    L.column = { x = 0.03 * W, y = H - cw * 527 / 269, w = cw, h = cw * 527 / 269 }
  end
  return L
end

-- W, H: the viewer's content column and the screen in CSS px; safe_top: the notch; aspect: the framed
-- piece's width / height; title_h: the title's laid-out height (its min-height is 2.3 lines). The web's
-- .wt is a flex column: the stage shrinks when the title, plaque, action buttons and rope do not fit
-- (so on a wide desktop the stage is shorter than 95.5cqi). opts: x0 (the column's left edge), links,
-- button_h, button_rows, close_face, sideways. Returns rects { x, y, w, h }.
function M.layout(W, H, safe_top, aspect, title_h, opts)
  opts = opts or {}
  if opts.sideways then return sideways(W, H, safe_top, aspect, title_h or 2.3 * 34, opts) end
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

-- The painting's size in device pixels: the raw image covers the frame's window (as painting_rect
-- draws it), 1.1 times larger, and the screen's real pixel ratio makes that many source pixels.
-- frame: the viewer's frame rect in CSS px; aspect: the framed work's w/h; image_aspect: the raw
-- work's w/h from its smallest derivative. Returns needed width, height.
function M.image_device_size(frame, aspect, image_aspect, dpr)
  local win = (aspect or 1) > 1 and M.FRAME_WINDOW.landscape or M.FRAME_WINDOW.portrait
  local w, h = frame.w * win.w, frame.h * win.h
  local a = image_aspect or (w / h)
  if a > w / h then w = h * a else h = w / a end
  local scale = M.PAINTING_SCALE * (dpr or 1)
  return w * scale, h * scale
end

-- The smallest JPEG the wall offers that covers the displayed painting in device pixels; the largest
-- when none does. nil when the wall has no imageVariants (an older server), so the caller keeps the
-- wide imageUrl. Variants are { width, height, bytes, url }, as PieceDto.imageVariants.
function M.image_choice(variants, frame, aspect, dpr)
  if type(variants) ~= "table" or type(frame) ~= "table" or not frame.w or not frame.h then return nil end
  local largest, largest_w, first_w, first_h
  for _, v in ipairs(variants) do
    local w, h = tonumber(v.width), tonumber(v.height)
    if w and h and w > 0 and h > 0 then
      if not largest or w > largest_w then largest, largest_w = v, w end
      if not first_w then first_w, first_h = w, h end
    end
  end
  if not largest then return nil end
  local need_w, need_h = M.image_device_size(frame, aspect, first_w / first_h, dpr)
  local best
  for _, v in ipairs(variants) do
    local w, h = tonumber(v.width), tonumber(v.height)
    if w and h and w >= need_w and h >= need_h and (not best or w < tonumber(best.width)) then best = v end
  end
  return best or largest
end

-- How many of a picture's own pixels fall across the frame's window, the one measure that compares a
-- framed PNG with a bare artwork JPEG. A framed picture (kind "framed") carries the window at
-- FRAME_WINDOW of its own size; a bare artwork (any other kind) is laid over the window with cover and
-- scaled PAINTING_SCALE (painting_rect), so the window shows its limiting side divided by that scale.
-- pic: { kind, width, height } in pixels; aspect: the framed work's w/h (it picks the window).
function M.window_px(pic, aspect)
  if type(pic) ~= "table" then return 0 end
  local w, h = tonumber(pic.width) or 0, tonumber(pic.height) or 0
  if w <= 0 or h <= 0 then return 0 end
  aspect = tonumber(aspect) or (w / h)
  local win = aspect > 1 and M.FRAME_WINDOW.landscape or M.FRAME_WINDOW.portrait
  if pic.kind == "framed" then return w * win.w end
  local window_aspect = aspect * win.w / win.h
  return math.min(w, h * window_aspect) / M.PAINTING_SCALE
end

-- The device pixels across the frame's window on this screen: what a picture needs to look sharp.
function M.window_need(frame, aspect, dpr)
  if type(frame) ~= "table" or not frame.w then return nil end
  local win = (tonumber(aspect) or 1) > 1 and M.FRAME_WINDOW.landscape or M.FRAME_WINDOW.portrait
  return frame.w * win.w * (dpr or 1)
end

-- Is `candidate` a real improvement over `current`, the picture on screen? Both are { kind, width,
-- height } (kind "framed" for a framed PNG); need is window_need's device pixels (nil: unknown). A
-- picture that already covers the window is kept, and a candidate must bring at least 10% more of the
-- artwork's pixels into the window: a 320 px JPEG never replaces a 1024 px framed PNG because it is
-- "the JPEG". candidate = nil means its size is not known before it is fetched (a piece with no artist
-- wall asks for its framed 1024 tier): then only a current picture below the need asks for it, and
-- swap_in checks the answer's real size before it is drawn.
function M.needs_sharper(current, candidate, aspect, need)
  if type(current) ~= "table" then return true end
  local have = M.window_px(current, aspect)
  if need and have >= need * 0.95 then return false end
  if type(candidate) ~= "table" then return need ~= nil and have < need * 0.9 end
  return M.window_px(candidate, aspect) > have * 1.1
end

-- The answer has landed: draw it only if it brings more of the artwork into the window than the picture
-- on screen (actual decoded sizes, after crop and frame). A blank slot takes any picture.
function M.better_picture(current, incoming, aspect)
  if type(current) ~= "table" then return true end
  return M.window_px(incoming, aspect) > M.window_px(current, aspect) * 1.02
end

-- The widest sized JPEG the wall offers (zoom wants every pixel), nil when there is none. max_side keeps
-- a variant inside the engine's texture limit.
function M.image_largest(variants, max_side)
  if type(variants) ~= "table" then return nil end
  local best, best_w
  for _, v in ipairs(variants) do
    local w, h = tonumber(v.width), tonumber(v.height)
    if w and h and w > 0 and h > 0 and math.max(w, h) <= (max_side or math.huge)
      and type(v.url) == "string" and v.url ~= "" and (not best or w > best_w) then
      best, best_w = v, w
    end
  end
  return best
end

-- The variant a zoom asks for: the smallest JPEG that is at least `need_px` wide (the painting's width
-- on screen at the current zoom, in device pixels), else the widest. A link measured at `fast` bytes a
-- second or better takes the widest at once rather than a transfer for each step. nil without variants.
function M.zoom_choice(variants, need_px, max_side, rate, fast)
  local widest = M.image_largest(variants, max_side)
  if not widest then return nil end
  if rate and fast and rate >= fast then return widest end
  local best
  for _, v in ipairs(variants) do
    local w, h = tonumber(v.width), tonumber(v.height)
    if w and h and w > 0 and math.max(w, h) <= (max_side or math.huge) and type(v.url) == "string" and v.url ~= ""
      and w >= (need_px or 0) and (not best or w < tonumber(best.width)) then best = v end
  end
  return best or widest
end

-- Tap-to-zoom: the painting fills the screen (contain), then pinch / wheel / double-tap zoom it from
-- ZOOM_MIN to ZOOM_MAX times that, and a drag pans it. Pan is the painting centre's offset from the
-- screen centre in CSS px.
M.ZOOM_MIN, M.ZOOM_MAX, M.ZOOM_DOUBLE, M.ZOOM_WHEEL = 1, 5, 2.5, 1.2

-- The visible painting inside a framed piece's rect: the ornament's opening, or the whole rect when the
-- picture is already framed (ornament false).
function M.painting_window(frame, aspect, ornament)
  if not ornament then return frame end
  local win = (aspect or 1) > 1 and M.FRAME_WINDOW.landscape or M.FRAME_WINDOW.portrait
  return { x = frame.x + frame.w * win.x, y = frame.y + frame.h * win.y, w = frame.w * win.w, h = frame.h * win.h }
end

-- The painting's rect on a W x H screen at zoom z and pan (px, py), pan clamped so it never leaves the
-- screen: an axis smaller than the screen stays centred, a larger one keeps its edges at or past the
-- screen's. Returns rect, clamped px, clamped py.
function M.zoom_rect(W, H, aspect, z, px, py)
  aspect = (aspect and aspect > 0) and aspect or 1
  local fw, fh = math.min(W, H * aspect), math.min(H, W / aspect)
  local w, h = fw * z, fh * z
  px = clamp(-math.max(0, (w - W) / 2), px or 0, math.max(0, (w - W) / 2))
  py = clamp(-math.max(0, (h - H) / 2), py or 0, math.max(0, (h - H) / 2))
  return { x = W / 2 + px - w / 2, y = H / 2 + py - h / 2, w = w, h = h }, px, py
end

-- Zoom by `factor` keeping the painting point under (x, y) still, then move by (dx, dy) (a pinch's
-- centre drifting). Returns z, px, py, with z held in ZOOM_MIN..ZOOM_MAX and pan clamped.
function M.zoom_about(W, H, aspect, z, px, py, factor, x, y, dx, dy)
  local z2 = clamp(M.ZOOM_MIN, z * factor, M.ZOOM_MAX)
  local ratio = z2 / z
  local nx = (px or 0) * ratio + (x - W / 2) * (1 - ratio) + (dx or 0)
  local ny = (py or 0) * ratio + (y - H / 2) * (1 - ratio) + (dy or 0)
  local _, cx, cy = M.zoom_rect(W, H, aspect, z2, nx, ny)
  return z2, cx, cy
end

-- A double-tap toggles between the fitted painting and ZOOM_DOUBLE times it.
function M.double_tap_zoom(z) return z > 1.05 and M.ZOOM_MIN or M.ZOOM_DOUBLE end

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

-- The plaque's text under a finger drag from from_y to to_y (CSS px, y down): the text follows the
-- finger, so dragging up reads on and dragging down goes back, clamped to 0..max.
function M.drag_scroll(scroll, max, from_y, to_y)
  local s = (scroll or 0) - ((to_y or 0) - (from_y or 0))
  return math.max(0, math.min(math.max(0, max or 0), s))
end

-- Walkthrough.tsx:26-30: the incoming piece starts 50 px to the side it comes from and the outgoing
-- one leaves the other way; both fade. 0.7 s spring, bounce 0 (Walkthrough.tsx:263).
M.SLIDE_SECONDS, M.SLIDE_PX = 0.7, 50
function M.slide(dir)
  local d = dir > 0 and 1 or -1
  return { from = d * M.SLIDE_PX, to = -d * M.SLIDE_PX }
end

-- .wt-actions .button (museum.css:583): the font is clamp(12, 2.1cqh, 16) with clamp(8, 1.8cqh, 12)
-- above and below and 20 px at the sides; line-height 1.2. The sideways phone uses the web's
-- html.is-scaled 19 px / 13 x 24 px buttons, tall enough for a finger.
function M.button_style(H, sideways)
  if sideways then return { font = 17, pad_x = 22, pad_y = 11.8, h = 17 * 1.2 + 2 * 11.8, gap = 10 } end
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

-- The open piece's picture chain (main/gui/viewer.gui_script pump). While the wall is downloading the
-- tapped piece's own preview the viewer joins it ("join": no request of its own) and the hall hands the
-- result over; otherwise, or once the wall gives up, it walks its sources in order (the artwork JPEG,
-- then the smallest framed PNG), each at most once per visit: a 4xx or a broken image is dead at once,
-- a transient error (Art.transient) is asked again after 1, 2, 4 and 8 s and is dead after that. With
-- every source dead the piece is unavailable until a tap (every source cleared, the wall's too) or the
-- connection coming back (only sources that ran out of retries).
local transient = require("lua.art").transient
M.LOAD_BACKOFF = { 1, 2, 4, 8 }
-- No word from the wall this long after a join (the hall unloaded, its job dropped): go on alone.
M.JOIN_TIMEOUT = 30
-- The wall's own dead set, read-only, in the viewer's URLs (main/hall.script sets it per room visit):
-- function(url) -> true when the wall found that URL dead.
M.wall_dead = nil

-- dead: the viewer's per-visit set (url -> "transient" | "permanent"), shared by the pieces of one open.
function M.url_dead(dead, url, skip_wall)
  if not url then return true end
  if dead and dead[url] then return true end
  return not skip_wall and M.wall_dead ~= nil and M.wall_dead(url) == true
end

-- How a piece opens: on the wall's picture already drawn ("show"), waiting on the wall's download in
-- flight ("join"), or on its own chain ("chain").
function M.open_plan(first)
  if first and first.body then return "show" end
  if first and first.join then return "join" end
  return "chain"
end

-- The hall's side of a join (main/hall.script open_painting, art_retry): will the wall hand the viewer
-- a picture for this piece? Not when it is already in ArtCache (the viewer draws that at once); yes
-- while its job has drawn nothing and is still live, or (`pending`, no job) when the next window
-- refresh adds one, as it does for a piece just recovered from unavailable.
function M.wall_will_deliver(cached, job, pending)
  if cached then return false end
  if job then return not job.displayed and job.state ~= "failed" and job.state ~= "cancelled" end
  return pending == true
end

-- Wait on the wall again (a retry the hall will answer with "wall_art").
function M.load_join(L, now)
  L.state, L.joined_at = "join", now
end

-- o: { key, gen, sources = { { url, kind, main } ... }, dead, join, now }. Missing and repeated URLs
-- are dropped.
function M.loader(o)
  local sources, seen = {}, {}
  for _, s in ipairs(o.sources or {}) do
    if s and s.url and not seen[s.url] then seen[s.url] = true; sources[#sources + 1] = s end
  end
  return { key = o.key, gen = o.gen, sources = sources, dead = o.dead or {}, fails = {},
    state = o.join and "join" or "idle", joined_at = o.now or 0 }
end

local function load_dead(L, url) return M.url_dead(L.dead, url, L.wall_cleared) end

-- The next thing to do: { op = "request", url, kind, main, fallback } or { op = "unavailable" } (once),
-- else nil (joined, a request in flight, a backoff not over, or settled).
function M.load_next(L, now)
  if L.state == "join" then
    if now - L.joined_at < M.JOIN_TIMEOUT then return nil end
    L.state, L.why = "idle", "timeout"
  end
  if L.state == "backoff" then
    if now < L.retry_at then return nil end
    L.state = "idle"
  end
  if L.state ~= "idle" then return nil end
  for i, s in ipairs(L.sources) do
    if not load_dead(L, s.url) then
      local fallback = i > 1 and L.last_i ~= i
      L.state, L.url, L.last_i = "fetch", s.url, i
      return { op = "request", url = s.url, kind = s.kind, main = s.main, fallback = fallback }
    end
  end
  L.state = "unavailable"
  return { op = "unavailable" }
end

-- The answer to the request load_next made: shown (decoded and on screen) or not. False when stale.
function M.load_result(L, url, status, shown, now)
  if L.state ~= "fetch" or L.url ~= url then return false end
  L.url = nil
  if shown then L.state = "shown"; return true end
  if status ~= 200 and transient(status) then
    local n = (L.fails[url] or 0) + 1
    L.fails[url] = n
    if n <= #M.LOAD_BACKOFF then
      L.state, L.retry_at = "backoff", now + M.LOAD_BACKOFF[n]
      return true
    end
    L.dead[url] = "transient"
  else
    L.dead[url] = "permanent" -- a 4xx, or a 200 that would not decode
  end
  L.state = "idle"
  return true
end

-- The wall's word on the joined piece: "show" (its picture is in ArtCache: draw it), "chain" (it gave
-- up, or the picture is gone: go on alone), nil for a word about another piece or a settled join.
function M.load_wall(L, key, ok)
  if not L or L.state ~= "join" or L.key ~= key then return nil end
  if ok then L.state = "shown"; return "show" end
  L.state = "idle"
  return "chain"
end

-- A sharper picture that could not be had: the picture on screen stays, and the URL is not asked again.
function M.load_mark(dead, url, status)
  if url then dead[url] = (status ~= 200 and transient(status)) and "transient" or "permanent" end
end

-- Ask again: "tap" clears every source (and `extra` URLs, the sharp picture) and stops consulting the
-- wall's dead set (the hall is told to clear it); "online" revives an unavailable piece only when a
-- source that ran out of retries is now askable. True when the chain starts again.
function M.load_retry(L, why, extra)
  if why == "tap" then
    if L.state ~= "unavailable" then return false end
    for _, s in ipairs(L.sources) do L.dead[s.url], L.fails[s.url] = nil, nil end
    for _, u in ipairs(extra or {}) do L.dead[u] = nil end
    L.wall_cleared, L.state, L.last_i = true, "idle", nil
    return true
  end
  if L.state ~= "unavailable" then return false end
  for _, s in ipairs(L.sources) do
    if L.dead[s.url] == "transient" then L.dead[s.url], L.fails[s.url] = nil, nil end
  end
  for _, s in ipairs(L.sources) do
    if not load_dead(L, s.url) then L.state, L.last_i = "idle", nil; return true end
  end
  return false
end

return M

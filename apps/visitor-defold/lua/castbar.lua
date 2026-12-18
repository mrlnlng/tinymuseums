-- The page's big cast button, for the empty right bar of a sideways phone (web/engine_template.html).
--
-- The button is DOM, outside the canvas, so its touches never reach Defold. This module is the one place
-- that turns the fishing view's presentation state into the JSON the page's canvas draws, and that parses
-- the page's press/release queue. It is pure: no Defold calls (test/castbar_test.lua runs it under LuaJIT).
-- fishing.gui_script makes the single html5.run per frame that writes the state and reads the queue.
local P = require "lua.pondthumb"
local G = require "lua.pondgame"

local M = {}

-- The full ring, in the gauge's turn coordinates: 0.25 is the top (a Defold pie starts at 3 o'clock and
-- the view rotates the pivot by minus a quarter turn), 1.25 is the same point one turn later. The page
-- draws `(t - 0.25) * 2pi - pi/2`, so these numbers stay exactly the ones the GUI uses.
M.START, M.END = 0.25, 1.25
M.TRACK, M.TRACK_ALPHA = 0x2b1c16, 0.35

local function clamp(v, lo, hi) return math.max(lo, math.min(hi, v)) end
M.clamp = clamp

local function norm(t)
  t = t % 1
  if t < 0.25 then t = t + 1 end
  return t
end

-- Split an interval that crosses the top into the two runs the pie can draw.
local function pieces(low, high)
  local a = norm(low)
  local b = a + (high - low)
  if b > 1.25 then return { { a, 1.25 }, { 0.25, b - 1 } } end
  return { { a, b } }
end

-- Paint [a,b] over a sorted, non-overlapping segment list, keeping the untouched parts and merging runs
-- of the same colour/alpha. Copied from fishing.gui_script's layout_controls2 so the DOM ring is the same
-- picture as the in-scene ring, including the gold sweet zone that the charge progress paints over.
local function overlay(segs, a, b, colour, alpha)
  local out = {}
  for _, s in ipairs(segs) do
    if s.b <= a + 1e-9 or s.a >= b - 1e-9 then out[#out + 1] = s else
      if s.a < a - 1e-9 then out[#out + 1] = { a = s.a, b = a, colour = s.colour, alpha = s.alpha } end
      if s.b > b + 1e-9 then out[#out + 1] = { a = b, b = s.b, colour = s.colour, alpha = s.alpha } end
    end
  end
  out[#out + 1] = { a = a, b = b, colour = colour, alpha = alpha }
  table.sort(out, function(x, y) return x.a < y.a end)
  local merged = {}
  for _, s in ipairs(out) do
    local last = merged[#merged]
    if last and last.colour == s.colour and last.alpha == s.alpha and math.abs(last.b - s.a) < 1e-6 then last.b = s.b
    else merged[#merged + 1] = s end
  end
  return merged
end
M.overlay = overlay

-- The final ring segments: the dark track, then the gauge's intervals over it, all multiplied by `dim`.
-- Returns { {a=, b=, colour=0xRRGGBB, alpha=}, ... } sorted by `a`, covering 0.25..1.25 exactly once.
function M.ring(arcs, dim)
  dim = dim or 1
  local segs = overlay({}, M.START, M.END, M.TRACK, M.TRACK_ALPHA)
  for _, arc in ipairs(arcs or {}) do
    for _, p in ipairs(pieces(arc.low, arc.high)) do
      segs = overlay(segs, p[1], p[2], arc.colour, arc.alpha or 1)
    end
  end
  for _, s in ipairs(segs) do s.alpha = s.alpha * dim end
  return segs
end

local BERRY, EDGE, LOW, CREAM = P.COLOUR.berry, P.COLOUR.berry_edge, P.COLOUR.berry_low, P.COLOUR.cream
local GOLD, GOLD_EDGE, GOLD_LOW, GOLD_INK = P.COLOUR.gold, 0x4a2a10, 0xb8862a, P.COLOUR.gold_ink

function M.skin(label, pressed)
  if label == "TAP!" then return "btn_round_yellow" end
  return pressed and "btn_round_turquoise" or "btn_round_pink"
end

-- The button's words, face colours and ring, exactly as fishing.gui_script's layout_controls2 draws them.
-- o = { phase, power, reel, easy, holding, unavailable, reveal, net, cooling, net_busy, must_buy,
--       buy_cost, nibble }
function M.action(o)
  o = o or {}
  local s = o
  local phase = s.phase or "idle"
  local face, edge, low, ink = BERRY, EDGE, LOW, CREAM
  local label, sub, icon = "CAST", "", "icon-rod"
  local a, pressed = 1, false
  if s.unavailable then
    label, sub, icon = "BACK", "to bank", nil
  elseif s.reveal then
    label, sub, icon, a = "CAUGHT", "tap the card", nil, 0.55
  elseif s.net then
    label, sub, icon = "SCOOP", s.cooling and "settling" or "tap", "fish-net"
    if s.cooling or s.net_busy then a = 0.55 end
  elseif phase == "charging" then
    label, sub, icon, pressed = "HOLD", ("%d%%"):format(math.floor((s.power or 0) * 100 + 0.5)), nil, true
    face, low = P.COLOUR.berry_pressed, 0x7c1430
  elseif phase == "bite" then
    label, sub, icon = "TAP!", "be quick", "icon-hook"
    face, edge, low, ink = GOLD, GOLD_EDGE, GOLD_LOW, GOLD_INK
  elseif phase == "reeling" then
    -- QA F11: while reeling without holding, the button says plainly what to do.
    if s.holding then label, sub, icon, pressed = "REEL", "holding", "icon-rod", true
    else label, sub, icon = "HOLD", "to reel", nil end
  elseif phase == "waiting" then
    label, sub, icon, a = "WAIT", s.nibble and "a nibble" or "for the bite", nil, 0.82
  elseif phase == "flying" then
    label, sub, icon, a = "WAIT", "casting…", nil, 0.58
  elseif phase == "landing" then
    label, sub, icon, a = "WAIT", "landing…", nil, 0.58
  elseif phase == "lost" then
    label, sub = "CAST", "again"
  elseif s.must_buy then
    label, sub, icon = "BUY", s.buy_cost and (tostring(s.buy_cost) .. " stamps") or "", nil
  end
  -- QA F10: a first-timer's idle button teaches the cast.
  if s.tutorial and phase == "idle" and label == "CAST" and sub == "" then label, sub, icon = "TAP", "to cast", nil end

  local arcs, knob = P.gauge(phase, s.power, s.reel, s.easy)
  local dim = 1
  if phase == "flying" or phase == "waiting" or phase == "landing" then dim = 0.62 end
  if phase == "reveal" then dim = 0.5 end
  if s.net and (s.cooling or s.net_busy) then dim = 0.55 end

  return {
    label = label, sub = sub, icon = icon or "",
    face = face, edge = edge, low = low, ink = ink,
    pressed = pressed, disabled = a < 1, alpha = a, marker = knob or -1,
    segments = M.ring(arcs, dim),
    -- A modal picker or a keepsake card owns the screen; the page hides the button but keeps the
    -- ownership flag, so the in-scene button does not flash back underneath.
    hidden = (s.picker_open or s.found) and true or false,
  }
end

-- --- the native button --------------------------------------------------------------------------------
-- The installed app draws the page's #tm-cast picture with Defold GUI nodes: the same state, the same
-- canvas geometry (web/engine_template.html drawCast). These helpers are pure, so the native GUI and its
-- test share the numbers; the GUI only converts them to Screen.ui_live() layout px.
M.NATIVE_REF_H = 600 -- the page's virtual height (lua/screen_scale.lua VIRTUAL_HEIGHT)
M.NATIVE_MIN_SCALE = 0.45 -- the page's shrink floor (screen_scale.MIN_SCALE)
-- The toolbar is a compact centred dock, so the bottom-right corner is free: the button sits in the
-- corner (device feedback: it covered the scene's bucket art one bar-height higher).
M.NATIVE_TOOLBAR = 0
M.NATIVE_MARGIN = 12 -- the gap to the safe edge, and the least gap between any two controls

-- castSize() on the page is 2 * ring * shrink, with shrink = page height / 600 clamped to
-- [MIN_SCALE, 1]. S.css_h is that height in the app's layout space, so the same formula keeps the
-- button the web's on-screen size there (a boosted layout's px are larger, so the size shrinks with it).
-- Device feedback: the first native button was too big, so it is drawn at 60% of the page's size.
M.NATIVE_BUTTON_SCALE = 0.6
function M.native_size(S)
  local h = (S and (S.visible_h or S.css_h)) or M.NATIVE_REF_H
  return 2 * P.RING * clamp(h / M.NATIVE_REF_H, M.NATIVE_MIN_SCALE, 1) * M.NATIVE_BUTTON_SCALE
end

-- The touch target: the drawn box, grown by NATIVE_HIT_PAD on every side and never smaller than
-- NATIVE_HIT_MIN layout px square (a thumb on a shrunk button still lands), kept centred on the button.
M.NATIVE_HIT_PAD = 10
M.NATIVE_HIT_MIN = 44
function M.native_hit(box)
  if not box then return nil end
  local w = math.max(box.w + 2 * M.NATIVE_HIT_PAD, M.NATIVE_HIT_MIN)
  local h = math.max(box.h + 2 * M.NATIVE_HIT_PAD, M.NATIVE_HIT_MIN)
  return { x = box.x + box.w / 2 - w / 2, y = box.y + box.h / 2 - h / 2, w = w, h = h }
end

-- Screen.press answers in GUI design units (y up from the bottom); the rects here are y-down layout px
-- from the visible top-left, as toolbar.gui_script's hit test converts them.
function M.to_layout(S, gx, gy)
  return (gx - S.left) / S.css, (S.top - gy) / S.css
end

-- Is the GUI-unit point (gx, gy) on the button?
function M.native_hit_test(S, box, gx, gy)
  local r = M.native_hit(box)
  if not r then return false end
  local x, y = M.to_layout(S, gx, gy)
  return x >= r.x and x <= r.x + r.w and y >= r.y and y <= r.y + r.h
end

-- The tension/zone bar that replaces the ring on the phone: a horizontal bar of the same width as the
-- reel ("fish") bar, directly above it. `reel` is that bar's rect (pondthumb layout's c.reel, y-down) and
-- u its unit. The ring's turns (START..END) become fractions of the width, so the dark track, the gold
-- sweet zone, the green safe band and the red danger zone are the ring's, laid flat.
M.NATIVE_BAR_H, M.NATIVE_BAR_GAP = 16, 14 -- the gap includes the bar back plate's 2 px pad: 12 px clear
function M.native_bar(st, reel, u)
  if not st or not reel then return nil end
  u = u or 1
  local h = M.NATIVE_BAR_H * u
  local bar = { x = reel.x, y = reel.y - math.max(M.NATIVE_BAR_GAP * u, M.NATIVE_BAR_GAP) - h, w = reel.w, h = h }
  local out = { bar = bar, segs = {}, u = u }
  -- A ring segment is in turn coordinates T (0.25..1.25); the gauge value is T mod 1 (norm() above), so
  -- the one that crosses T = 1 (the gauge's 0 at the top) is cut into two runs on the bar.
  local function put(t0, t1, seg)
    t0, t1 = clamp(t0, 0, 1), clamp(t1, 0, 1)
    if t1 - t0 > 1e-9 then
      out.segs[#out.segs + 1] = { x = bar.x + t0 * bar.w, y = bar.y, w = (t1 - t0) * bar.w, h = h,
        colour = seg.colour, alpha = seg.alpha }
    end
  end
  for _, seg in ipairs(st.segments or {}) do
    if seg.a < 1 then put(seg.a, math.min(seg.b, 1), seg) end
    if seg.b > 1 then put(math.max(seg.a, 1) - 1, seg.b - 1, seg) end
  end
  table.sort(out.segs, function(x, y) return x.x < y.x end)
  if st.marker and st.marker >= 0 then
    out.marker = { x = bar.x + clamp(st.marker, 0, 1) * bar.w, y = bar.y + h / 2, r_edge = 0.8 * h, r = 0.5 * h }
  end
  return out
end

-- A zone's pieces so its ends match the bar's rounded (pill) track ends. Built-in GUI stencils ignore
-- texture alpha (gui.fp has no discard), so a pill-shaped stencil would clip to a plain rectangle; the
-- zones that touch a bar end are drawn rounded there instead. Returns { caps = {rect, ...}, body = rect|nil }:
-- each cap is a rounded (radius h/2) box, body is a square-ended rect. The zones tile the bar without
-- overlap; a cap and its body overlap only inside the cap's inner half (same colour).
function M.native_seg_pieces(seg, bar)
  local eps = 1e-6
  local h, r = bar.h, bar.h / 2
  local x0, x1 = seg.x, seg.x + seg.w
  local left, right = x0 <= bar.x + eps, x1 >= bar.x + bar.w - eps
  local function rect(x, w) return { x = x, y = seg.y, w = w, h = seg.h } end
  if left and right then return { caps = { rect(x0, seg.w) } } end
  if left then
    if seg.w <= h then return { caps = { rect(x0, seg.w) } } end
    return { caps = { rect(x0, h) }, body = rect(x0 + r, seg.w - r) }
  end
  if right then
    if seg.w <= h then return { caps = { rect(x0, seg.w) } } end
    return { caps = { rect(x1 - h, h) }, body = rect(x0, seg.w - r) }
  end
  return { caps = {}, body = rect(x0, seg.w) }
end

-- Bottom-right inside the safe area and clear of the native toolbar. The rects are y-down layout px.
function M.native_box(S, toolbar_h)
  S = S or {}
  local safe = S.safe or {}
  local size = M.native_size(S)
  local w, h = S.css_w or 0, S.css_h or 0
  local right = w - (safe.right or 0) - M.NATIVE_MARGIN
  local bottom = h - (safe.bottom or 0) - (toolbar_h or M.NATIVE_TOOLBAR) - M.NATIVE_MARGIN
  return { x = right - size, y = bottom - size, w = size, h = size }
end

-- #tm-cast shows while the page owns the view and the state is not modal-hidden; a native button also
-- has to fit inside the safe area above the bar.
function M.native_shown(st, S, toolbar_h)
  if not st or st.hidden then return false end
  local box = M.native_box(S, toolbar_h)
  local safe = (S and S.safe) or {}
  local w, h = (S and S.css_w) or 0, (S and S.css_h) or 0
  local usable_w = w - (safe.left or 0) - (safe.right or 0) - 2 * M.NATIVE_MARGIN
  local usable_h = h - (safe.top or 0) - (safe.bottom or 0) - (toolbar_h or M.NATIVE_TOOLBAR) - 2 * M.NATIVE_MARGIN
  return usable_w >= box.w and usable_h >= box.h
end

-- The canvas drawing's measurements as rects in layout px: ring, marker, the three discs, and where the
-- icon and words go. `st` is M.action()'s table, `box` M.native_box()'s. All are y-down.
function M.native_parts(st, box)
  st = st or {}
  local size = math.min(box.w or 0, box.h or 0)
  local u = size / P.RING -- the page's castUnit: castCss / 108
  local cx, cy = box.x + box.w / 2, box.y + box.h / 2
  local a = st.alpha or 0
  local dy = st.pressed and 3 * u or 0
  local drop = st.pressed and 1 * u or 4 * u
  local has_icon = st.icon ~= nil and st.icon ~= ""
  local has_sub = (st.sub or "") ~= ""
  local stack = (has_icon and 26 * u or 0) + 16 * u + (has_sub and 13 * u or 0)
  local y = cy + dy - stack / 2
  local ink = st.ink or P.COLOUR.ink
  local out = {
    u = u, size = size, cx = cx, cy = cy, dy = dy, drop = drop,
    ring = { cx = cx, cy = cy, radius = 49 * u, line = 9 * u, node = 113 * u },
    shadow = { x = cx, y = cy + drop, r = 42 * u, colour = st.low or P.COLOUR.berry_low, alpha = 0.9 * a },
    edge = { x = cx, y = cy + dy, r = 42 * u, colour = st.edge or P.COLOUR.berry_edge, alpha = a },
    face = { x = cx, y = cy + dy + 3 * u, r = 39 * u, colour = st.face or P.COLOUR.berry, alpha = a },
  }
  if st.marker and st.marker >= 0 then
    local mx, my = P.arc_point(cx, cy, 49 * u, st.marker)
    out.marker = { x = mx, y = my, r_edge = 7 * u, r = 4.5 * u }
  end
  if has_icon then
    out.icon = { image = st.icon, x = cx, y = y + 12 * u, w = 24 * u, h = 24 * u, colour = ink, alpha = a }
    y = y + 26 * u
  end
  out.label = { text = st.label or "", x = cx, y = y + 8 * u,
    px = ((st.label and #st.label > 5) and 13 or 16) * u, colour = ink, alpha = a }
  if has_sub then
    out.sub = { text = st.sub, x = cx, y = y + 23.5 * u, px = 11 * u, colour = ink, alpha = 0.9 * a }
  end
  return out
end


-- Is the layout-px point (x, y) on the button's touch target?
function M.native_hit_xy(box, x, y)
  local r = M.native_hit(box)
  if not r then return false end
  return x >= r.x and x <= r.x + r.w and y >= r.y and y <= r.y + r.h
end

-- --- the pond's two bottom corners ----------------------------------------------------------------
-- c is pondthumb.layout()'s table (bait, badge, toggle, reel; y-down layout px), u its unit. The bottom-left
-- column, from the bottom up: the tray (bait circle, rod/net toggle, badge), the reel bar, then the zone
-- bar, `gap` apart. The tray stays where pondthumb put it. Returns pure rects, no Defold calls:
--   tray, reel, zone (the zone bar with its back plate), button (the drawn cast button), reel_dy (how far
--   the reel bar moved) and fits (everything is inside the safe area).
M.COLUMN_GAP = 12
local function union(...)
  local x0, y0, x1, y1
  for _, r in ipairs({ ... }) do
    if r then
      x0, y0 = math.min(x0 or r.x, r.x), math.min(y0 or r.y, r.y)
      x1, y1 = math.max(x1 or r.x + r.w, r.x + r.w), math.max(y1 or r.y + r.h, r.y + r.h)
    end
  end
  return { x = x0, y = y0, w = x1 - x0, h = y1 - y0 }
end
function M.native_column(c, u, S, toolbar_h)
  u = u or 1
  local gap = M.COLUMN_GAP
  local tray = union(c.bait, c.badge, c.toggle)
  local reel = { x = c.reel.x, y = tray.y - gap - c.reel.h, w = c.reel.w, h = c.reel.h }
  local nb = M.native_bar({}, reel, u)
  local pad = 2 * u
  local zone = { x = nb.bar.x - pad, y = nb.bar.y - pad, w = nb.bar.w + 2 * pad, h = nb.bar.h + 2 * pad }
  local out = { tray = tray, reel = reel, zone = zone, reel_dy = reel.y - c.reel.y, button = M.native_box(S, toolbar_h) }
  local safe = (S and S.safe) or {}
  out.fits = zone.y >= (safe.top or 0) + gap and tray.y + tray.h <= (S.css_h or 0)
  return out
end

-- Do two rects overlap (touching edges do not count)?
function M.rects_overlap(a, b)
  return a.x < b.x + b.w and b.x < a.x + a.w and a.y < b.y + b.h and b.y < a.y + a.h
end

-- --- finger tracking -------------------------------------------------------------------------------
-- The button's hold, kept the way main/gui/joystick.gui_script keeps its stick: by the id of the finger that
-- landed on it. touches is action.touch converted to layout px ({id, x, y, pressed, released}); hit(x, y)
-- says whether a point is on the button. The hold lasts until THAT finger releases (or the list empties,
-- or the caller ends it); moves off the button, and any other finger, change nothing.
-- state = { id = nil, at = nil } is the caller's, mutated here. Returns a list of events, each
-- { "down" } or { "up", why = "release"|"cancel", held_ms = n }, in order; `claimed` is true on the
-- list when a new finger landed on the button in this call (so the generic tap must not also take it).
function M.finger_track(state, touches, hit, now)
  local out = { claimed = false }
  touches = touches or {}
  if state.id ~= nil then
    local mine
    for _, f in ipairs(touches) do if f.id == state.id then mine = f; break end end
    if mine and mine.released then
      out[#out + 1] = { "up", why = "release", held_ms = (now or 0) - (state.at or 0) }
      state.id, state.at = nil, nil
    elseif not mine and #touches == 0 and state.id ~= "primary" then
      out[#out + 1] = { "up", why = "cancel", held_ms = (now or 0) - (state.at or 0) }
      state.id, state.at = nil, nil
    end
  end
  if state.id == nil then
    for _, f in ipairs(touches) do
      if f.pressed and not f.released and hit(f.x, f.y) then
        state.id, state.at = f.id, now or 0
        out[#out + 1] = { "down" }
        out.claimed = true
        break
      end
    end
  end
  return out
end

-- End a hold from outside the touch stream (focus lost, button hidden, view closed, a single-touch
-- release). Returns the "up" event or nil when nothing was held.
function M.finger_end(state, why, now)
  if state.id == nil then return nil end
  local ev = { "up", why = why or "cancel", held_ms = (now or 0) - (state.at or 0) }
  state.id, state.at = nil, nil
  return ev
end

-- --- JSON ---------------------------------------------------------------------------------------------
-- Small hand-written JSON so a state costs one short string per frame and the test can compare it exactly.
local function jstr(v)
  return '"' .. tostring(v or ""):gsub('\\', '\\\\'):gsub('"', '\\"') .. '"'
end
M.jstr = jstr

local function jnum(v)
  if v == nil then return "0" end
  if v == math.floor(v) then return ("%d"):format(v) end
  return ("%.4f"):format(v)
end

function M.json(st)
  local segs = {}
  for i, s in ipairs(st.segments or {}) do
    segs[i] = ("[%s,%s,%d,%s]"):format(jnum(s.a), jnum(s.b), s.colour, jnum(s.alpha))
  end
  return ("{\"label\":%s,\"sub\":%s,\"icon\":%s,\"skin\":%s,\"face\":%d,\"edge\":%d,\"low\":%d,\"ink\":%d," ..
    "\"pressed\":%s,\"disabled\":%s,\"alpha\":%s,\"marker\":%s,\"hidden\":%s,\"segments\":[%s]}"):format(
    jstr(st.label), jstr(st.sub), jstr(st.icon), jstr(M.skin(st.label, st.pressed)), st.face, st.edge, st.low, st.ink,
    st.pressed and "true" or "false", st.disabled and "true" or "false", jnum(st.alpha), jnum(st.marker),
    st.hidden and "true" or "false", table.concat(segs, ","))
end

-- The ONE html5.run of a frame: write the draw state, let the page paint it, and return the page's
-- ownership plus the press/release queue in one round trip. `ring` is the in-scene ring's design size
-- (P.RING); the page multiplies it by the shell's shrink to get CSS px, so 2x is exact on every phone.
function M.script(st, ring)
  return "(function(){window.__tmCastOpen=true;window.__tmCastRing=" .. jnum(ring) .. ";" ..
    "window.__tmCast=" .. M.json(st) .. ";" ..
    "try{if(window.__tmCastDraw)window.__tmCastDraw()}catch(e){}" ..
    "var i=window.__tmCastInput||{};" ..
    "return (window.__tmCastOn===true?'1':'0')+' '+Math.floor(i.downSeq||0)+' '+" ..
    "Math.floor(i.upSeq||0)+' '+Math.floor(i.downAt||0)+' '+Math.floor(i.upAt||0)})()"
end

function M.parse_reply(reply)
  if type(reply) ~= "string" then return false, 0, 0, 0, 0 end
  local on, dseq, useq, down, up = reply:match("^([01]) (%d+) (%d+) (%d+) (%d+)$")
  if not on then return false, 0, 0, 0, 0 end
  return on == "1", tonumber(dseq) or 0, tonumber(useq) or 0, tonumber(down) or 0, tonumber(up) or 0
end

function M.open_script(ring)
  return "(function(){window.__tmCastOpen=true;window.__tmCastRing=" .. jnum(ring) ..
    ";window.__tmCastInput={downSeq:0,upSeq:0,downAt:0,upAt:0};window.__tmCast=null;''})()"
end

function M.close_script()
  return "(function(){window.__tmCastOpen=false;window.__tmCastOn=false;window.__tmCast=null;" ..
    "window.__tmCastInput={downSeq:0,upSeq:0,downAt:0,upAt:0};try{if(window.__tmCastHide)window.__tmCastHide()}catch(e){};''})()"
end

-- --- the native queue ---------------------------------------------------------------------------------
-- The touch path records the same four fields the page's window.__tmCastInput carries, so a native
-- press/release runs through the page's consumer unchanged.
function M.queue_new()
  return { downSeq = 0, upSeq = 0, downAt = 0, upAt = 0 }
end

function M.queue_down(q, at)
  q = q or M.queue_new()
  q.downSeq = (q.downSeq or 0) + 1
  q.downAt = at or 0
  return q
end

function M.queue_up(q, at)
  q = q or M.queue_new()
  q.upSeq = (q.upSeq or 0) + 1
  q.upAt = at or 0
  return q
end

function M.queue_reply(q, on)
  q = q or M.queue_new()
  return ((on == false) and "0" or "1") .. (" %d %d %d %d"):format(
    q.downSeq or 0, q.upSeq or 0, q.downAt or 0, q.upAt or 0)
end

-- The one consumer rule shared by the page's reply and the native queue: which sequence numbers are new,
-- in what order the two events happened, and whether the press was a hold (the page's 0.2 s rule). The
-- returned `events` are the handlers to run, in order; `held` is the explicit-hold flag the web uses to
-- make a long press cast on release instead of waiting for a second tap.
function M.events(down_seq, up_seq, down, up, prev_down, prev_up)
  down_seq, up_seq, down, up = down_seq or 0, up_seq or 0, down or 0, up or 0
  local down_new = down_seq ~= (prev_down or 0)
  local up_new = up_seq ~= (prev_up or 0)
  local out = {
    down_seq = down_seq, up_seq = up_seq, down_new = down_new, up_new = up_new,
    held = down > 0 and up > 0 and (up - down) >= G.TAP_CAST_SECONDS * 1000,
    events = {},
  }
  if down_new and up_new then
    if up >= down then out.events[1], out.events[2] = "down", "up"
    else out.events[1], out.events[2] = "up", "down" end
  elseif down_new then
    out.events[1] = "down"
  elseif up_new then
    out.events[1] = "up"
  end
  return out
end

return M

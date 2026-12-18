-- The pond fishing view's "thumb dock": one round cast/reel button under the right thumb, the bait dock
-- under the left, a top-centre tip pill, the reeling progress bar and the bait pouch. Presentation only —
-- the charge, bite and reel numbers all come from lua/pondgame.lua, so nothing here changes the game.
--
-- Every measurement below is a design CSS px from the owner's mocks (.omc/handoffs/fishing-ux/spec/*.html,
-- drawn at 828x309). layout() scales them into the fishing view's layout space: on a sideways phone one
-- layout px is `shrink` real CSS px (so a 108 design px ring is 108 real px on every phone), elsewhere the
-- dock grows with the short side so tablets and computers get the same design, larger, still in the corners.
-- Pure: no Defold calls (test/pondthumb_test.lua runs it under LuaJIT).
local G = require "lua.pondgame"

local M = {}

-- Design constants (CSS px at 828x309).
M.RING = 108
M.BUTTON = 84
M.BUTTON_INSET = 12
M.BAIT = 64
M.BADGE_W, M.BADGE_H = 26, 22
M.TOOL = 44
M.TOGGLE_PAD, M.TOGGLE_GAP = 3, 2
M.TOGGLE_W = M.TOGGLE_PAD * 2 + M.TOOL * 2 + M.TOGGLE_GAP
M.TOGGLE_H = M.TOGGLE_PAD * 2 + M.TOOL
M.GAP = 10
M.RIGHT = 50
M.LEFT = 50
M.BOTTOM = 12
M.ACTION_BOTTOM = 10
M.TIP_TOP = 12
M.TIP_H = 28
M.TIP_PAD_L, M.TIP_PAD_R, M.TIP_DOT, M.TIP_GAP = 10, 14, 12, 8
M.REEL_W, M.REEL_LABEL_H, M.REEL_GAP, M.REEL_TRACK_H, M.REEL_MARKER = 300, 16, 6, 18, 30
M.REEL_BOTTOM = 22
M.POUCH_W = 448
M.POUCH_PAD = 12
M.POUCH_HEAD = 22
M.POUCH_CARD_W, M.POUCH_CARD_H = 100, 104
M.POUCH_CARD_GAP = 8
M.POUCH_H = M.POUCH_PAD * 2 + M.POUCH_HEAD + M.POUCH_CARD_GAP + M.POUCH_CARD_H
M.PICKER_W, M.PICKER_H = 340, 258

-- Colours (0xRRGGBB) from the mocks' HTML.
M.COLOUR = {
  ink = 0x3a2418, berry = 0xc8234f, berry_edge = 0x4a1622, berry_low = 0x7c1430, berry_pressed = 0xa51c42,
  gold = 0xf2c14e, gold_ink = 0x3a2418, cream = 0xfff8ee, paper = 0xfffdf8, teal = 0x4d8a8c,
  teal_edge = 0x5f9a2e, safe = 0x7cc46a, danger = 0xe2384f, fill = 0xffe6ee, track = 0x2b1c16,
  card_edge = 0x8a5a3c, buff = 0xf7e6c4, grey = 0xc9a98a, muted = 0x8b7363,
  wager = 0xf7d97a, tier = 0xd8ecd0, stamps = 0xf3c2d6, badge_new = 0xc22252,
}

local function clamp(v, lo, hi) return math.max(lo, math.min(hi, v)) end
M.clamp = clamp

-- Layout px per design px. A sideways phone keeps the mock's real CSS size; wider windows scale up a
-- little with their short side (never bigger than 1.6x, so the dock stays a thumb dock, not a billboard).
function M.unit(W, H, phone_landscape, shrink)
  if phone_landscape and shrink and shrink > 0 then return 1 / shrink end
  return clamp(math.min(W or 0, H or 0) / 600, 1, 1.6)
end

-- The dock's rects in the fishing view's layout px (y down from the top). o: safe {left,right,top,bottom}
-- in the same layout px, phase, owns_net, member, reel, easy, power, u, bar_top. `bar_top` is the shared
-- toolbar's top in the same layout px; the dock then ends 8 real CSS px above it (8 * u layout px) rather
-- than under it. It is absent from the pure tests, which keep the safe-area-only layout.
function M.layout(W, H, o)
  o = o or {}
  local u = o.u or M.unit(W, H, o.phone, o.shrink)
  local safe = o.safe or {}
  local sl, sr, st, sb = safe.left or 0, safe.right or 0, safe.top or 0, safe.bottom or 0
  if o.bar_top and o.bar_top > 0 then
    -- A bottom margin measured up from H: the bar's top less the 8 px gap.
    sb = math.max(sb, H - (o.bar_top - 8 * u))
  end
  local out = { u = u }

  local ring = { x = W - sr - M.RIGHT * u - M.RING * u, y = H - sb - M.ACTION_BOTTOM * u - M.RING * u,
    w = M.RING * u, h = M.RING * u }
  out.ring = ring
  out.button = { x = ring.x + M.BUTTON_INSET * u, y = ring.y + M.BUTTON_INSET * u, w = M.BUTTON * u, h = M.BUTTON * u }
  out.button_cx, out.button_cy = ring.x + ring.w / 2, ring.y + ring.h / 2
  out.gauge_r = 49 * u -- the mock's circle r=49 inside a 108 box
  out.knob = 14 * u

  out.bait = { x = sl + M.LEFT * u, y = H - sb - M.BOTTOM * u - M.BAIT * u, w = M.BAIT * u, h = M.BAIT * u }
  out.badge = { x = out.bait.x + out.bait.w - 6 * u - M.BADGE_W * u, y = out.bait.y - 6 * u,
    w = M.BADGE_W * u, h = M.BADGE_H * u }
  out.toggle = { x = out.bait.x + out.bait.w + M.GAP * u, y = H - sb - M.BOTTOM * u - M.TOGGLE_H * u,
    w = M.TOGGLE_W * u, h = M.TOGGLE_H * u }
  local stack_tools = o.owns_net and out.toggle.x + out.toggle.w > ring.x - 8 * u
  if stack_tools then
    out.toggle.x = out.bait.x
    out.toggle.y = out.bait.y - 8 * u - out.toggle.h
  end
  out.tools = {}
  for i = 1, 2 do
    out.tools[i] = { x = out.toggle.x + (M.TOGGLE_PAD + (i - 1) * (M.TOOL + M.TOGGLE_GAP)) * u,
      y = out.toggle.y + M.TOGGLE_PAD * u, w = M.TOOL * u, h = M.TOOL * u }
  end
  local label_after = o.owns_net and not stack_tools and out.toggle or out.bait
  out.name = { x = label_after.x + label_after.w + M.GAP * u, y = label_after.y + label_after.h - 6 * u }

  out.tip = { x = W / 2, y = st + M.TIP_TOP * u, h = M.TIP_H * u, w = (o.tip_w or 0) }

  local rb = { x = sl + M.LEFT * u, y = H - sb - M.REEL_BOTTOM * u - (M.REEL_LABEL_H + M.REEL_GAP + M.REEL_TRACK_H) * u,
    w = math.min(M.REEL_W * u, math.max(80 * u, ring.x - sl - (M.LEFT + 12) * u)),
    h = (M.REEL_LABEL_H + M.REEL_GAP + M.REEL_TRACK_H) * u }
  rb.label_y = rb.y + M.REEL_LABEL_H * u / 2
  rb.track = { x = rb.x, y = rb.y + (M.REEL_LABEL_H + M.REEL_GAP) * u, w = rb.w, h = M.REEL_TRACK_H * u }
  rb.marker_y = rb.track.y + rb.track.h / 2
  out.reel = rb

  -- Keep the four cards inside both safe edges. On narrow windows the pouch can reach over to the
  -- cast button, so pin it above both controls.
  local left, right = sl + 8 * u, W - sr - 8 * u
  local fit = math.min(1, (right - left) / (M.POUCH_W * u))
  local function anchor(w) return math.min(out.bait.x, right - w) end
  local pw = M.POUCH_W * u * fit
  local dock_top = stack_tools and out.toggle.y or out.bait.y
  local bottom = (anchor(pw) + pw > ring.x and math.min(dock_top, ring.y) or dock_top) - 12 * u
  fit = math.min(fit, math.max(0.1, (bottom - st - 4 * u) / (M.POUCH_H * u)))
  pw = M.POUCH_W * u * fit
  local ph = M.POUCH_H * u * fit
  out.pouch = { x = anchor(pw), y = bottom - ph, w = pw, h = ph, pad = M.POUCH_PAD * u * fit, head = M.POUCH_HEAD * u * fit,
    card_w = M.POUCH_CARD_W * u * fit, card_h = M.POUCH_CARD_H * u * fit, gap = M.POUCH_CARD_GAP * u * fit }
  out.tiles = {}
  local p = out.pouch
  for i = 1, 4 do
    out.tiles[i] = { x = p.x + p.pad + (i - 1) * (p.card_w + p.gap), y = p.y + p.pad + p.head + p.gap,
      w = p.card_w, h = p.card_h }
  end

  out.picker = { x = (W - math.min(M.PICKER_W * u, W - 24 * u)) / 2,
    y = (H - math.min(M.PICKER_H * u, H - 24 * u)) / 2,
    w = math.min(M.PICKER_W * u, W - 24 * u), h = math.min(M.PICKER_H * u, H - 24 * u) }
  return out
end

-- The gauge's coloured arcs as fractions of the ring (0 at the top, clockwise). Uses pondgame's numbers
-- only: SWEET_LOW..SWEET_HIGH for a cast, safe_band()/DANGER_TENSION/GOLD_BAND for a reel.
function M.gauge(phase, power, reel, easy)
  local arcs = {}
  local p = phase
  if p == "charging" then
    arcs[#arcs + 1] = { low = 0, high = clamp(power or 0, 0, 1), colour = M.COLOUR.fill, width = 8, butt = true }
    arcs[#arcs + 1] = { low = G.SWEET_LOW, high = G.SWEET_HIGH, colour = M.COLOUR.gold, width = 11 }
  elseif p == "bite" then
    arcs[#arcs + 1] = { low = 0, high = 1, colour = M.COLOUR.gold, width = 8, butt = true }
  elseif p == "reeling" or p == "landing" then
    local band = G.safe_band(easy)
    arcs[#arcs + 1] = { low = band.low, high = band.high, colour = M.COLOUR.safe, width = 8, butt = true }
    arcs[#arcs + 1] = { low = G.DANGER_TENSION, high = 1, colour = M.COLOUR.danger, width = 8, butt = true }
    if reel and reel.treasure_revealed and not reel.treasure_grabbed then
      arcs[#arcs + 1] = { low = G.GOLD_BAND.low, high = G.GOLD_BAND.high, colour = M.COLOUR.gold, width = 8, butt = true }
    end
  else
    -- idle / waiting / flying / lost: the sweet zone stays visible as the thing to aim for, dimmed by the
    -- caller when the line is out.
    arcs[#arcs + 1] = { low = G.SWEET_LOW, high = G.SWEET_HIGH, colour = M.COLOUR.gold, width = 8, alpha = 0.9 }
  end
  local knob
  if p == "charging" then knob = clamp(power or 0, 0, 1)
  elseif p == "reeling" and reel then knob = clamp(reel.tension or 0, 0, 1) end
  return arcs, knob
end

-- A point on the gauge circle. t = 0 at the top, clockwise. Returns CSS-down x, y and the angle.
function M.arc_point(cx, cy, r, t)
  local a = -math.pi / 2 + t * math.pi * 2
  return cx + r * math.cos(a), cy + r * math.sin(a), a
end

-- Segment centres for an arc: n boxes, each a little longer than its chord so the ring reads as one
-- stroke. Returns { {x,y,turn,w,h}, ... } in CSS px; the GUI turns each by -turn (its y points up).
function M.arc_segments(cx, cy, r, low, high, n, width)
  local out = {}
  n = math.max(1, math.floor(n))
  local span = (high - low) * math.pi * 2
  local len = math.max(width or 8, math.abs(span) * r / n) * 1.24
  for i = 1, n do
    local t = low + (high - low) * (i - 0.5) / n
    local x, y = M.arc_point(cx, cy, r, t)
    out[i] = { x = x, y = y, turn = t * math.pi * 2, w = len, h = width or 8 }
  end
  return out
end
M.arc_count = function(span, per_turn)
  return math.max(3, math.ceil(math.abs(span or 0) * (per_turn or 96)))
end

-- Dashes around an ellipse (the dashed landing marker). n dashes each covering `cover` of its slice.
function M.ellipse_dashes(cx, cy, rx, ry, n, cover)
  local out = {}
  n = math.max(4, math.floor(n or 12))
  cover = cover or 0.55
  for i = 0, n - 1 do
    local a = (i + 0.5) / n * math.pi * 2
    local x, y = cx + rx * math.cos(a), cy + ry * math.sin(a)
    local dx, dy = -rx * math.sin(a), ry * math.cos(a)
    local len = math.sqrt(dx * dx + dy * dy) * math.pi * 2 / n * cover
    local turn = math.atan2(dy, dx)
    out[i + 1] = { x = x, y = y, turn = turn, w = math.max(3, len), h = 2 }
  end
  return out
end

-- The short tip-pill line for a phase (the longer copy stays in lua/pondview.lua for other places).
-- o: touch, nibble, net {cooling}, unavailable, lost (the room's notice text), stage, tapped (the charge
-- began with a quick tap or click and waits for a second one, not a release).
function M.hint(s, o)
  o = o or {}
  if o.unavailable then return "Another visitor is fishing here", "ink" end
  if o.lost then return o.lost, "danger" end
  if o.net then
    if o.net.cooling then return "Let the water settle", "gold" end
    return "Tap Scoop when a shadow crosses the ring", "teal"
  end
  local p = s and s.phase or "idle"
  if p == "charging" then
    if o.tapped then return (o.touch and "Tap" or "Click") .. " again in the gold!", "gold" end
    return "Let go in the gold!", "gold"
  end
  if p == "bite" then return "Bite! Tap now", "danger" end
  if p == "reeling" then return "Hold to reel · let go when it turns red", "gold" end
  if p == "flying" then return "Casting…", "gold" end
  if p == "waiting" then return s.nibble_active and "A nibble — wait for the bite" or "Watch the bobber…", "gold" end
  if p == "landing" then return "Landing…", "gold" end
  if p == "lost" then return "The one that got away — tap to cast again", "danger" end
  if o.must_buy then return "Out of bait — tap it to buy more", "danger" end
  return "Hold Cast, let go in the gold", "gold"
end

-- The catch card's design height with `extra` compact info lines and an optional live-bait row. The GUI
-- shrinks the whole card (fonts included) by the returned factor when a phone is shorter than the design.
M.CARD_W, M.CARD_PAD, M.CARD_ART, M.CARD_GAP = 420, 16, 120, 16
M.CARD_BASE_H, M.CARD_BUTTON, M.CARD_CHIP, M.CARD_LINE = 203, 44, 22, 16
function M.card_height(extra_lines, chain_row)
  return M.CARD_BASE_H + (extra_lines or 0) * M.CARD_LINE + (chain_row and (M.CARD_BUTTON + 6) or 0)
end
function M.card_scale(u, H, W, extra_lines, chain_row, margin)
  margin = margin or 8 * u
  local h = M.card_height(extra_lines, chain_row)
  return math.min(u, (H - 2 * margin) / h, (W - 2 * margin) / M.CARD_W)
end

return M

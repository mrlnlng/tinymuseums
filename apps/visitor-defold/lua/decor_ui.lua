-- The personal room's controls laid out as the web lays them out (styles/museum.css .room-actions,
-- .letter-mailbox, .decor-drawer, .decor-toolbar, .decor-toast, .letter-sheet; the phone rules under
-- 560 px), in CSS pixels with y down. Text widths and line counts come from the caller, which measures
-- them with the game's fonts. Held to the web's measured boxes at 390x844 by test/decor_ui_test.lua.
-- No Defold calls.
local M = {}

M.FONT = {
  enter = 15, done = 14, chip = 12.5, card = 10.5, caption = 10.5, meter_name = 15, hint = 12,
  mailbox_label = 9.5, badge = 11, toast = 13, notice = 12.5,
  kicker = 12, title = 24, body = 14.82, signature = 24, quest = 13, quest_label = 10, next = 13,
}
M.LINE = { caption = 12.6, body = 1.4 * 14.82, hint = 22, title = 25.2, kicker = 11, quest = 36, notice = 11 }

-- The letter sheet's faces follow the browser window's vw clamps (museum.css): the title is
-- clamp(24px, 6vw, 32px), the body clamp(14px, 3.8vw, 16px), the signature clamp(24px, 6vw, 30px).
-- W is the stage's CSS width; it tracks 100vw closely and lands in the same clamp bucket at the
-- three audit sizes (a wider window than the stage only matters between the clamp stops).
local function clamp(lo, v, hi) return math.max(lo, math.min(hi, v)) end
function M.fonts(W)
  local F = {}
  for k, v in pairs(M.FONT) do F[k] = v end
  F.title = clamp(24, 0.06 * W, 32)
  F.body = clamp(14, 0.038 * W, 16)
  F.signature = clamp(24, 0.06 * W, 30)
  return F
end
function M.lines(W)
  local F, L = M.fonts(W), {}
  for k, v in pairs(M.LINE) do L[k] = v end
  L.title = F.title * 1.05
  L.body = F.body * 1.4
  L.signature = F.signature
  return L
end

-- .room-actions (right 16 + 56 + 14, bottom 18, 56 tall) with the Decorate button, and the mailbox.
function M.idle(W, H, safe, enter_text_w, o)
  o = o or {}
  local L = {}
  local ew = enter_text_w + 40
  L.enter = { x = W - 86 - safe.right - ew, y = H - 18 - safe.bottom - 56 + (56 - 38) / 2, w = ew, h = 38 }
  local mb = { x = 12 + safe.left, y = 12 + safe.top, w = 62.67, h = 55 }
  L.mailbox = mb
  -- A phone draws the room's controls through the panel boost, so the web's 62.67x55 mailbox would be
  -- a 43.9x38.5 tap target. The art keeps its box; the touch area around it reaches 44 CSS px, and
  -- the caption under it grows from 9.5 to 13 layout px (9.1 CSS px).
  L.mailbox_hit = o.phone and { x = mb.x - 2, y = mb.y - 2, w = mb.w + 4, h = mb.h + 10 } or mb
  L.label_font = o.phone and 13 or M.FONT.mailbox_label
  L.envelope = { x = mb.x + 13.33, y = mb.y + 9, w = 36, h = 28 }
  L.label_y = mb.y + 38 + 4.5 -- the label's middle
  L.badge = { x = mb.x + mb.w - 3 + 7 - 20, y = mb.y + 3 - 7, w = 20, h = 20 }
  return L
end

-- The drawer. o: caption_lines, done_text_w, notice_lines (0 for none), hint (bool), safe_bottom.
-- On a computer (museum.css's default rules) the drawer is full width with 12 px sides and 10 px
-- top, 92 px cards; from 559 px down the phone rules use 8 px padding, 5 px gaps and 80 px cards.
function M.drawer(W, H, o)
  local L = {}
  local phone = o.phone ~= nil and o.phone or W < 560
  local pad, gap, pad_top = phone and 8 or 12, phone and 5 or 6, phone and 8 or 10
  -- On a computer the meter's name row is 45 px tall (the 20 px title face), so the head is 71.6
  -- whatever the caption wraps to; the phone head follows the caption's lines.
  local head_h = 33 + 3 + o.caption_lines * M.LINE.caption + 3 + 8
  if not phone then head_h = math.max(71.6, head_h) end
  local notice_h = (o.notice_lines or 0) > 0 and (12 + o.notice_lines * M.LINE.notice) or 0
  local hint_h = phone and M.LINE.hint or 11
  local chip_h = phone and 30 or 29
  local cards_h = 9 + math.max(o.cards_h or 94.1, phone and 94.1 or 103) + 6
  local h = 3 + pad_top + head_h + gap + (notice_h > 0 and notice_h + gap or 0) + chip_h + gap
    + (o.hint and 2 + hint_h + gap or 0) + cards_h + pad_top + (o.safe_bottom or 0)
  L.drawer = { x = 0, y = H - h, w = W, h = h }
  local x0, inner = pad, W - 2 * pad
  local y = L.drawer.y + 3 + pad_top
  L.head = { x = x0, y = y, w = inner, h = head_h }
  local done = { w = o.done_text_w + 32, h = phone and 30.8 or 31.3 }
  done.x = x0 + inner - done.w
  done.y = y + (head_h - done.h) / 2
  L.done = done
  L.undo = { x = done.x - 6 - 34, y = y + (head_h - 34) / 2, w = 34, h = 34 }
  -- .decor-status: the dot, then (offline only) its words 5 px after it. The meter is content-sized
  -- (the web never stretches it across the free room), so it gives up the room but is held near the
  -- name's width.
  local status_w = o.status_text_w and o.status_text_w + 5 or 0
  L.dot = { x = L.undo.x - 6 - 8 - status_w, y = y + (head_h - 8) / 2, w = 8, h = 8 }
  if o.status_text_w then L.status = { x = L.dot.x + 8 + 5, y = L.dot.y + 4, w = o.status_text_w } end
  local meter_w = inner - (done.w + 6 + 34 + 6 + 8 + status_w) - 10
  if not phone then meter_w = math.min(meter_w, 300) end
  L.meter_w = meter_w
  L.stars = { x = x0, y = y + (33 - 20) / 2, w = phone and 95.6 or 106, h = 20 }
  L.meter_name = { x = x0 + (phone and 95.6 or 106) + 8, y = y, h = 33 }
  L.caption = { x = x0, y = y + 36, w = meter_w, h = o.caption_lines * M.LINE.caption }
  L.bar = { x = x0, y = y + head_h - 8, w = meter_w, h = 8 }
  y = y + head_h + gap
  if notice_h > 0 then
    L.notice = { x = x0, y = y, w = inner, h = notice_h }
    y = y + notice_h + gap
  end
  L.chips = { x = x0, y = y, w = inner, h = chip_h }
  y = y + chip_h + gap
  if o.hint then
    L.hint = { x = x0 + 6, y = y + 2, w = inner - 12, h = hint_h }
    y = y + 2 + hint_h + gap
  end
  L.cards = { x = x0, y = y, w = inner, h = cards_h }
  return L
end

-- One chip per label width; `extra` is the count or stamp bubble inside a chip (0 for none).
function M.chips(row, widths, extra, phone)
  -- Not `phone ~= nil and phone or true`: a passed false would become true, and the computer drawer
  -- never got its far-right Shop (NEW).
  if phone == nil then phone = true end
  local h = phone and 30 or 29
  local out, x = {}, row.x
  for i, tw in ipairs(widths) do
    local w = tw + 24 + 4 + ((extra and extra[i] or 0) > 0 and extra[i] + 6 or 0)
    out[i] = { x = x, y = row.y, w = w, h = h }
    x = x + w + 6
  end
  -- museum.css .decor-chip.is-shop { margin-left: auto }: on the computer drawer the last tab (Shop)
  -- sits at the row's far right, not right after "In room" (NEW). When the chips overflow there is no
  -- free room and it stays in document order, as the web's scroll row does.
  local last = out[#out]
  if not phone and last and row.w and x - 6 <= row.x + row.w then last.x = row.x + row.w - last.w end
  return out, x - 6 - row.x
end

-- Cards in a row: the 80x94 (phone) or 92x? (computer) card, its 56x48 / 64x56 picture and the name.
function M.card(row, i, phone)
  phone = phone ~= nil and phone or true
  local w, art_w, art_h = phone and 80 or 92, phone and 56 or 64, phone and 48 or 56
  local x = row.x + (i - 1) * (w + 8)
  local c = { x = x, y = row.y + 9, w = w, h = 94.1 }
  c.art = { x = x + (w - art_w) / 2, y = c.y + 10, w = art_w, h = art_h }
  c.name_y = c.y + 10 + art_h + 4 -- the top of the name
  return c
end

-- A card's height (.decor-card, flex column, gap 4): its art (a size plan sits 13 px in from top and
-- bottom), the name and the buy button when it has one. The row's cards all stretch to the tallest.
function M.card_height(name_lines, buy_h, size_art, phone)
  phone = phone ~= nil and phone or true
  local art, line = phone and 48 or 56, phone and 12.075 or 13.225
  return 10 + art + (size_art and 26 or 0) + 4 + name_lines * line + (buy_h and 4 + buy_h or 0) + 8
end

-- The cards' x in a row: group labels (17 wide, written upwards) and cards (80 or 92) with 8 px between.
function M.row(row_x, kinds, phone)
  phone = phone ~= nil and phone or true
  local out, x = {}, row_x
  for i, kind in ipairs(kinds) do
    out[i] = x
    x = x + (kind == "label" and 17 or (phone and 80 or 92)) + 8
  end
  return out, x - 8 - row_x
end

-- The toolbar rides 10 px above the selected thing's top, centred on it.
function M.toolbar(left, top)
  local t = { x = left - 38, y = top - 10 - 40, w = 76, h = 40 }
  t.flip = { x = t.x + 4, y = t.y + 4, w = 32, h = 32 }
  t.away = { x = t.x + 40, y = t.y + 4, w = 32, h = 32 }
  return t
end

-- The "more things this way" edge pills ride at 38 % of the height. On a short upright phone that put
-- them on the tab line (and, before the buttons moved, on Done); keep them between the top button row
-- and the tab line. L is the drawer layout (lua/room_drawer.lua), or nil.
function M.edge_y(H, h, L)
  local y = H * 0.38
  if L and L.tab_line then y = math.min(y, L.tab_line.y - 8 - h) end
  local row = L and L.actions_row
  if row then y = math.max(y, row.y + row.h + 8) end
  return y
end

-- Where the floating item toolbar may sit: its top no higher than lo, its bottom no lower than hi.
-- Over the room only: below the upright button row and above the tab line, both the drawer's.
function M.toolbar_band(H, L, safe)
  safe = safe or {}
  local lo = 6 + (safe.top or 0)
  local row = L and L.actions_row
  if row then lo = math.max(lo, row.y + row.h + 8) end
  local bottom = H
  if L and L.mode ~= "side" then bottom = L.tab_line and L.tab_line.y or L.panel.y end
  return lo, bottom - 8 - (safe.bottom or 0)
end

-- A toast keeps clear of the upright button row when that row has had to drop under Percy.
function M.toast_clear(r, L)
  local row = L and L.actions_row
  if row and r.x + r.w > row.x and r.y < row.y + row.h + 6 and r.y + r.h > row.y then r.y = row.y + row.h + 6 end
  return r
end

-- The top edge of Juno's builds pill, which spans x..x+w and would sit at `top`. `bar` is what the page's
-- toolbar covers, in the same units: { left, header, bottom } = the pill's left edge, the bottom of the toolbar,
-- mail and goal, and the bottom of the chat under them (nil while the toolbar is hidden). On an upright phone the
-- toolbar reaches past the middle of the screen, so the pill drops below it; an open chat panel, which is as wide
-- as the phone, pushes it further down.
function M.build_top(x, w, top, bar, H)
  if not bar or x + w + 8 <= bar.left then return top end
  local panel = bar.bottom > bar.header + 60 and bar.bottom < H * 0.75
  return math.max(top, (panel and bar.bottom or bar.header) + 8)
end

function M.toast(W, text_w)
  local w = text_w + 36 + 4
  return { x = (W - w) / 2, y = 70, w = w, h = 34 }
end

-- .room-arrival runs 2.6 s, 1.4 s under reduced motion, and goes when the iris ends (onAnimationEnd);
-- the plaque inside keeps its own 2.6 s timing. Returns the iris's and the plaque's progress (0..1), and done.
M.ARRIVAL, M.ARRIVAL_STILL = 2.6, 1.4
function M.arrival(elapsed, still)
  local iris = still and M.ARRIVAL_STILL or M.ARRIVAL
  return math.min(1, elapsed / iris), math.min(1, elapsed / M.ARRIVAL), elapsed >= iris
end

-- room-broom-pulse 2.4 s: scale 1 -> 1.06 -> 1, and a 22 px gold shadow (65%) that comes and goes with it.
-- Returns the scale and the halo's alpha; the halo texture is about a third as strong at the button's rim.
M.BROOM_HALO = 96
function M.broom_pulse(clock)
  local wave = 0.5 - 0.5 * math.cos(clock / 2.4 * 2 * math.pi)
  return 1 + 0.06 * wave, wave
end

-- The letter sheet, unrotated, in screen px. o: title_lines, paragraphs (line counts, signature last
-- excluded), quest (bool), next (bool). Text boxes are relative to the screen.
function M.sheet(W, H, o)
  local phone = W < 520
  local F, LH = M.fonts(W), M.lines(W)
  local w = math.min(W - 32, 520)
  -- museum.css: 30px 28px 24px on a computer, 26px 18px 20px from 520 px down; the title, body and
  -- quest are 8 px in from the content's left (4 on a phone).
  local pad_x, pad_top, pad_bottom, margin = phone and 18 or 28, phone and 26 or 30, phone and 20 or 24, phone and 4 or 8
  local inner_x = 2 + pad_x
  local L = { parts = {}, font = F, line = LH }
  local y = 2 + pad_top
  L.kicker = { y = y, h = LH.kicker }
  y = y + LH.kicker + 4
  L.title = { y = y, h = o.title_lines * LH.title }
  y = y + L.title.h + 14
  L.paragraphs = {}
  local last_margin = 0
  for i, lines in ipairs(o.paragraphs) do
    L.paragraphs[i] = { y = y, h = lines * LH.body }
    y = y + lines * LH.body + 13
    last_margin = 13
  end
  -- Margins collapse: the signature's 18 above replaces the paragraph's 13 below.
  y = y - last_margin + 18
  L.signature = { y = y, h = LH.signature }
  y = y + LH.signature + 18
  -- o.blocks: heights of boxes (the sale card, the waiting strip, a button) stacked, 10 apart, under the signature.
  L.blocks = {}
  for i, bh in ipairs(o.blocks or {}) do
    L.blocks[i] = { y = y, h = bh }
    y = y + bh + 10
  end
  if #L.blocks > 0 and o.quest == false then y = y - 10 end
  if o.quest ~= false then -- a note from Percy has no quest row
    L.quest = { y = y, h = M.LINE.quest }
    y = y + M.LINE.quest
  end
  if o.next then
    L.next = { y = y + 16, h = 34 }
    y = y + 16 + 34
  end
  local h = y + pad_bottom + 2
  L.sheet = { x = (W - w) / 2, y = math.max(16, (H - h) / 2), w = w, h = h }
  local text_x, text_w = L.sheet.x + inner_x + margin, w - 2 * inner_x - margin
  for _, b in ipairs({ L.title, L.signature, L.quest }) do b.x, b.w = text_x, text_w; b.y = L.sheet.y + b.y end
  L.title.w = text_w - (o.title_cut or 0) -- room for Percy's avatar beside the title
  for _, b in ipairs(L.blocks) do b.x, b.w, b.y = L.sheet.x + inner_x, w - 2 * inner_x, L.sheet.y + b.y end
  for _, b in ipairs(L.paragraphs) do b.x, b.w = text_x, text_w; b.y = L.sheet.y + b.y end
  L.kicker.x, L.kicker.w = L.sheet.x + inner_x, w - 2 * inner_x
  L.kicker.y = L.sheet.y + L.kicker.y
  if L.next then L.next.y = L.sheet.y + L.next.y end
  L.close = { x = L.sheet.x + w - 8 - 34, y = L.sheet.y + 8, w = 34, h = 34 }
  L.text_w = text_w
  return L
end

-- While decorating, a notice from the room (no space, a refused save, still working) shows as the
-- error toast, as the tidy notice does in tidy mode; it goes when the room clears it, unless another
-- toast has taken its place since. `shown` is the notice last acted on. Returns "show", "hide" or nil.
function M.notice_step(shown, notice, toast_text)
  if notice == shown then return nil end
  if notice ~= nil and notice ~= "" then return "show" end
  if shown ~= nil and toast_text == shown then return "hide" end
  return nil
end

return M

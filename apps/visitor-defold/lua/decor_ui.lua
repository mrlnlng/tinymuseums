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

-- .room-actions (right 16 + 56 + 14, bottom 18, 56 tall) with the Decorate button, and the mailbox.
function M.idle(W, H, safe, enter_text_w)
  local L = {}
  local ew = enter_text_w + 40
  L.enter = { x = W - 86 - safe.right - ew, y = H - 18 - safe.bottom - 56 + (56 - 38) / 2, w = ew, h = 38 }
  local mb = { x = 12 + safe.left, y = 12 + safe.top, w = 62.67, h = 55 }
  L.mailbox = mb
  L.envelope = { x = mb.x + 13.33, y = mb.y + 9, w = 36, h = 28 }
  L.label_y = mb.y + 38 + 4.5 -- the label's middle
  L.badge = { x = mb.x + mb.w - 3 + 7 - 20, y = mb.y + 3 - 7, w = 20, h = 20 }
  return L
end

-- The drawer. o: caption_lines, done_text_w, notice_lines (0 for none), hint (bool), safe_bottom.
function M.drawer(W, H, o)
  local L = {}
  local pad, gap = 8, 5
  local head_h = 33 + 3 + o.caption_lines * M.LINE.caption + 3 + 8
  local notice_h = (o.notice_lines or 0) > 0 and (12 + o.notice_lines * M.LINE.notice) or 0
  local cards_h = 9 + (o.cards_h or 94.1) + 6
  local h = 3 + pad + head_h + gap + (notice_h > 0 and notice_h + gap or 0) + 30 + gap
    + (o.hint and 2 + M.LINE.hint + gap or 0) + cards_h + pad + (o.safe_bottom or 0)
  L.drawer = { x = 0, y = H - h, w = W, h = h }
  local x0, inner = pad, W - 2 * pad
  local y = L.drawer.y + 3 + pad
  L.head = { x = x0, y = y, w = inner, h = head_h }
  local done = { w = o.done_text_w + 32, h = 30.8 }
  done.x = x0 + inner - done.w
  done.y = y + (head_h - done.h) / 2
  L.done = done
  L.undo = { x = done.x - 6 - 34, y = y + (head_h - 34) / 2, w = 34, h = 34 }
  -- .decor-status: the dot, then (offline only) its words 5 px after it; the meter gives up the room.
  local status_w = o.status_text_w and o.status_text_w + 5 or 0
  L.dot = { x = L.undo.x - 6 - 8 - status_w, y = y + (head_h - 8) / 2, w = 8, h = 8 }
  if o.status_text_w then L.status = { x = L.dot.x + 8 + 5, y = L.dot.y + 4, w = o.status_text_w } end
  local meter_w = inner - (done.w + 6 + 34 + 6 + 8 + status_w) - 10
  L.meter_w = meter_w
  L.stars = { x = x0, y = y + (33 - 20) / 2, w = 95.6, h = 20 }
  L.meter_name = { x = x0 + 95.6 + 8, y = y, h = 33 }
  L.caption = { x = x0, y = y + 36, w = meter_w, h = o.caption_lines * M.LINE.caption }
  L.bar = { x = x0, y = y + head_h - 8, w = meter_w, h = 8 }
  y = y + head_h + gap
  if notice_h > 0 then
    L.notice = { x = x0, y = y, w = inner, h = notice_h }
    y = y + notice_h + gap
  end
  L.chips = { x = x0, y = y, w = inner, h = 30 }
  y = y + 30 + gap
  if o.hint then
    L.hint = { x = x0 + 6, y = y + 2, w = inner - 12, h = M.LINE.hint }
    y = y + 2 + M.LINE.hint + gap
  end
  L.cards = { x = x0, y = y, w = inner, h = cards_h }
  return L
end

-- One chip per label width; `extra` is the count or stamp bubble inside a chip (0 for none).
function M.chips(row, widths, extra)
  local out, x = {}, row.x
  for i, tw in ipairs(widths) do
    local w = tw + 24 + 4 + ((extra and extra[i] or 0) > 0 and extra[i] + 6 or 0)
    out[i] = { x = x, y = row.y, w = w, h = 30 }
    x = x + w + 6
  end
  return out, x - 6 - row.x
end

-- Cards in a row: the 80x94 card, its 56x48 picture and the name under it.
function M.card(row, i)
  local x = row.x + (i - 1) * 88
  local c = { x = x, y = row.y + 9, w = 80, h = 94.1 }
  c.art = { x = x + 12, y = c.y + 10, w = 56, h = 48 }
  c.name_y = c.y + 62 -- the top of the name
  return c
end

-- A card's height (.decor-card, flex column, gap 4): its art (a size plan sits 13 px in from top and
-- bottom), the name and the buy button when it has one. The row's cards all stretch to the tallest.
function M.card_height(name_lines, buy_h, size_art)
  return 10 + 48 + (size_art and 26 or 0) + 4 + name_lines * 12.075 + (buy_h and 4 + buy_h or 0) + 8
end

-- The cards' x in a row: group labels (17 wide, written upwards) and cards (80) with 8 px between.
function M.row(row_x, kinds)
  local out, x = {}, row_x
  for i, kind in ipairs(kinds) do
    out[i] = x
    x = x + (kind == "label" and 17 or 80) + 8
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
  local w = math.min(W - 32, 520)
  local inner_x = 2 + 18
  local L = { parts = {} }
  local y = 2 + 26
  L.kicker = { y = y, h = M.LINE.kicker }
  y = y + M.LINE.kicker + 4
  L.title = { y = y, h = o.title_lines * M.LINE.title }
  y = y + L.title.h + 14
  L.paragraphs = {}
  local last_margin = 0
  for i, lines in ipairs(o.paragraphs) do
    L.paragraphs[i] = { y = y, h = lines * M.LINE.body }
    y = y + lines * M.LINE.body + 13
    last_margin = 13
  end
  -- Margins collapse: the signature's 18 above replaces the paragraph's 13 below.
  y = y - last_margin + 18
  L.signature = { y = y, h = 24 }
  y = y + 24 + 18
  L.quest = { y = y, h = M.LINE.quest }
  y = y + M.LINE.quest
  if o.next then
    L.next = { y = y + 16, h = 34 }
    y = y + 16 + 34
  end
  local h = y + 20 + 2
  L.sheet = { x = (W - w) / 2, y = math.max(16, (H - h) / 2), w = w, h = h }
  local text_x, text_w = L.sheet.x + inner_x + 4, w - 2 * inner_x - 4
  for _, b in ipairs({ L.title, L.signature, L.quest }) do b.x, b.w = text_x, text_w; b.y = L.sheet.y + b.y end
  for _, b in ipairs(L.paragraphs) do b.x, b.w = text_x, text_w; b.y = L.sheet.y + b.y end
  L.kicker.x, L.kicker.w = L.sheet.x + inner_x, w - 2 * inner_x
  L.kicker.y = L.sheet.y + L.kicker.y
  if L.next then L.next.y = L.sheet.y + L.next.y end
  L.close = { x = L.sheet.x + w - 8 - 34, y = L.sheet.y + 8, w = 34, h = 34 }
  L.text_w = text_w
  return L
end

return M

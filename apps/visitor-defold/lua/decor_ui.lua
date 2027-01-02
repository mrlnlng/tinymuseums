-- The personal room's toasts, arrival and bounds, and the letter sheet, as the web lays them out
-- (styles/museum.css .decor-toast, .room-arrival, .letter-sheet), in CSS pixels with y down. Text widths
-- and line counts come from the caller, which measures them with the game's fonts. Held to the web's
-- measured boxes at 390x844 by test/decor_ui_test.lua. No Defold calls.
local M = {}

M.FONT = {
  toast = 13,
  kicker = 12, title = 24, body = 14.82, signature = 24, quest = 13, quest_label = 10, next = 13,
}
M.LINE = { body = 1.4 * 14.82, title = 25.2, kicker = 11, quest = 36 }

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
  if L then bottom = L.tab_line and L.tab_line.y or L.panel.y end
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

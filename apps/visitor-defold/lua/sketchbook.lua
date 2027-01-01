-- Layout of the mini-game cards (minigames/components/MinigameFrame.tsx, GameDesktop.tsx,
-- colorgame/components/ColorRecall.tsx, sketchguess/components/SketchGuess.tsx; styles/museum.css
-- .sketchbook-*, .gamedesktop-*, .colorrecall-*). CSS px, y down from the top. The card is a column
-- centred on the screen, so every box depends on the card's total height: each screen lists its rows
-- first, then places them. Text heights are CSS line boxes (Inspiratiq's normal line is 0.93 of its
-- size, Sniglet's 1.2, Beth Ellen's 2.23); wrapped text comes in as a line count, which the GUI measures.
-- Checked against the web's measured boxes at 390x844 (test/sketchbook_test.lua). No Defold calls.
local M = {}

local min, max = math.min, math.max

-- .button: 12 px padding round a 20.4 px Inspiratiq line. The web's buttons pulse (button-pulse), so
-- their measured boxes run up to 3% large; the cards around them give the true size.
M.BUTTON_H = 44.4
M.BUTTON_PITCH = 54.4 -- wrapped .sketchbook-actions rows, 10 px apart
M.TITLE_H = 67      -- .sketchbook-title, Beth Ellen 30 px

-- --screen-height (globals.css): the phone-shaped stage inside the window.
function M.screen_height(W, H)
  local sw = min(430, W - 24, (H - 24) * 9 / 16)
  return min(H - 24, sw * 16 / 9)
end

-- rows: { key, h, mt (extra margin above), w (centred at this width), x (left, from the column) }.
-- Returns the column's height; with y, also fills out[key] = rect.
local function column(rows, gap, x, w, y, out)
  local h = 0
  for i, r in ipairs(rows) do
    if i > 1 then h = h + gap end
    h = h + (r.mt or 0)
    if out then
      local rw = r.w or w
      out[r.key] = { x = x + (r.x or (w - rw) / 2), y = y + h, w = rw, h = r.h }
    end
    h = h + r.h
  end
  return h
end

-- The card: 10 px top border, 12 / 14 / 16 px padding, rows 10 px apart; then the header's parts.
local function card(W, H, maxw, header_h, rows)
  local w = min(W - 32, maxw)
  local inner = w - 28
  local all = { { key = "header", h = header_h } }
  for _, r in ipairs(rows) do all[#all + 1] = r end
  local h = 22 + column(all, 10, 0, inner) + 16
  local L = { card = { x = (W - w) / 2, y = (H - h) / 2, w = w, h = h } }
  L.content = { x = L.card.x + 14, y = L.card.y + 22, w = inner }
  column(all, 10, L.content.x, inner, L.content.y, L)
  local hd = L.header
  L.close = { x = hd.x + hd.w - 22, y = hd.y + (hd.h - 26) / 2, w = 22, h = 26 }
  return L
end

-- Buttons in a centred, wrapping row (.sketchbook-actions: 10 px apart). widths: each button's width.
local function actions(widths, avail)
  local lines, line, used = {}, {}, 0
  for i, bw in ipairs(widths) do
    if #line > 0 and used + 10 + bw > avail then lines[#lines + 1] = line; line, used = {}, 0 end
    used = used + (#line > 0 and 10 or 0) + bw
    line[#line + 1] = i
  end
  if #line > 0 then lines[#lines + 1] = line end
  return lines, (#lines > 0) and (M.BUTTON_H + (#lines - 1) * M.BUTTON_PITCH) or 0
end

local function place_actions(L, widths, x, avail, y)
  local lines = actions(widths, avail)
  L.buttons = {}
  for row, line in ipairs(lines) do
    local total = -10
    for _, i in ipairs(line) do total = total + widths[i] + 10 end
    local bx = x + (avail - total) / 2
    for _, i in ipairs(line) do
      L.buttons[i] = { x = bx, y = y + (row - 1) * M.BUTTON_PITCH, w = widths[i], h = M.BUTTON_H }
      bx = bx + widths[i] + 10
    end
  end
end

-- GameDesktop on a window too short for its apps one under another: two abreast, in a wider card.
local function desktop_cols(W, H) return H < 500 and W >= 600 and 2 or 1 end
local function desktop_w(W, H) return desktop_cols(W, H) == 2 and 702 or 360 end
-- The width an app's blurb wraps at; the web's column is 236 px.
function M.desktop_blurb_w(W, H)
  return desktop_cols(W, H) == 2 and (min(W - 32, desktop_w(W, H)) - 38) / 2 - 96 or 236
end

-- GameDesktop. blurb_lines: each app's blurb, in lines of 16.25 px. top10_w: the leaderboard button's width; without it
-- the web's hint line closes the card.
function M.desktop(W, H, blurb_lines, top10_w)
  local cols, rows = desktop_cols(W, H), {}
  for i, n in ipairs(blurb_lines) do
    local r = math.ceil(i / cols)
    rows[r] = rows[r] or { key = "row" .. r, h = 0 }
    -- 12 px padding and a 2 px border round the taller of the 56 px icon and the name over the blurb.
    rows[r].h = max(rows[r].h, max(56, 14 + 16.25 * n) + 28)
  end
  local grid = column(rows, 10, 0, 0)
  local L = card(W, H, desktop_w(W, H), 26, { { key = "greeting", h = 17 }, { key = "apps", h = grid },
    top10_w and { key = "top10", h = M.BUTTON_H, w = top10_w } or { key = "hint", h = 10 } })
  column(rows, 10, L.content.x, L.content.w, L.apps.y, L)
  local w = (L.content.w - (cols - 1) * 10) / cols
  L.apps_list = {}
  for i, n in ipairs(blurb_lines) do
    local row = L["row" .. math.ceil(i / cols)]
    local a = { x = row.x + (i - 1) % cols * (w + 10), y = row.y, w = w, h = row.h }
    local inner = a.h - 28
    -- The icon spans both grid rows; the rows share what the text leaves of its height equally.
    local spare = (inner - 14 - 16.25 * n) / 2
    L.apps_list[i] = {
      box = a,
      icon = { x = a.x + 14, y = a.y + 14 + (inner - 56) / 2, w = 56, h = 56 },
      name = { x = a.x + 82, y = a.y + 14 + spare / 2, w = a.w - 96, h = 14 },
      blurb = { x = a.x + 82, y = a.y + 14 + 14 + spare * 1.5, w = a.w - 96, h = 16.25 * n },
    }
  end
  L.title = { x = L.header.x, y = L.header.y + 6.5, w = L.header.w - 32, h = 13 }
  return L
end

-- The top 10s: a tab a game, its ten rows (five beside five on a short window) and a line under them.
-- tab_w: each tab's label width.
function M.board(W, H, tab_w)
  local short = H < 500
  local each, row_h = short and 5 or 10, 27
  local L = card(W, H, short and 600 or 380, 40, { { key = "tabs", h = 30 }, { key = "about", h = 16 },
    { key = "list", h = each * row_h }, { key = "note", h = 18 } })
  local gap, total = 4, 0
  for _, w in ipairs(tab_w) do total = total + w end
  local pad = (L.tabs.w - gap * (#tab_w - 1) - total) / #tab_w
  local x = L.tabs.x
  L.tabs_list = {}
  for i, w in ipairs(tab_w) do
    L.tabs_list[i] = { x = x, y = L.tabs.y, w = w + pad, h = 30 }
    x = x + w + pad + gap
  end
  local cw = short and (L.list.w - 16) / 2 or L.list.w
  L.rows_list = {}
  for i = 1, 10 do
    L.rows_list[i] = { x = L.list.x + (i > each and cw + 16 or 0), y = L.list.y + ((i - 1) % each) * row_h, w = cw, h = row_h - 2 }
  end
  L.title_text = { x = L.header.x, y = L.header.y, w = 200, h = 40 }
  return L
end

-- The small leaderboard pill left of a card's close button, in a header line `h` tall.
function M.top10_pill(L, w)
  return { x = L.close.x - 14 - w, y = L.header.y + (L.header.h - 26) / 2, w = w, h = 26 }
end

-- ColorRecall. phase: intro, show, mask, pick, over. t: { note_lines, streak_w (the pill's width),
-- buttons = { widths } }.
function M.color(W, H, phase, t)
  local SH = M.screen_height(W, H)
  local inner = min(W - 32, 380) - 28
  local rows, L
  if phase == "intro" then
    local intro = {
      { key = "logo", h = 72, w = 72 }, { key = "title", h = M.TITLE_H }, { key = "note", h = 15 * (t.note_lines or 2) },
      { key = "best", h = 12 }, { key = "start", h = M.BUTTON_H, w = t.buttons[1] },
    }
    rows = { { key = "summary", h = 18 + column(intro, 8, 0, inner - 16) + 12 } }
    L = card(W, H, 380, 40, rows)
    column(intro, 8, L.content.x + 8, inner - 16, L.summary.y + 18, L)
  elseif phase == "show" or phase == "mask" then
    local ph = max(180, min(320, 0.4 * SH))
    L = card(W, H, 380, 40, { { key = "stage", h = 6 + ph + 2 }, { key = "prompt", h = 18 } })
    L.panel = { x = L.stage.x, y = L.stage.y + 6, w = L.stage.w, h = ph }
  elseif phase == "pick" then
    local sw = (inner - 10) / 2
    local sh = max(74, sw / 1.35)
    L = card(W, H, 380, 40, { { key = "prompt", h = 14 }, { key = "grid", h = 2 * sh + 10 } })
    L.swatches = {}
    for i = 1, 4 do
      L.swatches[i] = { x = L.grid.x + ((i - 1) % 2) * (sw + 10), y = L.grid.y + math.floor((i - 1) / 2) * (sh + 10), w = sw, h = sh }
    end
  else -- over: a shrink-wrapped grid of 74 px tall swatches, centred
    local sw, sh = 74 * 1.35, 74
    local _, ah = actions(t.buttons, inner)
    local result = {
      { key = "grid", h = 2 * sh + 10, w = 2 * sw + 10 }, { key = "verdict", h = 12 }, { key = "title", h = M.TITLE_H },
      { key = "note", h = 15 }, { key = "actions", h = ah, mt = 12 },
    }
    L = card(W, H, 380, 40, { { key = "result", h = column(result, 10, 0, inner) } })
    column(result, 10, L.content.x, inner, L.result.y, L)
    L.swatches = {}
    for i = 1, 4 do
      L.swatches[i] = { x = L.grid.x + ((i - 1) % 2) * (sw + 10), y = L.grid.y + math.floor((i - 1) / 2) * (sh + 10), w = sw, h = sh }
    end
    place_actions(L, t.buttons, L.content.x, inner, L.actions.y)
  end
  L.title_text = { x = L.header.x, y = L.header.y, w = 200, h = 40 }
  if phase ~= "intro" then
    local sw = t.streak_w or 67
    L.streak = { x = L.close.x - 10 - sw, y = L.header.y + (40 - 17) / 2, w = sw, h = 17 }
  end
  return L
end

-- SketchGuess. phase: choosing, loading, guessing, answered, error, done. t: { note_lines, choice_lines
-- (four counts; none while loading), buttons = { widths } (done), next_w (answered), more_w, notes (done:
-- 1 or 2) }.
function M.sketch(W, H, phase, t)
  local SH = M.screen_height(W, H)
  local inner = min(W - 32, 380) - 28
  local L
  if phase == "choosing" then
    local s = {
      { key = "computer", h = 110.8, w = 112, mt = -4 }, { key = "title", h = M.TITLE_H, mt = 2 },
      { key = "modes", h = 29 }, { key = "note", h = 15 * (t.note_lines or 2) },
      { key = "levels", h = 3 * 44 + 2 * 8, mt = 8 }, { key = "surprise", h = 51.9, w = 196, mt = 4 },
    }
    L = card(W, H, 380, 26, { { key = "summary", h = 28 + column(s, 8, 0, inner - 16) + 12 } })
    column(s, 8, L.content.x + 8, inner - 16, L.summary.y + 28, L)
    L.modes_list, L.levels_list = {}, {}
    local mw = (L.modes.w - 6 - 8) / 3
    for i = 1, 3 do
      L.modes_list[i] = { x = L.modes.x + 3 + (i - 1) * (mw + 4), y = L.modes.y + 3, w = mw, h = 23 }
      L.levels_list[i] = { x = L.levels.x, y = L.levels.y + (i - 1) * 52, w = L.levels.w, h = 44 }
    end
    -- Dice and label centred together inside the 2 px border and 10 / 18 px padding, 10 px apart.
    local label = t.surprise_label_w or 84.2
    L.dice = { x = L.surprise.x + 12 + (164 - 44 - label) / 2, y = L.surprise.y + 8, w = 34, h = 35.9 }
    L.surprise_label = { x = L.dice.x + 44, y = L.surprise.y + 8, w = label, h = 35.9 }
  elseif phase == "done" then
    local n = t.notes or 1
    local _, ah = actions(t.buttons, inner - 16)
    local s = { { key = "title", h = M.TITLE_H } }
    for i = 1, n do s[#s + 1] = { key = "note" .. i, h = 20 } end
    s[#s + 1] = { key = "actions", h = ah, mt = 12 }
    L = card(W, H, 380, 26, { { key = "summary", h = 28 + column(s, 8, 0, inner - 16) + 12 } })
    column(s, 8, L.content.x + 8, inner - 16, L.summary.y + 28, L)
    place_actions(L, t.buttons, L.content.x + 8, inner - 16, L.actions.y)
  else
    local cl = t.choice_lines or {}
    local cw = (inner - 8) / 2
    local function ch(n) return n and max(44, 20 + 15.6 * n) or 0 end
    local r1, r2 = max(ch(cl[1]), ch(cl[2])), max(ch(cl[3]), ch(cl[4]))
    local rows = { { key = "page", h = 0.42 * SH }, { key = "prompt", h = 14 } }
    if phase == "guessing" then rows[#rows + 1] = { key = "reveal", h = 28, mt = -2 } end
    rows[#rows + 1] = { key = "choices", h = #cl > 0 and (r1 + 8 + r2) or 0 }
    if phase == "answered" then rows[#rows + 1] = { key = "next", h = M.BUTTON_H, w = t.next_w or 150 } end
    L = card(W, H, 380, 26, rows)
    L.canvas = { x = L.page.x + 8, y = L.page.y + 8, w = L.page.w - 16, h = L.page.h - 16 }
    L.choices_list = {}
    for i = 1, #cl do
      L.choices_list[i] = { x = L.choices.x + ((i - 1) % 2) * (cw + 8), y = L.choices.y + (i > 2 and r1 + 8 or 0), w = cw, h = i > 2 and r2 or r1 }
    end
    if L.reveal then
      local mw = t.more_w or 108.7
      L.more = { x = L.reveal.x + L.reveal.w - mw, y = L.reveal.y, w = mw, h = 28 }
      L.worth = { x = L.reveal.x, y = L.reveal.y + 6.5, w = 82, h = 15 }
    end
    L.streak = { x = L.page.x + L.page.w - 8, y = L.page.y + 8, h = 20 } -- right-aligned pill
  end
  -- The bunny peeks over the card's top-left corner (.bunny-artist: 70 px wide, 44 px up).
  L.bunny = { x = L.card.x + 4, y = L.card.y - 34, w = 70, h = 83.9 }
  L.round = { x = L.header.x + 66, y = L.header.y + 6.5, h = 13 }
  -- The nine header stars end where the round's flex space does, 10 px before the close button.
  L.stars = { x = L.close.x - 10 - 126, y = L.header.y + 5, w = 126, h = 16 }
  return L
end

return M

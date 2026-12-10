-- The web's card sheets (globals.css .bug-report*, .account-*): the account and bug-report cards laid out in
-- CSS px, and the text a field holds. Measured from the web's DOM at 390x844 (test/sheet_test.lua). No
-- Defold calls.
local M = {}

M.CARD = { top = 56, side = 16, max_w = 360, pad_top = 22, pad_x = 20, pad_bottom = 18, gap = 12, radius = 18 }
-- Heights in CSS px; note, error and email are their wrapped line count times their line height.
M.H = { title = 23.1, input = 44, textarea = 104, actions = 42, button = 42, switch = 20, walk = 60, purse = 20 }
M.LINE = { note = 16.875, error = 16.875, email = 18 }
M.FONT = { title = 22, note = 12.5, error = 12.5, email = 15, input = 16, button = 15, switch = 13, purse = 13 }
M.BUTTON_PAD, M.BUTTON_GAP, M.STACK_GAP = 22, 10, 8

local function height(item)
  if item.kind == "note" or item.kind == "error" or item.kind == "email" then
    return (item.lines or 1) * M.LINE[item.kind]
  elseif item.kind == "note_name" then
    return (item.lines or 1) * M.LINE.note
  elseif item.kind == "form" or item.kind == "stack" then
    local h, gap = 0, item.kind == "stack" and M.STACK_GAP or 0
    for i, child in ipairs(item.items) do
      if child.kind == "switch" then child.in_form = item.kind == "form" end
      h = h + height(child) + (i > 1 and gap or 0)
    end
    return h
  elseif item.kind == "switch" then
    -- form > .account-switch: margin 0 auto 4px.
    return M.H.switch + (item.in_form and 4 or 0)
  elseif item.kind == "walk" then
    -- .walk-alone: 60 px, margin 2px 0 6px.
    return M.H.walk + 8
  end
  return M.H[item.kind] or 0
end
M.height = height

-- Places each item (and each child of a form or stack) as { x, y, w, h } in CSS px, y down. Card children
-- are grid rows 12 px apart; a form's children touch (the web's <form> is a block); a stack (.account-actions)
-- is a grid 8 px apart. actions rows centre their buttons: item.widths are the labels' widths in px.
local function place(item, x, y, w)
  local h = height(item)
  item.box = { x = x, y = y, w = w, h = h }
  if item.kind == "form" or item.kind == "stack" then
    local cy, gap = y, item.kind == "stack" and M.STACK_GAP or 0
    for _, child in ipairs(item.items) do
      place(child, x, cy, w)
      cy = cy + height(child) + gap
    end
  elseif item.kind == "actions" then
    local total = 0
    for i, lw in ipairs(item.widths) do total = total + lw + 2 * M.BUTTON_PAD + (i > 1 and M.BUTTON_GAP or 0) end
    local bx = x + (w - total) / 2
    item.button_boxes = {}
    for i, lw in ipairs(item.widths) do
      local bw = lw + 2 * M.BUTTON_PAD
      item.button_boxes[i] = { x = bx, y = y, w = bw, h = M.H.button }
      bx = bx + bw + M.BUTTON_GAP
    end
  elseif item.kind == "switch" then
    local sw = (item.width or 0) + 16
    item.box = { x = x + (w - sw) / 2, y = y, w = sw, h = M.H.switch }
  end
  return h
end

-- items: the card's rows. Returns the card { x, y, w, h } and sets each item's box. On a short screen
-- (a sideways phone's 390/430 px height) the card is compact (top 8, 10 px padding, 6 px gaps) so a
-- sign-in card with its note and Walk alone row still ends above the bottom edge.
function M.layout(items, screen_w, safe_top, screen_h)
  local C = M.CARD
  local top, pad_top, pad_bottom, gap, pad_x = C.top, C.pad_top, C.pad_bottom, C.gap, C.pad_x
  if screen_h and screen_h < 520 then top, pad_top, pad_bottom, gap, pad_x = 8, 10, 10, 6, 16 end
  -- A sideways phone (390-430 CSS px tall) is the 520 rule's tightest case: the sign-in card's own
  -- content plus 10 px padding above and below exactly filled the height. Keep the card off both edges.
  if screen_h and screen_h < 440 then top, pad_top, pad_bottom, gap = 6, 6, 6, 5 end
  local w = math.min(screen_w - 2 * C.side, C.max_w)
  local x = (screen_w - w) / 2
  local y = top + (safe_top or 0)
  local cy = y + pad_top
  for i, item in ipairs(items) do
    cy = cy + place(item, x + pad_x, cy, w - 2 * pad_x) + (i < #items and gap or 0)
  end
  return { x = x, y = y, w = w, h = cy + pad_bottom - y }
end

-- A field's text, as UTF-8. max: characters (the web's maxLength counts UTF-16 units, the same for the
-- characters a phone keyboard types here).
local function chars(s)
  local n = 0
  for _ in s:gmatch("[^\128-\191][\128-\191]*") do n = n + 1 end
  return n
end
M.chars = chars

function M.type(text, typed, max)
  typed = typed:gsub("[%z\1-\31\127]", "")
  if max then
    local room = max - chars(text)
    if room <= 0 then return text end
    local taken, n = {}, 0
    for ch in typed:gmatch("[^\128-\191][\128-\191]*") do
      if n >= room then break end
      taken[#taken + 1] = ch; n = n + 1
    end
    typed = table.concat(taken)
  end
  return text .. typed
end

function M.backspace(text)
  return (text:gsub("[^\128-\191][\128-\191]*$", ""))
end

-- What a field draws: dots for a password, the placeholder while empty.
function M.shown(field)
  if field.text == "" then return field.placeholder or "", true end
  if field.secret then return ("\226\128\162"):rep(chars(field.text)), false end
  return field.text, false
end

-- Runs of text in different faces ({ text, font }), word-wrapped into w as the browser wraps a <p> with a
-- <strong> in it. width(font, text) measures. Returns lines of { w, segs = { { text, font, x } } }.
function M.wrap_runs(runs, w, width)
  local words = {}
  local space = ""
  for _, run in ipairs(runs) do
    -- A word keeps the spaces before it (a run's trailing space goes to the next run's first word).
    local text = space .. run.text
    for word in text:gmatch("%s*%S+") do words[#words + 1] = { text = word, font = run.font } end
    space = text:match("%s*$")
  end
  local lines, line = {}, nil
  for _, word in ipairs(words) do
    local text = line and word.text or word.text:gsub("^%s+", "")
    local ww = width(word.font, text)
    if line and #line.segs > 0 and line.w + ww > w and word.text:match("^%s") then
      text = word.text:gsub("^%s+", ""); ww = width(word.font, text); line = nil
    end
    if not line then line = { w = 0, segs = {} }; lines[#lines + 1] = line end
    local last = line.segs[#line.segs]
    if last and last.font == word.font then last.text = last.text .. text; line.w = last.x + width(word.font, last.text)
    else line.segs[#line.segs + 1] = { text = text, font = word.font, x = line.w }; line.w = line.w + ww end
  end
  return lines
end

function M.trim(s) return (s:gsub("^%s+", ""):gsub("%s+$", "")) end

-- The account redesign (docs/account-ui-redesign.md): a cream card centred in the phone, tablet or
-- computer, with the title and its round back/close buttons held still while a short screen's body
-- scrolls under them.
M.ACCOUNT = {
  side = 24, phone_w = 342, wide_w = 400, wide_at = 600, pad_x = 24, pad_bottom = 26,
  gap = 16, short_gap = 12, small_h = 560, bottom_reserve = 90, min_margin = 12,
  top_buttons = 64, top_peek = 44, top_plain = 30, button = 52, short_button = 46,
  -- A sideways phone's full-height sheet: the card runs from margin to margin, and while the tray
  -- keyboard is up it stops just above the tray. The gap is the A mock's tighter one, so the current
  -- type and the month/wheel sizes still reach the bottom (spare height then widens it again). 56 px
  -- is the peek cat's full height on that card (it sits over the card's blank crown, as in the mock).
  full_peek = 56, full_top = 56, full_gap = 10, full_pad_bottom = 18,
  typing_top = 6, typing_gap = 4, typing_top_buttons = 56, typing_top_plain = 14,
}

function M.account_width(screen_w)
  local A = M.ACCOUNT
  local w = screen_w >= A.wide_at and A.wide_w or A.phone_w
  return math.min(w, screen_w - 2 * A.side)
end

function M.account_inner(screen_w) return M.account_width(screen_w) - 2 * M.ACCOUNT.pad_x end

local function account_height(item, short)
  local A = M.ACCOUNT
  if item.kind == "stack" then
    local h, gap = 0, item.gap or 12
    for i, child in ipairs(item.items) do h = h + account_height(child, short) + (i > 1 and gap or 0) end
    return h
  elseif item.kind == "columns" then
    local h = 0
    for _, child in ipairs(item.items) do h = math.max(h, account_height(child, short)) end
    return h
  elseif item.kind == "button" or item.kind == "actions" then
    return short and A.short_button or A.button
  elseif item.kind == "divider" then return 2
  elseif item.kind == "check" then return 22
  elseif item.kind == "link" or item.kind == "linkrow" then return 22
  elseif item.kind == "email_pill" then return 40
  end
  return item.h or 0
end
M.account_height = account_height

local function place_account(item, x, y, w, short)
  local h = account_height(item, short)
  item.box = { x = x, y = y, w = w, h = h }
  if item.kind == "stack" then
    local cy, gap = y, item.gap or 12
    for _, child in ipairs(item.items) do
      place_account(child, x, cy, w, short)
      cy = cy + account_height(child, short) + gap
    end
  elseif item.kind == "columns" then
    local gap = item.gap or 10
    local room, cx = w - gap * (#item.items - 1), x
    for i, child in ipairs(item.items) do
      local cw = item.ratio and room * item.ratio[i] or room / #item.items
      place_account(child, cx, y, cw, short)
      cx = cx + cw + gap
    end
  elseif item.kind == "actions" then
    local gap = item.gap or 12
    local bw = (w - gap * (#item.buttons - 1)) / #item.buttons
    item.button_boxes = {}
    for i = 1, #item.buttons do
      item.button_boxes[i] = { x = x + (i - 1) * (bw + gap), y = y, w = bw, h = h }
    end
  end
  return h
end

-- items: the account card's blocks, top to bottom. opts.peek / opts.buttons read the card's top edge.
-- opts.full_height: a sideways phone's card runs the stage's full height (margin to margin), and
-- opts.typing (with opts.visible_bottom, the tray's top edge) stops it just above the tray keyboard.
-- Spare height becomes gap between the top-level blocks, never bigger type.
-- Returns the card and where its fixed header stops and its scrollable body begins.
function M.layout_account(items, screen_w, safe_top, screen_h, opts)
  opts = opts or {}
  local A = M.ACCOUNT
  local short = (screen_h or 0) < A.small_h
  local gap = short and A.short_gap or (opts.full_height and A.full_gap or A.gap)
  local pad_bottom = opts.full_height and A.full_pad_bottom or A.pad_bottom
  local w = M.account_width(screen_w)
  local x = (screen_w - w) / 2
  local pad_top = opts.buttons and A.top_buttons or opts.peek and A.top_peek or A.top_plain
  if short and not opts.buttons and not opts.peek then pad_top = 24 end
  if opts.full_height and (opts.buttons or opts.peek) and not opts.typing then pad_top = A.full_top end
  if opts.typing then
    -- The round back/close buttons stay at the top corners; the title starts just below them.
    pad_top = opts.buttons and A.typing_top_buttons or A.typing_top_plain
  end
  local content_h = 0
  for i, item in ipairs(items) do content_h = content_h + account_height(item, short) + (i > 1 and gap or 0) end
  local full_h = pad_top + content_h + pad_bottom
  local avail_h = short and ((screen_h or 0) - 2 * A.min_margin) or ((screen_h or 0) - A.bottom_reserve)
  local card_h, y
  if opts.full_height then
    local top = (safe_top or 0) + (opts.typing and A.typing_top or A.min_margin)
    local bottom = (screen_h or 0) - (opts.typing and A.typing_gap or A.min_margin)
    if opts.typing and opts.visible_bottom then bottom = math.min(bottom, opts.visible_bottom - A.typing_gap) end
    y, card_h = top, math.max(0, bottom - top)
  else
    card_h = math.min(full_h, avail_h)
    y = (safe_top or 0) + math.max(A.min_margin, (avail_h - card_h) / 2)
    -- A peek sits above the card: keep its ears on a short phone's screen.
    if opts.peek_h then y = math.max(y, (safe_top or 0) + opts.peek_h - 18 + 8) end
    y = math.min(y, (screen_h or 0) - card_h - A.min_margin)
  end
  -- Only a card with room to spare shares it out: content that is too tall keeps the old scroll.
  local extra = math.max(0, card_h - full_h)
  local add = #items > 1 and extra / (#items - 1) or 0
  local cy, body_top = y + pad_top, nil
  for i, item in ipairs(items) do
    place_account(item, x + A.pad_x, cy, w - 2 * A.pad_x, short)
    if not item.fixed and not body_top then body_top = cy end
    cy = cy + item.box.h + (i < #items and (gap + add) or 0)
  end
  body_top = body_top or (y + pad_top)
  local content_bottom = #items > 0 and cy or body_top
  local body_bottom = y + card_h - pad_bottom
  return { x = x, y = y, w = w, h = card_h, full_h = full_h, pad_top = pad_top, body_top = body_top,
    body_bottom = body_bottom, content_bottom = content_bottom,
    scroll_max = math.max(0, content_bottom - body_bottom) }
end

return M

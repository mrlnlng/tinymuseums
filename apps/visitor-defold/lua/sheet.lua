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

return M

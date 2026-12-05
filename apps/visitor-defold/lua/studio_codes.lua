-- QR codes for paintings (SA-08): the web /studio/paintings Codes card
-- (apps/web/src/features/studio/components/CodesSection.tsx), as a section of the game Studio.
--
-- Its own view, kept out of lua/studio.lua except for the dispatch: the Paintings nav entry opens
-- the "QR codes" tab below until SA-06's painting library lands in the game, when the same tab row
-- can carry a "Library" tab beside it. Pure Lua (no Defold calls, no HTTP) so test/studio_codes_test.lua
-- runs it under LuaJIT; main/studio/studio.gui_script sends the requests and lua/text_input.lua
-- supplies the placement field.
local M = {}

M.SECTION = "paintings"
M.TAB = "codes"

-- The tabs the Paintings screen shows: the library (SA-06) and this QR codes view. Both are plain
-- tab hits; the shell's `codes_tab` action opens the library for the first one.
M.TABS = {
  { id = "paintings", label = "Library" },
  { id = "codes", label = "QR codes" },
}

-- The placement field the game overlays on HTML5, in lua/text_input.lua's shape.
M.FIELDS = {
  { id = "placement", tag = "input", max = 80, placeholder = "café poster", label = "Where is this one going?" },
}

M.GROUP = "tm-studio-codes"

-- The web page's palette is passed in by lua/studio.lua; this copy is only for a caller that omits it.
M.C = {
  wall = { 1, 0.945, 0.824, 1 },
  card = { 1, 0.98, 0.941, 1 },
  border = { 0.925, 0.843, 0.698, 1 },
  ink = { 0.427, 0.251, 0.180, 1 },
  soft = { 0.604, 0.451, 0.380, 1 },
  script = { 0.761, 0.133, 0.322, 1 },
  pill = { 1, 0.937, 0.514, 1 },
  bad = { 0.753, 0.325, 0.227, 1 },
  warn = { 1, 0.851, 0.780, 1 },
  warn_ink = { 0.541, 0.227, 0.133, 1 },
  live_ink = { 0.184, 0.353, 0.239, 1 },
  white = { 1, 1, 1, 1 },
}

local function trim(s)
  return (tostring(s or ""):gsub("^%s+", ""):gsub("%s+$", ""))
end
M.trim = trim

local function text_op(ops, x, y, s, font, px, color, pivot)
  if s == nil or s == "" then return end
  ops[#ops + 1] = { k = "text", x = x, y = y, s = s, font = font, px = px, color = color, pivot = pivot or "nw" }
end

local function box_op(ops, r, color, radius, layer)
  ops[#ops + 1] = { k = "box", r = r, color = color, radius = radius or 0, layer = layer }
end

local function hit(hits, h) hits[#hits + 1] = h end

local function button_width(measure, label, h)
  return measure("ui", label, math.max(14, h * 0.36)) + h * 1.1
end

-- `kind`: primary (pink), normal (yellow), quiet (card), danger (warm red), dark. `enabled`
-- false keeps the hit but draws it faded, like the web's disabled button.
local function button(measure, ops, hits, x, y, w, h, label, kind, action, data, enabled, C)
  local bg, fg = C.pill, C.ink
  if kind == "primary" then bg, fg = C.script, C.white end
  if kind == "quiet" then bg, fg = C.card, C.ink end
  if kind == "danger" then bg, fg = C.warn, C.warn_ink end
  if kind == "dark" then bg, fg = C.ink, C.card end
  box_op(ops, { x = x, y = y, w = w, h = h }, { bg[1], bg[2], bg[3], enabled == false and 0.45 or 1 }, h / 2)
  text_op(ops, x + w / 2, y + h / 2 + 1, label, "ui", math.max(14, h * 0.36),
    { fg[1], fg[2], fg[3], enabled == false and 0.6 or 1 }, "c")
  hit(hits, { id = action, data = data, enabled = enabled ~= false, r = { x = x, y = y, w = w, h = h } })
end

-- The same word wrap lua/studio.lua uses: the wrapped lines and the width the longest needed.
function M.wrap(measure, font, text, px, maxw)
  local lines = {}
  for para in (tostring(text or "") .. "\n"):gmatch("(.-)\n") do
    if para == "" then
      lines[#lines + 1] = ""
    else
      local line = ""
      for word in para:gmatch("%S+") do
        local try = line == "" and word or (line .. " " .. word)
        if line ~= "" and measure(font, try, px) > maxw then
          lines[#lines + 1] = line
          line = word
        else
          line = try
        end
      end
      lines[#lines + 1] = line
    end
  end
  return lines
end

local function joined(lines) return table.concat(lines, "\n") end

local function line_count(lines) return math.max(1, #lines) end

-- The URL a row copies: the server sends it, but a row created in a test (or an older answer) may
-- only carry the token.
function M.link_for(state, code)
  if type(code.link) == "string" and code.link ~= "" then return code.link end
  return tostring(state.baseUrl or "") .. "/q/" .. tostring(code.token or "")
end

function M.new()
  return {
    codes = {},
    baseUrl = "",
    placement = "",
    tab = M.TAB,
    loading = false,
    loaded = false,
    busy = false,
    notice = nil,
    notice_bad = false,
    error = nil,
    copied = nil,
    pending = nil,
  }
end

-- The request a hit makes. Returns nil and a client-side message for an empty placement.
function M.request(state, h)
  if type(state) ~= "table" or type(h) ~= "table" then return nil end
  if h.id == "codes_create" then
    local placement = trim(state.placement)
    if placement == "" then return nil, "Give the code a place" end
    state.pending = placement
    return { kind = "create", method = "POST", path = "api/studio/codes", body = { placement = placement } }
  elseif h.id == "codes_revoke" then
    for _, code in ipairs(state.codes or {}) do
      if code.token == h.data then
        state.pending_token = h.data
        return { kind = "revoke", method = "DELETE", path = "api/studio/codes/" .. tostring(h.data), token = h.data }
      end
    end
  elseif h.id == "codes_copy" then
    for _, code in ipairs(state.codes or {}) do
      if code.token == h.data then
        return { kind = "copy", token = code.token, link = M.link_for(state, code) }
      end
    end
  elseif h.id == "codes_retry" or h.id == "codes_load" then
    return { kind = "load", method = "GET", path = "api/studio/codes" }
  end
  return nil
end

-- Apply one answer. `kind` is the request's kind. Load keeps any action notice; create/revoke
-- clear it with their own message, as the web's setMessage does.
function M.receive(state, kind, status, body)
  if type(state) ~= "table" then return end
  local error_text = type(body) == "table" and type(body.error) == "string" and body.error or nil

  if kind == "load" then
    state.loading = false
    if status == 200 and type(body) == "table" and type(body.codes) == "table" then
      state.codes = body.codes
      if type(body.baseUrl) == "string" then state.baseUrl = body.baseUrl end
      state.loaded = true
      state.error = nil
    elseif status == 401 then
      state.error = "Your Studio session has ended. Sign in again."
    elseif status == 403 then
      state.error = "This account can't use the Studio."
    else
      state.error = "Could not load your codes."
    end
  elseif kind == "create" then
    state.busy = false
    if status == 200 or status == 201 then
      state.notice, state.notice_bad = "Code ready — the link is below.", false
      state.placement = ""
    else
      state.notice, state.notice_bad = error_text or "That didn't work just now.", true
    end
  elseif kind == "revoke" then
    state.busy = false
    if status == 200 then
      local kept = {}
      for _, code in ipairs(state.codes or {}) do
        if code.token ~= state.pending_token then kept[#kept + 1] = code end
      end
      state.codes = kept
      state.notice, state.notice_bad = "Code removed.", false
    else
      state.notice, state.notice_bad = error_text or "That didn't work just now.", true
    end
  end
end

function M.copied(state, token, failed)
  if type(state) ~= "table" then return end
  if failed then
    state.notice, state.notice_bad = "This build can't copy the link. Select it in the table.", true
  else
    state.copied = token
    state.notice, state.notice_bad = "Link copied.", false
  end
end

-- The HTML5 clipboard, as lua/sketchguess.lua shares to it: the page writes the link and leaves
-- window.__tmStudioCopy for anyone watching. The table already holds the link if the browser
-- refuses (Clipboard API needs a user gesture and a secure context).
function M.copy_js(link)
  local quoted = ("%q"):format(tostring(link or "")):gsub("\\\n", "\\n")
  return ("window.__tmStudioCopy='';(async function(t){try{await navigator.clipboard.writeText(t);"
    .. "window.__tmStudioCopy='copied'}catch(e){window.__tmStudioCopy='failed'}})(%s)"):format(quoted)
end

local function card(ops, r, C)
  box_op(ops, { x = r.x - 2, y = r.y - 2, w = r.w + 4, h = r.h + 4 }, C.border, 26)
  box_op(ops, r, C.card, 24)
end

-- Lay out the Paintings screen's QR codes tab. `view` carries the shell's `codes` state (see
-- M.new). Returns { ops, hits, clip, content, fields } like lua/studio.lua's section layouts.
function M.layout(view, W, H, measure, clip, C)
  C = C or M.C
  local state = type(view) == "table" and type(view.codes) == "table" and view.codes or M.new()
  local ops, hits = {}, {}
  local wide = (W > 760 and H > 480)
  local x0 = wide and 280 or 16
  local content_w = wide and (W - x0 - 40) or (W - 32)
  local y = wide and 32 or (clip.y + 16)
  local heading_px = wide and 44 or 34

  box_op(ops, { x = clip.x, y = clip.y, w = clip.w, h = clip.h }, C.wall, 0, "root")

  text_op(ops, x0, y, "Paintings", "title", heading_px, C.script)
  y = y + heading_px * 1.95
  local sub = M.wrap(measure, "body", "Everything a visitor can read or click on a painting lives here.", 16, content_w)
  text_op(ops, x0, y, joined(sub), "body", 16, C.soft)
  y = y + line_count(sub) * 22 + 14

  -- The tab row. The QR codes tab is the one this view owns; SA-06's library sits beside it later.
  local tx = x0
  local tab_h = 44
  for _, tab in ipairs(M.TABS) do
    local tw = measure("ui", tab.label, 14) + 34
    local active = state.tab == tab.id or (state.tab == nil and tab.id == M.TAB)
    box_op(ops, { x = tx, y = y, w = tw, h = tab_h }, active and C.script or C.card, tab_h / 2)
    text_op(ops, tx + tw / 2, y + tab_h / 2 + 1, tab.label, "ui", 14, active and C.white or C.ink, "c")
    hit(hits, { id = "codes_tab", data = tab.id, enabled = true, r = { x = tx, y = y, w = tw, h = tab_h } })
    tx = tx + tw + 8
  end
  y = y + tab_h + 12

  -- The card's content is measured first so its background can be drawn underneath it.
  local padding = wide and 24 or 18
  local card_w = content_w
  local inner = card_w - padding * 2
  local lead = M.wrap(measure, "body",
    "Make a separate code for each place you put one — that is the only way to find out whether the café "
    .. "poster does better than the business card.", 14, inner)
  local lead_h = line_count(lead) * 19

  local notice = state.notice
  local notice_lines = notice and M.wrap(measure, "body", notice, 14, inner) or {}
  local notice_h = notice and (line_count(notice_lines) * 19 + 12) or 0

  local error_lines = state.error and M.wrap(measure, "body", state.error, 14, inner) or {}
  local error_h = state.error and (line_count(error_lines) * 19 + 10 + 44 + 12) or 0

  -- Form: label, input, button. On a phone the button takes its own row.
  local form_h
  local copy_w = button_width(measure, "Copy link", wide and 40 or 44)
  local remove_w = button_width(measure, "Remove", wide and 40 or 44)
  local actions_w = copy_w + remove_w + 8
  if wide then
    form_h = 22 + 44
  else
    form_h = 22 + 44 + 8 + 44
  end

  -- Table rows.
  local rows, table_h = {}, 0
  if state.error then
    table_h = 0
  elseif state.loading and not state.loaded then
    table_h = 38
  elseif #(state.codes or {}) == 0 then
    table_h = 34
  else
    local placement_w = wide and math.max(120, math.min(210, inner * 0.22)) or inner
    local scans_w = 52
    local link_w = wide and math.max(120, inner - placement_w - 16 - scans_w - 16 - actions_w) or inner
    for _, code in ipairs(state.codes) do
      local placement_lines = M.wrap(measure, "body", code.placement or "", wide and 15 or 16, placement_w)
      local link = M.link_for(state, code)
      local link_lines = M.wrap(measure, "body", link, wide and 13 or 12, link_w)
      local row_h
      if wide then
        row_h = math.max(54, math.max(#placement_lines, #link_lines) * 19 + 24)
      else
        row_h = 14 + #placement_lines * 21 + 4 + #link_lines * 17 + 4 + 16 + 8 + 40 + 14
      end
      rows[#rows + 1] = {
        code = code,
        placement = placement_lines,
        link = link_lines,
        link_text = link,
        h = row_h,
        placement_w = placement_w,
        link_w = link_w,
        scans_w = scans_w,
      }
      table_h = table_h + row_h
    end
    table_h = table_h + 30 -- header row
  end

  local card_h = padding + (wide and 56 or 50) + lead_h + 12 + notice_h + form_h + 18 + table_h + padding
  local r = { x = x0, y = y, w = card_w, h = card_h }
  card(ops, r, C)

  local cy = r.y + padding
  text_op(ops, r.x + padding, cy, "Codes", "title", wide and 30 or 26, C.script)
  cy = cy + (wide and 56 or 50)
  text_op(ops, r.x + padding, cy, joined(lead), "body", 14, C.soft)
  cy = cy + lead_h + 12

  if notice then
    text_op(ops, r.x + padding, cy, joined(notice_lines), "body", 14, state.notice_bad and C.bad or C.live_ink)
    cy = cy + notice_h
  end

  -- The placement field: lua/text_input.lua lays a real <input> over this box on HTML5.
  local fields = {}
  text_op(ops, r.x + padding, cy, "Where is this one going?", "ui", 14, C.ink)
  local field_box = { x = r.x + padding, y = cy + 22, w = inner, h = 44 }
  local create_w = button_width(measure, state.busy and "Making…" or "Make a code", 44)
  if wide then
    field_box.w = math.max(160, inner - create_w - 12)
  end
  box_op(ops, { x = field_box.x - 2, y = field_box.y - 2, w = field_box.w + 4, h = field_box.h + 4 }, C.border, 14)
  box_op(ops, field_box, C.white, 12)
  fields.placement = { x = field_box.x, y = field_box.y, w = field_box.w, h = field_box.h, px = 16 }
  if wide then
    button(measure, ops, hits, r.x + padding + field_box.w + 12, field_box.y, create_w, 44,
      state.busy and "Making…" or "Make a code", "primary", "codes_create", nil, not state.busy, C)
  else
    button(measure, ops, hits, r.x + padding, field_box.y + 52, inner, 44,
      state.busy and "Making…" or "Make a code", "primary", "codes_create", nil, not state.busy, C)
  end
  cy = cy + form_h + 18

  if state.error then
    text_op(ops, r.x + padding, cy, joined(error_lines), "body", 14, C.bad)
    cy = cy + line_count(error_lines) * 19 + 10
    button(measure, ops, hits, r.x + padding, cy, 150, 44, "Try again", "normal", "codes_retry", nil, true, C)
    cy = cy + 44 + 12
  elseif state.loading and not state.loaded then
    text_op(ops, r.x + padding, cy + 8, "Loading your codes…", "body", 14, C.soft)
    cy = cy + 38
  elseif #(state.codes or {}) == 0 then
    text_op(ops, r.x + padding, cy + 8, "No codes yet.", "body", 14, C.soft)
    cy = cy + 34
  else
    -- Table header. The phone rows are cards with their own labels.
    if wide then
      local first = rows[1]
      text_op(ops, r.x + padding, cy + 6, "Placement", "ui", 12, C.soft)
      text_op(ops, r.x + padding + first.placement_w + 16, cy + 6, "Link", "ui", 12, C.soft)
      text_op(ops, r.x + r.w - padding - actions_w - 12, cy + 6, "Scans", "ui", 12, C.soft, "ne")
      box_op(ops, { x = r.x + padding, y = cy + 26, w = inner, h = 1 }, C.border, 0)
    end
    cy = cy + 30

    for _, row in ipairs(rows) do
      local code = row.code
      if wide then
        local placement_y = cy + math.max(0, (row.h - #row.placement * 19) / 2)
        text_op(ops, r.x + padding, placement_y, joined(row.placement), "body", 15, C.ink)
        local link_y = cy + math.max(0, (row.h - #row.link * 19) / 2)
        text_op(ops, r.x + padding + row.placement_w + 16, link_y, joined(row.link), "body", 13, C.soft)
        text_op(ops, r.x + r.w - padding - actions_w - 12, cy + row.h / 2, tostring(code.scans or 0), "ui", 13, C.ink, "e")
        local by = cy + (row.h - 40) / 2
        button(measure, ops, hits, r.x + r.w - padding - actions_w, by, copy_w, 40,
          state.copied == code.token and "Copied" or "Copy link", "normal", "codes_copy", code.token, not state.busy, C)
        button(measure, ops, hits, r.x + r.w - padding - remove_w, by, remove_w, 40,
          "Remove", "danger", "codes_revoke", code.token, not state.busy, C)
        box_op(ops, { x = r.x + padding, y = cy + row.h - 1, w = inner, h = 1 }, C.border, 0)
      else
        local row_r = { x = r.x + padding, y = cy, w = inner, h = row.h }
        box_op(ops, row_r, C.white, 14)
        local ry = cy + 14
        text_op(ops, r.x + padding + 12, ry, joined(row.placement), "body", 16, C.ink)
        ry = ry + #row.placement * 21 + 4
        text_op(ops, r.x + padding + 12, ry, joined(row.link), "body", 12, C.script)
        ry = ry + #row.link * 17 + 4
        text_op(ops, r.x + padding + 12, ry, tostring(code.scans or 0) .. " scans", "ui", 12, C.soft)
        ry = ry + 16 + 8
        local bw = math.floor((inner - 12 - 12) / 2)
        button(measure, ops, hits, r.x + padding + 12, ry, bw, 40,
          state.copied == code.token and "Copied" or "Copy link", "normal", "codes_copy", code.token, not state.busy, C)
        button(measure, ops, hits, r.x + padding + 12 + bw + 12, ry, bw, 40,
          "Remove", "danger", "codes_revoke", code.token, not state.busy, C)
      end
      cy = cy + row.h + (wide and 0 or 10)
    end
  end

  return { ops = ops, hits = hits, clip = clip, content = r.y + r.h + 24, fields = fields, card = r }
end

return M

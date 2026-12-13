-- Bug-report moderation (SA-13; apps/web/src/app/studio/bugs/page.tsx), as a pure model: the open /
-- fixed tabs, each report's meta, message and context details, and the resolve/reopen action. No
-- Defold calls and no HTTP, so test/studio_bugs_test.lua runs it under plain LuaJIT.
-- main/studio/studio.gui_script owns the requests; lua/studio.lua dispatches this section's layout.
local M = {}

-- The web page's summary() order (in-app, viewport, dpr, touch, connection, offline), then the rest
-- of the typed context for the expanded details. Objects have no order in JSON, so this is the
-- presentation order, matching core's CONTEXT_KEYS.
local CONTEXT = {
  { "userAgent", "Browser" },
  { "inApp", "In-app browser" },
  { "viewport", "Viewport" },
  { "screen", "Screen" },
  { "dpr", "Pixel ratio" },
  { "touch", "Touch" },
  { "language", "Language" },
  { "connection", "Connection" },
  { "online", "Online" },
  { "referrer", "Referrer" },
  { "errors", "Errors" },
}
local KNOWN = {}
for _, row in ipairs(CONTEXT) do KNOWN[row[1]] = true end

local function str(value)
  if type(value) == "string" then return value end
  if value == nil then return nil end
  return tostring(value)
end

local ST -- the studio module, handed to layout() so this file never requires it back (no build cycle)
local function base() return ST end

function M.new()
  return {
    resolved = false,
    reports = {},
    open = 0,
    loading = false,
    error = nil,
    notice = nil,
    notice_bad = false,
    expanded = {},
    busy = nil,
  }
end

function M.list_path(resolved)
  return "api/studio/bugs" .. (resolved and "?resolved=true" or "")
end

function M.resolve_path(id)
  return "api/studio/bugs/" .. tostring(id or "") .. "/resolved"
end

-- What a tap means, independent of the transport: the GUI script hands it to act(). Keeping this
-- pure lets the test assert the tab and button actions without a net fake.
function M.action(h)
  if type(h) ~= "table" or h.enabled == false then return nil end
  if h.id == "bugs_tab" then return { kind = "load", resolved = h.data == "fixed" } end
  if h.id == "bugs_details" and type(h.data) == "string" then
    return { kind = "toggle", id = h.data }
  end
  if h.id == "bugs_resolve" and type(h.data) == "table" and type(h.data.id) == "string" then
    return { kind = "resolve", id = h.data.id, resolved = h.data.resolved == true }
  end
  if h.id == "bugs_retry" then return { kind = "retry" } end
  return nil
end

-- The web page's one-line summary: "Safari in-app browser · viewport 390x844 · 2x · touch · 4g".
function M.context_summary(context)
  if type(context) ~= "table" then return "" end
  local parts = {}
  local function add(s) if s and s ~= "" then parts[#parts + 1] = s end end
  local in_app = str(context.inApp)
  if in_app and in_app ~= "" then add(in_app .. " in-app browser") end
  local viewport = str(context.viewport)
  if viewport and viewport ~= "" then add("viewport " .. viewport) end
  if context.dpr ~= nil and context.dpr ~= "" then add(str(context.dpr) .. "x") end
  if context.touch == true then add("touch") end
  local connection = str(context.connection)
  if connection and connection ~= "" then add(connection) end
  if context.online == false then add("offline") end
  return table.concat(parts, " · ")
end

-- The expanded context, in CONTEXT order then any extra keys: label and one string (errors on their
-- own lines). Booleans read as yes/no; empty values are left out.
function M.context_lines(context)
  if type(context) ~= "table" then return {} end
  local lines = {}
  local function add(key, value)
    if value == nil or value == "" then return end
    local text
    if type(value) == "table" then
      local parts = {}
      for _, item in ipairs(value) do parts[#parts + 1] = tostring(item) end
      if #parts == 0 then return end
      text = table.concat(parts, "\n")
    elseif type(value) == "boolean" then
      text = value and "yes" or "no"
    else
      text = tostring(value)
    end
    lines[#lines + 1] = key .. ": " .. text
  end
  for _, row in ipairs(CONTEXT) do
    if context[row[1]] ~= nil then add(row[2], context[row[1]]) end
  end
  local extras = {}
  for key, value in pairs(context) do
    if not KNOWN[key] then extras[#extras + 1] = key end
  end
  table.sort(extras)
  for _, key in ipairs(extras) do add(key, context[key]) end
  return lines
end

-- The web's Intl dateStyle medium/timeStyle short, near enough for a card line. The source is the
-- API's ISO string; a value we cannot parse is shown as it came rather than dropped.
function M.date(iso)
  local text = str(iso) or ""
  local y, mo, d, h, mi = text:match("^(%d%d%d%d)-(%d%d)-(%d%d)T(%d%d):(%d%d)")
  if not y then return text end
  local t = os.time({
    year = tonumber(y), month = tonumber(mo), day = tonumber(d),
    hour = tonumber(h), min = tonumber(mi), sec = 0, isdst = false,
  })
  if not t then return text end
  return os.date("%b %d, %Y, %I:%M %p", t)
end

local function decode(raw)
  if type(raw) == "table" then return raw end
  if type(raw) ~= "string" or raw == "" then return nil end
  if type(json) == "table" and json.decode then
    local ok, value = pcall(json.decode, raw)
    return ok and value or nil
  end
  return nil
end

function M.error_text(status, body)
  local decoded = decode(body)
  if type(decoded) == "table" and type(decoded.error) == "string" and decoded.error ~= "" then
    return decoded.error
  end
  if status == 401 then return "Sign in to the Studio again." end
  if status == 403 then return "This account cannot use the Studio." end
  return "Could not reach the reports."
end

local function report(row)
  if type(row) ~= "table" or type(row.id) ~= "string" then return nil end
  return {
    id = row.id,
    page = type(row.page) == "string" and row.page ~= "" and row.page or "/",
    message = type(row.message) == "string" and row.message or "",
    contact = type(row.contact) == "string" and row.contact ~= "" and row.contact or nil,
    context = type(row.context) == "table" and row.context or {},
    createdAt = type(row.createdAt) == "string" and row.createdAt or nil,
    resolvedAt = type(row.resolvedAt) == "string" and row.resolvedAt or nil,
  }
end

-- A decoded `{ resolved, reports, open }` from GET /api/studio/bugs. Malformed rows are dropped;
-- an unexpected answer keeps the tab and shows a friendly error instead of an empty false list.
function M.received(state, status, body)
  state = state or M.new()
  state.loading = false
  if status ~= 200 then
    state.error = M.error_text(status, body)
    return state
  end
  local decoded = decode(body)
  if type(decoded) ~= "table" or type(decoded.reports) ~= "table" then
    state.error = "The reports came back in a shape we did not expect."
    return state
  end
  local reports = {}
  for _, row in ipairs(decoded.reports) do
    local clean = report(row)
    if clean then reports[#reports + 1] = clean end
  end
  state.reports = reports
  state.open = tonumber(decoded.open) or #reports
  state.resolved = decoded.resolved == true
  state.error = nil
  return state
end

-- GET the selected tab. `later` is the GUI's generation guard: later(host, fn) returns fn wrapped
-- so a room change drops the answer. A 401/403 leaves the section for the shell's own screens.
function M.load(host, resolved, later, decoder)
  if not host or not host.net then return end
  host.bugs = host.bugs or M.new()
  host.bugs.resolved = resolved == true
  host.bugs.reports = {}
  host.bugs.loading = true
  host.bugs.error = nil
  host.bugs.busy = nil
  host.dirty = true
  host.net:request({ path = M.list_path(host.bugs.resolved), keep = true, done = later(host, function(r)
    r = r or {}
    if r.status == 401 then
      host.view, host.overview, host.signin_reset = "signin", nil, true
    elseif r.status == 403 then
      host.view, host.overview = "forbidden", nil
    else
      host.bugs = M.received(host.bugs, r.status, (decoder or decode)(r.body))
    end
    host.dirty = true
  end) })
end

-- A tap inside the section: switch tabs, expand one report's details, resolve/reopen, or retry.
-- `act` returns true when the hit was ours, so the shell's own actions keep their fallthrough.
function M.act(host, h, later, decoder)
  local a = M.action(h)
  if not a then return false end
  host.bugs = host.bugs or M.new()
  if a.kind == "load" or a.kind == "retry" then
    local resolved = host.bugs.resolved
    if a.kind == "load" then resolved = a.resolved == true end
    M.load(host, resolved, later, decoder)
  elseif a.kind == "toggle" then
    host.bugs.expanded[a.id] = not host.bugs.expanded[a.id]
    host.dirty = true
  elseif a.kind == "resolve" then
    if host.bugs.busy then return true end
    host.bugs.busy, host.bugs.error, host.bugs.notice = a.id, nil, nil
    host.dirty = true
    local body = a.resolved and '{"resolved":true}' or '{"resolved":false}'
    host.net:request({ method = "POST", path = M.resolve_path(a.id), keep = true, body = body,
      done = later(host, function(r)
        r = r or {}
        host.bugs.busy = nil
        if r.status == 200 then
          host.bugs.notice = a.resolved and "Marked fixed" or "Reopened"
          host.bugs.notice_bad = false
          M.load(host, host.bugs.resolved, later, decoder)
        else
          host.bugs.error = M.error_text(r.status, r.body)
          host.dirty = true
        end
      end) })
  end
  return true
end

-- Test builds: a queued window.__tmStudio command can open the first report's context so a lab's
-- screenshot shows the details without guessing a button's canvas coordinates.
function M.command(host, cmd)
  if cmd ~= "bugs_details" or not host or not host.bugs then return false end
  local first = host.bugs.reports[1]
  if first then host.bugs.expanded[first.id] = true; host.dirty = true end
  return true
end

-- Painting helpers ---------------------------------------------------------------------------------

local function text_op(ops, x, y, s, font, px, color, pivot, layer)
  if s == nil or s == "" then return end
  ops[#ops + 1] = { k = "text", x = x, y = y, s = s, font = font, px = px,
    color = color, pivot = pivot or "nw", layer = layer or "scroll" }
end

local function box_op(ops, r, color, radius, layer)
  ops[#ops + 1] = { k = "box", r = r, color = color, radius = radius or 0, layer = layer or "scroll" }
end

local function hit(hits, h) hits[#hits + 1] = h end

local function text_width(measure, font, s, px) return measure(font, s or "", px) end

local function button(measure, ops, hits, x, y, w, h, label, kind, action, data, enabled)
  local S = base()
  local C = S.C
  local bg, fg = C.pill, C.ink
  if kind == "primary" then bg, fg = C.script, C.white end
  if kind == "dark" then bg, fg = C.hall_ink, C.hall_wall end
  local alpha = enabled == false and 0.45 or 1
  box_op(ops, { x = x, y = y, w = w, h = h }, { bg[1], bg[2], bg[3], alpha }, h / 2)
  text_op(ops, x + w / 2, y + h / 2 + 1, label, "ui", math.max(13, h * 0.36),
    { fg[1], fg[2], fg[3], enabled == false and 0.6 or 1 }, "c")
  hit(hits, { id = action, data = data, enabled = enabled ~= false, r = { x = x, y = y, w = w, h = h } })
end

local function button_width(measure, label, h)
  return text_width(measure, "ui", label, math.max(13, h * 0.36)) + h * 1.1
end

local function card(ops, r)
  local C = base().C
  box_op(ops, { x = r.x - 2, y = r.y - 2, w = r.w + 4, h = r.h + 4 }, C.border, 22)
  box_op(ops, r, C.card, 20)
end

local function lines_of(measure, font, text, px, width)
  return base().wrap(measure, font, text, px, width)
end

local function report_card(measure, ops, hits, x, y, w, report_, state)
  local S = base()
  local C = S.C
  local pad = 18
  local inner = w - pad * 2
  local expanded = state.expanded[report_.id] == true
  local busy = state.busy == report_.id

  local meta = report_.page
  local date = M.date(report_.createdAt)
  if date ~= "" then meta = meta .. "  ·  " .. date end
  if report_.contact then meta = meta .. "  ·  " .. report_.contact end
  local meta_lines = lines_of(measure, "body", meta, 13, inner)
  local message_lines = lines_of(measure, "body", report_.message, 15, inner)
  local summary = M.context_summary(report_.context)
  local summary_lines = summary ~= "" and lines_of(measure, "body", summary, 12.5, inner) or {}
  local detail_lines = {}
  if expanded then
    for _, line in ipairs(M.context_lines(report_.context)) do
      for _, wrapped in ipairs(lines_of(measure, "body", line, 12, inner - 24)) do
        detail_lines[#detail_lines + 1] = wrapped
      end
    end
    if #detail_lines == 0 then detail_lines[1] = "No extra details were sent." end
  end

  local h = pad + #meta_lines * 20 + 8 + #message_lines * 21
  if #summary_lines > 0 then h = h + 6 + #summary_lines * 17 end
  if expanded then h = h + 12 + 12 + #detail_lines * 16 + 12 end
  h = h + 14 + 40 + pad

  card(ops, { x = x, y = y, w = w, h = h })
  local ty = y + pad
  for _, line in ipairs(meta_lines) do
    text_op(ops, x + pad, ty, line, "body", 13, C.soft); ty = ty + 20
  end
  ty = ty + 8
  for _, line in ipairs(message_lines) do
    text_op(ops, x + pad, ty, line, "body", 15, C.ink); ty = ty + 21
  end
  if #summary_lines > 0 then
    ty = ty + 6
    for _, line in ipairs(summary_lines) do
      text_op(ops, x + pad, ty, line, "body", 12.5, C.soft); ty = ty + 17
    end
  end
  if expanded then
    ty = ty + 12
    local box_h = 12 + #detail_lines * 16 + 12
    box_op(ops, { x = x + pad, y = ty, w = inner, h = box_h }, { 0.985, 0.955, 0.9, 1 }, 10)
    local dy = ty + 10
    for _, line in ipairs(detail_lines) do
      text_op(ops, x + pad + 12, dy, line, "body", 12, C.ink); dy = dy + 16
    end
    ty = ty + box_h
  end

  local fy = y + h - pad - 40
  local details_label = expanded and "Hide details" or "Details"
  button(measure, ops, hits, x + pad, fy, button_width(measure, details_label, 36), 36,
    details_label, "quiet", "bugs_details", report_.id, true)
  local resolve_label = state.busy == report_.id and "Working…" or (state.resolved and "Reopen" or "Mark fixed")
  local rw = button_width(measure, resolve_label, 38)
  button(measure, ops, hits, x + w - pad - rw, fy, rw, 38, resolve_label, "quiet",
    "bugs_resolve", { id = report_.id, resolved = not state.resolved }, not busy)
  return h
end

local function tab(measure, ops, hits, x, y, label, active, data)
  local C = base().C
  local w = text_width(measure, "ui", label, 14) + 36
  box_op(ops, { x = x - 2, y = y - 2, w = w + 4, h = 48 }, C.border, 24)
  box_op(ops, { x = x, y = y, w = w, h = 44 }, active and C.hall_wall or C.card, 22)
  text_op(ops, x + w / 2, y + 22, label, "ui", 14, active and C.hall_ink or C.ink, "c")
  hit(hits, { id = "bugs_tab", data = data, r = { x = x, y = y, w = w, h = 44 } })
  return w
end

-- The section's whole content (the shell supplies the nav and the content clip).
function M.layout(view, W, H, measure, clip, studio)
  ST = studio
  local S = base()
  local C = S.C
  local state = type(view) == "table" and type(view.bugs) == "table" and view.bugs or M.new()
  local ops, hits = {}, {}
  box_op(ops, { x = clip.x, y = clip.y, w = clip.w, h = clip.h }, C.wall, 0, "root")

  local wide = (W > 760 and H > 480)
  local x0 = wide and 280 or 16
  local content_w = wide and (W - x0 - 40) or (W - 32)
  local y = wide and 32 or (clip.y + 16)
  local heading_px = wide and 44 or 34

  text_op(ops, x0, y, "Bug reports", "title", heading_px, C.script)
  y = y + heading_px * 1.8 + 4
  local lead = state.resolved and "Reports marked fixed, newest first."
    or "Problems visitors have reported, newest first."
  local lead_lines = lines_of(measure, "body", lead, 15, content_w)
  for _, line in ipairs(lead_lines) do
    text_op(ops, x0, y, line, "body", 15, C.soft); y = y + 21
  end
  y = y + 18

  local open_label = "Open" .. (tonumber(state.open) and tonumber(state.open) > 0 and (" " .. tostring(state.open)) or "")
  local tx = x0
  tx = tx + tab(measure, ops, hits, tx, y, open_label, not state.resolved, "open") + 8
  tx = tx + tab(measure, ops, hits, tx, y, "Fixed", state.resolved, "fixed") + 8
  local art_w = text_width(measure, "ui", "Reported art", 14) + 36
  box_op(ops, { x = tx - 2, y = y - 2, w = art_w + 4, h = 48 }, C.border, 24)
  box_op(ops, { x = tx, y = y, w = art_w, h = 44 }, C.card, 22)
  text_op(ops, tx + art_w / 2, y + 22, "Reported art", "ui", 14, C.ink, "c")
  hit(hits, { id = "artrep_open", r = { x = tx, y = y, w = art_w, h = 44 } })
  y = y + 58

  if state.error then
    for _, line in ipairs(lines_of(measure, "body", state.error, 14, content_w)) do
      text_op(ops, x0, y, line, "body", 14, C.bad); y = y + 20
    end
    y = y + 8
    local w = button_width(measure, "Try again", 38)
    button(measure, ops, hits, x0, y, w, 38, "Try again", "quiet", "bugs_retry", nil, true)
    y = y + 54
  elseif state.notice then
    text_op(ops, x0, y, state.notice, "body", 14, state.notice_bad and C.bad or C.live_ink)
    y = y + 26
  end

  local reports = state.reports or {}
  if state.loading and #reports == 0 then
    text_op(ops, x0, y, "Loading reports…", "body", 14, C.soft)
    y = y + 24
  elseif #reports == 0 then
    text_op(ops, x0, y, state.resolved and "Nothing marked fixed yet." or "No open reports.", "body", 14, C.soft)
    y = y + 24
  else
    for _, row in ipairs(reports) do
      y = y + report_card(measure, ops, hits, x0, y, content_w, row, state) + 14
    end
  end

  return { ops = ops, hits = hits, clip = clip, content = y + 8 }
end

return M

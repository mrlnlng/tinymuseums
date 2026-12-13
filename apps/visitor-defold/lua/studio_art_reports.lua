-- Reported paintings (T15): GET/POST /api/studio/art-reports. Pure model + layout like studio_bugs.lua, so
-- test/studio_art_reports_test.lua runs under LuaJIT. shortcut: text rows only, no thumbnails; add them
-- when the studio gets an image-node painter.
local M = {}

local ST
local function C() return ST.C end

function M.new() return { reports = {}, loading = false, error = nil, busy = nil } end

function M.action(h)
  if type(h) ~= "table" or h.enabled == false then return nil end
  if h.id == "artrep_toggle" and type(h.data) == "table" and type(h.data.id) == "string" then
    return { kind = "toggle", id = h.data.id, action = h.data.hidden and "restore" or "hide" }
  end
  if h.id == "artrep_retry" then return { kind = "retry" } end
  if h.id == "artrep_open" then return { kind = "open" } end
  if h.id == "artrep_back" then return { kind = "back" } end
  return nil
end

local function decode(raw)
  if type(raw) == "table" then return raw end
  if type(raw) ~= "string" or raw == "" or type(json) ~= "table" then return nil end
  local ok, value = pcall(json.decode, raw)
  return ok and value or nil
end

function M.error_text(status)
  if status == 401 then return "Sign in to the Studio again." end
  if status == 403 then return "This account cannot use the Studio." end
  return "Could not reach the reports."
end

function M.received(state, status, body)
  state = state or M.new()
  state.loading = false
  local data = status == 200 and decode(body) or nil
  if not (type(data) == "table" and type(data.reports) == "table") then
    state.error = M.error_text(status)
    return state
  end
  state.reports = {}
  for _, row in ipairs(data.reports) do
    if type(row) == "table" and type(row.id) == "string" then
      state.reports[#state.reports + 1] = {
        id = row.id,
        title = type(row.title) == "string" and row.title ~= "" and row.title or "Untitled",
        hidden = type(row.hiddenAt) == "string",
        count = tonumber(row.distinct) or 0,
        owner = row.ownerReported == true,
      }
    end
  end
  state.error = nil
  return state
end

function M.load(host, later, decoder)
  if not host or not host.net then return end
  host.artrep = host.artrep or M.new()
  host.artrep.loading, host.artrep.error, host.artrep.busy = true, nil, nil
  host.dirty = true
  host.net:request({ path = "api/studio/art-reports", keep = true, done = later(host, function(r)
    r = r or {}
    if r.status == 401 then host.view, host.overview, host.signin_reset = "signin", nil, true
    elseif r.status == 403 then host.view, host.overview = "forbidden", nil
    else host.artrep = M.received(host.artrep, r.status, r.body) end
    host.dirty = true
  end) })
end

function M.act(host, h, later, decoder)
  local a = M.action(h)
  if not a then return false end
  host.artrep = host.artrep or M.new()
  if a.kind == "open" then host.view = "artrep"; M.load(host, later, decoder)
  elseif a.kind == "back" then host.view = "bugs"; host.dirty = true
  elseif a.kind == "retry" then M.load(host, later, decoder)
  elseif not host.artrep.busy then
    host.artrep.busy, host.artrep.error = a.id, nil
    host.dirty = true
    host.net:request({ method = "POST", path = "api/studio/art-reports", keep = true,
      body = '{"id":"' .. a.id .. '","action":"' .. a.action .. '"}',
      done = later(host, function(r)
        host.artrep.busy = nil
        if r and r.status == 200 then M.load(host, later, decoder)
        else host.artrep.error = M.error_text(r and r.status); host.dirty = true end
      end) })
  end
  return true
end

local function text_op(ops, x, y, s, font, px, color, pivot)
  ops[#ops + 1] = { k = "text", x = x, y = y, s = s, font = font, px = px, color = color, pivot = pivot or "nw", layer = "scroll" }
end

local function box_op(ops, r, color, radius, layer)
  ops[#ops + 1] = { k = "box", r = r, color = color, radius = radius or 0, layer = layer or "scroll" }
end

function M.layout(view, W, H, measure, clip, studio)
  ST = studio
  local c = C()
  local state = type(view) == "table" and type(view.artrep) == "table" and view.artrep or M.new()
  local ops, hits = {}, {}
  box_op(ops, { x = clip.x, y = clip.y, w = clip.w, h = clip.h }, c.wall, 0, "root")
  local wide = (W > 760 and H > 480)
  local x0 = wide and 280 or 16
  local w = wide and (W - x0 - 40) or (W - 32)
  local y = wide and 32 or (clip.y + 16)
  local px = wide and 44 or 34
  text_op(ops, x0, y, "Reported paintings", "title", px, c.script)
  y = y + px * 1.8 + 4
  for _, line in ipairs(studio.wrap(measure, "body", "Three different people hide a painting until you look. Hide or restore it here.", 15, w)) do
    text_op(ops, x0, y, line, "body", 15, c.soft); y = y + 21
  end
  y = y + 4
  local bw0 = measure("ui", "Bug reports", 14) + 40
  box_op(ops, { x = x0, y = y, w = bw0, h = 38 }, c.pill, 19)
  text_op(ops, x0 + bw0 / 2, y + 20, "Bug reports", "ui", 14, c.ink, "c")
  hits[#hits + 1] = { id = "artrep_back", r = { x = x0, y = y, w = bw0, h = 38 } }
  y = y + 52
  if state.error then
    text_op(ops, x0, y, state.error, "body", 14, c.bad); y = y + 28
    local bw = measure("ui", "Try again", 14) + 40
    box_op(ops, { x = x0, y = y, w = bw, h = 38 }, c.pill, 19)
    text_op(ops, x0 + bw / 2, y + 20, "Try again", "ui", 14, c.ink, "c")
    hits[#hits + 1] = { id = "artrep_retry", r = { x = x0, y = y, w = bw, h = 38 } }
    y = y + 54
  elseif state.loading and #state.reports == 0 then
    text_op(ops, x0, y, "Loading…", "body", 14, c.soft); y = y + 24
  elseif #state.reports == 0 then
    text_op(ops, x0, y, "No reported paintings.", "body", 14, c.soft); y = y + 24
  end
  for _, p in ipairs(state.reports) do
    local h = 78
    box_op(ops, { x = x0 - 2, y = y - 2, w = w + 4, h = h + 4 }, c.border, 22)
    box_op(ops, { x = x0, y = y, w = w, h = h }, c.card, 20)
    local label = p.hidden and "Hidden" or "Showing"
    local bw = measure("ui", label == "Hidden" and "Restore" or "Hide", 14) + 40
    text_op(ops, x0 + 16, y + 14, p.title, "body", 16, c.ink)
    local meta = p.count .. (p.count == 1 and " report" or " reports") .. "  ·  " .. label .. (p.owner and "  ·  you reported it" or "")
    text_op(ops, x0 + 16, y + 42, meta, "body", 13, c.soft)
    local busy = state.busy == p.id
    local bx, by = x0 + w - bw - 14, y + (h - 38) / 2
    box_op(ops, { x = bx, y = by, w = bw, h = 38 }, busy and { c.pill[1], c.pill[2], c.pill[3], 0.45 } or c.pill, 19)
    text_op(ops, bx + bw / 2, by + 20, busy and "Working…" or (p.hidden and "Restore" or "Hide"), "ui", 14, c.ink, "c")
    hits[#hits + 1] = { id = "artrep_toggle", data = { id = p.id, hidden = p.hidden }, enabled = not busy, r = { x = bx, y = by, w = bw, h = 38 } }
    y = y + h + 14
  end
  return { ops = ops, hits = hits, clip = clip, content = y + 8 }
end

return M

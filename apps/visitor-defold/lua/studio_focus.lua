-- The game Studio's keyboard path (SA-16): the Tab order of every control a Studio screen draws, in the
-- web page's document order (the sidebar or phone tabs first, then the section's own controls, each page
-- text field just before the button that submits it), the boxes lua/cursor.lua focuses and rings, the
-- scroll that brings a focused control into view, and what Escape closes. Pure; test/studio_focus_test.lua
-- and every section's own test check the order is stable and reaches every control.
local Codes = require "lua.studio_codes"
local Upload = require "lua.studio_upload"
local Doors = require "lua.studio_doors"

local M = {}

M.OWNER = "studio"
M.RING = { width = 3, offset = 2, color = "c22252" }

M.SIGNIN_FIELDS = {
  { id = "email", tag = "input", max = 320, placeholder = "Email", label = "Email", autocomplete = "email" },
  { id = "password", tag = "input", max = 128, placeholder = "Password", label = "Password", password = true, autocomplete = "current-password" },
}
M.PAINTING_FIELDS = {
  { id = "title", tag = "input", max = 120, placeholder = "Title", label = "Title" },
  { id = "description", tag = "textarea", max = 4000, placeholder = "The story behind it, in your words. Shown on the plaque.", label = "Description" },
  { id = "shopUrl", tag = "input", max = 2048, placeholder = "https://…", label = "Buy a print" },
  { id = "wallpaperUrl", tag = "input", max = 2048, placeholder = "https://…", label = "Wallpaper download" },
}

-- Each view's page fields: their group (the element id is group .. "-" .. field id), their specs, and the
-- control each one sits before in the document.
M.FIELD_GROUPS = {
  signin = { group = "tm-studio", fields = M.SIGNIN_FIELDS, before = { email = "signin_submit", password = "signin_submit" } },
  paintings = { group = "tm-studio-paintings", fields = M.PAINTING_FIELDS,
    before = { title = "save", description = "save", shopUrl = "save", wallpaperUrl = "save" } },
  codes = { group = Codes.GROUP, fields = Codes.FIELDS, before = { placement = "codes_create" } },
  upload = { group = Upload.GROUP, fields = Upload.FIELDS,
    before = { title = "upload_start", description = "upload_start", shopUrl = "upload_start", wallpaperUrl = "upload_start" } },
  doors = { group = Doors.GROUP, fields = Doors.FIELDS, before = { label = "door_style", lines = "door_under" } },
}

-- Hits that are not controls on the web: the Hang board's bare drop slot, and the drop card's error
-- press, which repeats the file picker that covers the same card.
local NOT_CONTROLS = { hang_noop = true, upload_retry = true }

function M.focusable(h)
  return type(h) == "table" and type(h.id) == "string" and h.enabled ~= false and not NOT_CONTROLS[h.id] and type(h.r) == "table"
end

-- A stable id for a hit: its action and data (a table's keys sorted).
function M.key(h)
  local d = h.data
  if type(d) == "table" then
    local ks, parts = {}, {}
    for k in pairs(d) do ks[#ks + 1] = tostring(k) end
    table.sort(ks)
    for _, k in ipairs(ks) do parts[#parts + 1] = k .. "=" .. tostring(d[k]) end
    d = table.concat(parts, ",")
  end
  return h.id .. (d ~= nil and (":" .. tostring(d)) or "")
end

-- The view's page fields that the layout drew, in reading order.
local function fields_of(L, view)
  local spec = M.FIELD_GROUPS[view]
  local boxes = L.content and L.content.fields
  if not spec or type(boxes) ~= "table" then return {} end
  local out = {}
  for _, fd in ipairs(spec.fields) do
    local b = boxes[fd.id]
    if b then
      out[#out + 1] = { id = "field:" .. fd.id, field = fd.id, label = fd.label, dom = spec.group .. "-" .. fd.id,
        before = spec.before[fd.id], region = "content", r = { x = b.x, y = b.y, w = b.w, h = b.h } }
    end
  end
  table.sort(out, function(a, b) if a.r.y ~= b.r.y then return a.r.y < b.r.y end return a.r.x < b.r.x end)
  return out
end

-- The whole Tab order: { id, region = "nav" | "nav_scroll" | "content", r, hit | field + dom }.
function M.order(L, view)
  local out, seen = {}, {}
  if type(L) ~= "table" then return out end
  local function add(e)
    local n = (seen[e.id] or 0) + 1
    seen[e.id] = n
    if n > 1 then e.id = e.id .. "#" .. n end
    out[#out + 1] = e
  end
  for _, h in ipairs(L.nav and L.nav.hits or {}) do
    if M.focusable(h) then add({ id = M.key(h), hit = h, region = h.scroll == "nav" and "nav_scroll" or "nav", r = h.r }) end
  end
  local fields = fields_of(L, view)
  local placed = {}
  for _, h in ipairs(L.content and L.content.hits or {}) do
    for i, f in ipairs(fields) do
      if not placed[i] and f.before == h.id then placed[i] = true; add(f) end
    end
    if M.focusable(h) then add({ id = M.key(h), hit = h, region = "content", r = h.r }) end
  end
  for i, f in ipairs(fields) do if not placed[i] then add(f) end end
  return out
end

-- The stops for Cursor.stops: CSS px on the page, scrolled as drawn.
function M.stops(order, scroll, nav_scroll)
  local list = {}
  for _, e in ipairs(order) do
    local x, y = e.r.x, e.r.y
    if e.region == "content" then y = y - (scroll or 0) end
    if e.region == "nav_scroll" then x = x - (nav_scroll or 0) end
    list[#list + 1] = { id = e.id, kind = e.field and "field" or "button", x = x, y = y, w = e.r.w, h = e.r.h, ring = M.RING, dom = e.dom }
  end
  return list
end

-- The outline around a stop (CSS px), as lua/cursor.lua's ring() draws it: a focused page field has
-- outline:none, so the Studio rings it the same way.
function M.ring(stop)
  if not stop then return nil end
  local w, o = M.RING.width, M.RING.offset
  return { x = stop.x - o - w, y = stop.y - o - w, w = stop.w + 2 * (o + w), h = stop.h + 2 * (o + w), width = w, color = M.RING.color }
end

function M.find(order, id)
  for i, e in ipairs(order) do if e.id == id or (e.dom and e.dom == id) then return e, i end end
  return nil
end

-- The entry Tab (or Shift+Tab) reaches from `id`; nil past either end (the focus leaves the page).
function M.next(order, id, back)
  local _, i = M.find(order, id)
  if not i then return nil end
  return order[back and i - 1 or i + 1]
end

-- The content scroll and nav scroll that show the entry inside its clip, with a small margin.
function M.reveal(L, e, scroll, nav_scroll)
  scroll, nav_scroll = scroll or 0, nav_scroll or 0
  if not e or not L then return scroll, nav_scroll end
  local pad = 12
  if e.region == "content" and L.content and L.content.clip then
    local c = L.content.clip
    local top = e.r.y - scroll
    if top < c.y + pad then scroll = e.r.y - c.y - pad
    elseif top + e.r.h > c.y + c.h - pad then scroll = e.r.y + e.r.h - (c.y + c.h) + pad end
    scroll = math.max(0, scroll)
  elseif e.region == "nav_scroll" and L.nav and L.nav.clip then
    local c = L.nav.clip
    local left = e.r.x - nav_scroll
    if left < c.x + pad then nav_scroll = e.r.x - c.x - pad
    elseif left + e.r.w > c.x + c.w - pad then nav_scroll = e.r.x + e.r.w - (c.x + c.w) + pad end
    nav_scroll = math.max(0, nav_scroll)
  end
  return scroll, nav_scroll
end

-- What Escape closes: an open confirmation first (the painting delete, the door's two-tap remove), then
-- the Studio itself, as the web's Back leaves the page.
function M.escape(state)
  if type(state) ~= "table" then return "close" end
  if state.confirm_delete then return "delete_cancel" end
  if state.view == "doors" and type(state.doors) == "table" and state.doors.removing then return "door_unarm" end
  return "close"
end

-- Problems with a layout's order (empty when it is good): every control and page field is reachable
-- exactly once, ids are unique, nav comes first, each field sits right before its control's first
-- appearance, every field has a label, and the order is the same when computed again.
function M.audit(L, view)
  local problems = {}
  local order = M.order(L, view)
  local ids, count = {}, 0
  for _, e in ipairs(order) do
    if ids[e.id] then problems[#problems + 1] = "duplicate " .. e.id end
    ids[e.id] = true
  end
  for _, h in ipairs(L.nav.hits or {}) do if M.focusable(h) then count = count + 1 end end
  for _, h in ipairs(L.content.hits or {}) do if M.focusable(h) then count = count + 1 end end
  for fid in pairs(L.content.fields or {}) do
    local spec = M.FIELD_GROUPS[view]
    local known = false
    for _, fd in ipairs(spec and spec.fields or {}) do
      if fd.id == fid then
        known = true
        if type(fd.label) ~= "string" or fd.label == "" then problems[#problems + 1] = "unlabelled field " .. fid end
      end
    end
    if not known then problems[#problems + 1] = "field without a group " .. fid end
    if known then count = count + 1 end
    if known and not ids["field:" .. fid] then problems[#problems + 1] = "unreachable field " .. fid end
  end
  if #order ~= count then problems[#problems + 1] = ("order has %d stops for %d controls"):format(#order, count) end
  local in_content = false
  for i, e in ipairs(order) do
    if e.region == "content" then in_content = true
    elseif in_content then problems[#problems + 1] = "nav after content " .. e.id end
    if e.field and e.before then
      local nxt = order[i + 1]
      local anchor = false
      for _, h in ipairs(L.content.hits or {}) do if h.id == e.before and M.focusable(h) then anchor = true end end
      if anchor and nxt and not nxt.field and nxt.hit and nxt.hit.id ~= e.before then
        problems[#problems + 1] = "field " .. e.field .. " not before " .. e.before
      end
    end
  end
  local again = M.order(L, view)
  for i, e in ipairs(order) do
    if not again[i] or again[i].id ~= e.id then problems[#problems + 1] = "unstable at " .. i; break end
  end
  return problems
end

return M

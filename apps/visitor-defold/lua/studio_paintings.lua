-- The painting library and editor (apps/web/src/app/studio/paintings/page.tsx,
-- PaintingEditor.tsx, PlacePicker.tsx) as a pure layout: no Defold calls and no HTTP, so
-- test/studio_paintings_test.lua runs it under LuaJIT. main/studio/studio.gui_script paints the
-- ops with main/pond/ops.lua and routes the Studio's painting endpoints.
--
-- Upload (SA-07) and QR codes (SA-08) are not built here. The upload row and the QR tab are
-- deliberate "coming soon" slots.
local M = {}

local function hex(s)
  return { tonumber(s:sub(1, 2), 16) / 255, tonumber(s:sub(3, 4), 16) / 255, tonumber(s:sub(5, 6), 16) / 255, 1 }
end

M.C = {
  wall = hex("fff1d2"),
  card = hex("fffaf0"),
  border = hex("ecd7b2"),
  ink = hex("6d402e"),
  soft = hex("9a7361"),
  script = hex("c22252"),
  pill = hex("ffef83"),
  pill_edge = hex("d8a41c"),
  bad = hex("c0533a"),
  danger = hex("a83a2a"),
  warn = hex("ffd9c7"),
  warn_ink = hex("8a3a22"),
  live = hex("d4ead9"),
  live_ink = hex("2f5a3d"),
  white = hex("ffffff"),
  thumb = hex("f3ddba"),
  gold = hex("d9b36c"),
  mat = hex("f6e8cc"),
}

M.UPLOAD_SOON = "Upload a new painting is coming soon in the game Studio."
M.QR_SOON = "QR codes are coming soon in the game Studio."
M.SAVE_OK = "Saved."
M.DELETE_OK = "Painting deleted."

function M.is_link(value)
  return type(value) == "string" and value:match("^https?://%S+%.%S+") ~= nil
end

function M.trim(value)
  return (tostring(value or ""):gsub("^%s+", ""):gsub("%s+$", ""))
end

-- The four readiness checks under the plaque, exactly as PaintingEditor.tsx words them.
function M.checks(painting, form)
  form = form or {}
  local status = type(painting) == "table" and painting.status or nil
  local image_ok = status == "ready"
  local image_label = status == "ready" and "Image is ready"
    or status == "failed" and "Image was rejected"
    or "Image is still being made"
  return {
    { ok = image_ok, label = image_label },
    { ok = M.trim(form.title) ~= "", label = "Has a title" },
    { ok = #M.trim(form.description) >= 20, label = "Description is at least 20 characters" },
    { ok = M.is_link(form.shopUrl), label = "Has a shop link" },
  }
end

function M.form_from(painting)
  local p = type(painting) == "table" and painting or {}
  return {
    title = tostring(p.title or ""),
    description = tostring(p.description or ""),
    shopUrl = tostring(p.shopUrl or ""),
    wallpaperUrl = tostring(p.wallpaperUrl or ""),
  }
end

-- Put the saved form back onto a painting and re-derive the list tag without another read.
function M.apply_form(painting, form)
  local p = painting or {}
  p.title = tostring(form.title or "")
  p.description = tostring(form.description or "")
  p.shopUrl = M.trim(form.shopUrl) ~= "" and M.trim(form.shopUrl) or nil
  p.wallpaperUrl = M.trim(form.wallpaperUrl) ~= "" and M.trim(form.wallpaperUrl) or nil
  if p.status == "failed" then
    p.tag, p.tagKind = "rejected", "warn"
  elseif p.status ~= "ready" then
    p.tag, p.tagKind = "processing", "new"
  elseif not p.shopUrl then
    p.tag, p.tagKind = "no shop link", "warn"
  elseif type(p.hungAt) == "string" and p.hungAt ~= "" then
    p.tag = (p.hungAt:gsub("^The ", ""):match("^(.-) ·") or p.hungAt)
    p.tagKind = "live"
  else
    p.tag, p.tagKind = "storage", "warn"
  end
  return p
end

function M.counts(paintings)
  local counts = { total = 0, ready = 0, storage = 0 }
  for _, p in ipairs(type(paintings) == "table" and paintings or {}) do
    counts.total = counts.total + 1
    if p.status == "ready" then
      counts.ready = counts.ready + 1
      if p.hungAt == nil then counts.storage = counts.storage + 1 end
    end
  end
  return counts
end

function M.placement_text(detail)
  if type(detail) ~= "table" or type(detail.placement) ~= "table" then return "Not hanging anywhere yet." end
  local where = detail.placement.where
  if type(where) == "string" and where ~= "" then return where .. "." end
  return "Not hanging anywhere yet."
end

function M.option_count(detail)
  local options = type(detail) == "table" and type(detail.placement) == "table" and detail.placement.options or {}
  return type(options) == "table" and #options or 0
end

function M.remove_painting(paintings, id)
  local out = {}
  for _, p in ipairs(type(paintings) == "table" and paintings or {}) do
    if p.id ~= id then out[#out + 1] = p end
  end
  return out
end

function M.replace_painting(paintings, painting)
  local out = {}
  for _, p in ipairs(type(paintings) == "table" and paintings or {}) do
    out[#out + 1] = (p.id == painting.id) and painting or p
  end
  return out
end

function M.next_selection(paintings, removed)
  for _, p in ipairs(type(paintings) == "table" and paintings or {}) do
    if p.id ~= removed then return p.id end
  end
  return nil
end

-- Drawing helpers -----------------------------------------------------------------------------------

local function text_op(ops, x, y, s, font, px, color, pivot)
  if s == nil or s == "" then return end
  ops[#ops + 1] = { k = "text", x = x, y = y, s = s, font = font, px = px, color = color or M.C.ink, pivot = pivot or "nw" }
end

local function box_op(ops, r, color, radius, layer)
  ops[#ops + 1] = { k = "box", r = r, color = color, radius = radius or 0, layer = layer }
end

local function text_width(measure, font, s, px)
  return measure(font, s or "", px)
end

local function wrap(measure, font, text, px, maxw)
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

local function wrapped(measure, font, text, px, maxw)
  return table.concat(wrap(measure, font, text, px, maxw), "\n")
end

local function fit(measure, font, s, px, w)
  s = tostring(s or "")
  if text_width(measure, font, s, px) <= w then return s end
  local cut = s
  while #cut > 0 and text_width(measure, font, cut .. "...", px) > w do cut = cut:sub(1, -2) end
  return cut .. "..."
end

local function prepend_card(ops, at, r, layer)
  table.insert(ops, at, { k = "box", r = r, color = M.C.card, radius = 22, layer = layer })
  table.insert(ops, at, { k = "box", r = { x = r.x - 2, y = r.y - 2, w = r.w + 4, h = r.h + 4 }, color = M.C.border, radius = 24, layer = layer })
end

local function tag(measure, ops, hits, x, y, label, fg, bg, action, layer)
  local w = math.max(44, text_width(measure, "ui", label, 12) + 20)
  box_op(ops, { x = x, y = y, w = w, h = 20 }, bg, 10, layer)
  text_op(ops, x + w / 2, y + 10, label, "ui", 12, fg, "c")
  if action then
    hits[#hits + 1] = { id = action, r = { x = x, y = y, w = w, h = 20 }, layer = layer }
  end
  return w
end

local function button(measure, ops, hits, x, y, w, h, label, kind, action, enabled, layer)
  local bg, fg = M.C.pill, M.C.ink
  if kind == "primary" then bg, fg = M.C.script, M.C.white end
  if kind == "danger" then bg, fg = M.C.danger, M.C.white end
  if kind == "quiet" then bg, fg = M.C.card, M.C.ink end
  local colour = { bg[1], bg[2], bg[3], enabled == false and 0.45 or 1 }
  box_op(ops, { x = x, y = y, w = w, h = h }, colour, h / 2, layer)
  text_op(ops, x + w / 2, y + h / 2 + 1, label, "ui", math.max(13, h * 0.36), { fg[1], fg[2], fg[3], enabled == false and 0.6 or 1 }, "c")
  hits[#hits + 1] = { id = action, enabled = enabled ~= false, r = { x = x, y = y, w = w, h = h }, layer = layer }
end

local function pill_width(measure, label, h)
  return text_width(measure, "ui", label, math.max(14, h * 0.36)) + h * 1.1
end

local function heading(ops, x, y, s, px, color, layer)
  text_op(ops, x, y, s, "title", px, color or M.C.script, "nw")
end

local function tag_colours(kind)
  if kind == "live" then return M.C.live_ink, M.C.live end
  if kind == "new" then return M.C.ink, M.C.pill end
  return M.C.warn_ink, M.C.warn
end

-- A text input's box. The HTML5 overlay is placed by the GUI script from these rects.
local function field(measure, ops, fields, x, y, w, id, label, value, height, tag_name, px)
  text_op(ops, x, y, label, "ui", 14, M.C.ink, "nw")
  local box = { x = x, y = y + 22, w = w, h = height }
  box_op(ops, { x = box.x - 2, y = box.y - 2, w = box.w + 4, h = box.h + 4 }, M.C.border, 12)
  box_op(ops, box, M.C.white, 10)
  -- No value is drawn here on HTML5: the page's real input sits over the box. Keeping it blank in the
  -- canvas also avoids a doubled line when the DOM input has the same text.
  fields[id] = { x = box.x, y = box.y, w = box.w, h = box.h, px = px or 15, tag = tag_name or "input", label = label, value = value }
  return box.y + box.h
end

-- The frame and plaque: the live "what visitors see" preview.
local function preview(measure, view, x, y, w, ops, images)
  local form = view.form or {}
  local painting = type(view.detail) == "table" and view.detail.painting or nil
  text_op(ops, x, y, "What visitors see", "ui", 13, M.C.soft, "nw")
  y = y + 24

  local aspect = painting and painting.aspect or nil
  local land = (aspect or 0.75) > 1.05
  local frame_h = land and 150 or 208
  local frame_w = land and frame_h * 1.413 or frame_h / 1.413
  local fx = x + math.max(0, (w - frame_w) / 2)
  box_op(ops, { x = fx - 8, y = y - 8, w = frame_w + 16, h = frame_h + 16 }, M.C.gold, 8)
  box_op(ops, { x = fx - 3, y = y - 3, w = frame_w + 6, h = frame_h + 6 }, M.C.mat, 5)
  local art = { x = fx, y = y, w = frame_w, h = frame_h }
  if painting and type(painting.imageUrl) == "string" and painting.imageUrl ~= "" then
    images[#images + 1] = { id = painting.id, r = art }
  else
    box_op(ops, art, M.C.thumb, 3)
    text_op(ops, fx + frame_w / 2, y + frame_h / 2, "your painting", "ui", 13, M.C.soft, "c")
  end
  y = y + frame_h + 22

  local desc = form.description ~= "" and form.description or "Your description shows here."
  local desc_lines = wrap(measure, "body", desc, 13, w - 32)
  local plaque_h = 66 + #desc_lines * 18 + 34
  box_op(ops, { x = x, y = y, w = w, h = plaque_h }, M.C.white, 12)
  text_op(ops, x + 16, y + 14, fit(measure, "title", form.title ~= "" and form.title or "Title", 20, w - 32), "title", 20, M.C.script, "nw")
  for i, line in ipairs(desc_lines) do
    text_op(ops, x + 16, y + 50 + (i - 1) * 18, line, "body", 13, desc == "Your description shows here." and M.C.soft or M.C.ink, "nw")
  end
  local cta_y = y + plaque_h - 30
  local cta_x = x + 16
  if M.is_link(form.shopUrl) then
    local cw = text_width(measure, "ui", "Shop print", 13) + 24
    box_op(ops, { x = cta_x, y = cta_y, w = cw, h = 24 }, M.C.pill, 12)
    text_op(ops, cta_x + cw / 2, cta_y + 12, "Shop print", "ui", 13, M.C.ink, "c")
    cta_x = cta_x + cw + 8
  end
  if M.is_link(form.wallpaperUrl) then
    local cw = text_width(measure, "ui", "Get wallpaper", 13) + 24
    box_op(ops, { x = cta_x, y = cta_y, w = cw, h = 24 }, M.C.mat, 12)
    text_op(ops, cta_x + cw / 2, cta_y + 12, "Get wallpaper", "ui", 13, M.C.ink, "c")
  end
  y = y + plaque_h + 14

  local checks = M.checks(painting, form)
  local ch = 26 + #checks * 24 + 12
  box_op(ops, { x = x, y = y, w = w, h = ch }, M.C.card, 12)
  text_op(ops, x + 14, y + 10, "Ready to hang?", "ui", 14, M.C.ink, "nw")
  for i, check in ipairs(checks) do
    local cy = y + 34 + (i - 1) * 24
    text_op(ops, x + 14, cy, check.ok and "✓" or "✗", "ui", 14, check.ok and M.C.live_ink or M.C.bad, "nw")
    text_op(ops, x + 34, cy, check.label, "body", 13, check.ok and M.C.ink or M.C.soft, "nw")
  end
  return y + ch
end

-- One card of the editor: the form and, when there is room, the preview beside it.
local function editor_layout(view, W, x, y, w, measure, wide)
  local ops, hits, fields, images = {}, {}, {}, {}
  local start = 1
  local card_y = y
  local pad = 18
  local inner_x = x + pad
  local inner_w = w - pad * 2
  local split = inner_w >= 600
  local left_w = split and math.floor(inner_w * 0.54) or inner_w
  local ix, iy = inner_x, y + pad
  local painting = type(view.detail) == "table" and view.detail.painting or nil
  local form = view.form or {}

  if not painting then
    text_op(ops, ix, iy, view.busy and "Opening the painting…" or "Choose a painting from the list.", "body", 15, M.C.soft, "nw")
    local h = 90
    table.insert(ops, 1, { k = "box", r = { x = x, y = card_y, w = w, h = h }, color = M.C.card, radius = 22, layer = "scroll" })
    table.insert(ops, 1, { k = "box", r = { x = x - 2, y = card_y - 2, w = w + 4, h = h + 4 }, color = M.C.border, radius = 24, layer = "scroll" })
    return { ops = ops, hits = hits, fields = fields, images = images, height = h }
  end

  -- The web's image/status row.
  local thumb = { x = ix, y = iy, w = 62, h = 78 }
  box_op(ops, thumb, M.C.thumb, 8)
  if type(painting.imageUrl) == "string" and painting.imageUrl ~= "" then
    images[#images + 1] = { id = painting.id, r = thumb }
  end
  text_op(ops, ix + 78, iy + 4, fit(measure, "title", painting.title, 20, left_w - 78), "title", 20, M.C.script, "nw")
  local status = painting.status == "ready" and "The museum has made its copies."
    or painting.status == "failed" and ("Rejected: " .. tostring(painting.error or "unreadable image"))
    or "Processing: the museum is making its copies."
  text_op(ops, ix + 78, iy + 38, wrapped(measure, "body", status, 13, left_w - 78), "body", 13, M.C.soft, "nw")
  iy = iy + 96

  text_op(ops, ix, iy, "About it", "ui", 15, M.C.soft, "nw")
  iy = iy + 26
  iy = field(measure, ops, fields, ix, iy, left_w, "title", "Title", form.title or "", 42, "input", 16) + 18
  local desc_y = iy
  iy = field(measure, ops, fields, ix, iy, left_w, "description", "Description", form.description or "", 112, "textarea", 15) + 8
  local hint = wrapped(measure, "body", "What a visitor reads standing in front of it. At least 20 characters.", 12, left_w - 62)
  text_op(ops, ix, iy, hint, "body", 12, M.C.soft, "nw")
  text_op(ops, ix + left_w, iy, tostring(#M.trim(form.description or "")) .. " / 20", "ui", 12,
    #M.trim(form.description or "") >= 20 and M.C.live_ink or M.C.bad, "ne")
  iy = iy + (select(2, hint:gsub("\n", "\n")) + 1) * 15 + 14

  text_op(ops, ix, iy, "Links", "ui", 15, M.C.soft, "nw")
  iy = iy + 26
  iy = field(measure, ops, fields, ix, iy, left_w, "shopUrl", "Buy a print", form.shopUrl or "", 42, "input", 15) + 6
  hint = wrapped(measure, "body", "Where the “Shop print” button goes. Leave empty to hide it.", 12, left_w)
  text_op(ops, ix, iy, hint, "body", 12, M.C.soft, "nw")
  iy = iy + (select(2, hint:gsub("\n", "\n")) + 1) * 15 + 14
  iy = field(measure, ops, fields, ix, iy, left_w, "wallpaperUrl", "Wallpaper download", form.wallpaperUrl or "", 42, "input", 15) + 6
  hint = wrapped(measure, "body", "Where “Get wallpaper” goes. Leave empty to hide it.", 12, left_w)
  text_op(ops, ix, iy, hint, "body", 12, M.C.soft, "nw")
  iy = iy + (select(2, hint:gsub("\n", "\n")) + 1) * 15 + 14

  if view.notice and view.notice ~= "" then
    text_op(ops, ix, iy, wrapped(measure, "body", view.notice, 13, left_w), "body", 13, view.notice_bad and M.C.bad or M.C.live_ink, "nw")
    iy = iy + (select(2, view.notice:gsub("\n", "\n")) + 1) * 18 + 8
  end

  button(measure, ops, hits, ix, iy, math.min(220, left_w), 44, view.busy and "Saving…" or "Save", "primary", "save", not view.busy)
  hits[#hits].data = painting.id
  iy = iy + 56

  local form_end = iy
  local preview_end = form_end
  if split then
    preview_end = preview(measure, view, ix + left_w + 18, y + pad, inner_w - left_w - 18, ops, images)
  else
    preview_end = preview(measure, view, ix, form_end + 8, inner_w, ops, images)
  end
  local h = math.max(form_end, preview_end) - card_y + pad
  prepend_card(ops, start, { x = x, y = card_y, w = w, h = h }, "scroll")
  return { ops = ops, hits = hits, fields = fields, images = images, height = h }
end

-- Where it hangs, the link to the Hang board, and the two-tap delete.
local function placement_layout(view, x, y, w, measure)
  local ops, hits = {}, {}
  local pad = 18
  local ix, iy = x + pad, y + pad
  local detail = view.detail
  local painting = type(detail) == "table" and detail.painting or nil
  heading(ops, ix, iy, "Where it hangs", 24)
  iy = iy + 40
  text_op(ops, ix, iy, wrapped(measure, "body", M.placement_text(detail), 14, w - pad * 2), "body", 14, M.C.ink, "nw")
  iy = iy + 26
  local line = painting and painting.status ~= "ready"
    and "It can hang once the museum has made its copies."
    or "Changes wait for you to publish them in Hang paintings."
  text_op(ops, ix, iy, wrapped(measure, "body", line, 13, w - pad * 2), "body", 13, M.C.soft, "nw")
  iy = iy + 44

  if painting and painting.status == "ready" then
    button(measure, ops, hits, ix, iy, 190, 42, "Hang paintings", "quiet", "section", true)
    hits[#hits].data = "hang"
  end
  local by = iy + 54
  if view.confirm_delete then
    button(measure, ops, hits, ix, by, 230, 42, "Tap again to delete", "danger", "delete_confirm", true)
    button(measure, ops, hits, ix + 244, by, 110, 42, "Keep it", "quiet", "delete_cancel", true)
  else
    button(measure, ops, hits, ix, by, 180, 42, "Delete painting", "danger", "delete", painting ~= nil)
  end
  local h = by + 42 + pad - y
  prepend_card(ops, 1, { x = x, y = y, w = w, h = h }, "scroll")
  return { ops = ops, hits = hits, fields = {}, images = {}, height = h }
end

-- The library list: upload slot first (coming soon), then every painting in the web's order.
local function list_layout(view, x, y, w, measure)
  local ops, hits, images = {}, {}, {}
  local pad = 18
  local ix, iy = x + pad, y + pad
  local counts = M.counts(view.paintings)
  heading(ops, ix, iy, "Your paintings", 22)
  text_op(ops, ix, iy + 42, counts.total .. " total · " .. counts.storage .. " in storage", "body", 12, M.C.soft, "nw")
  iy = iy + 66

  -- The upload row: SA-07, shown disabled with the coming-soon tag.
  local up = { x = ix, y = iy, w = w - pad * 2, h = 62 }
  box_op(ops, up, M.C.mat, 14)
  box_op(ops, { x = up.x + 10, y = up.y + 10, w = 42, h = 42 }, M.C.card, 21)
  text_op(ops, up.x + 31, up.y + 22, "+", "title", 26, M.C.script, "c")
  text_op(ops, up.x + 62, up.y + 10, "Upload new", "ui", 15, M.C.ink, "nw")
  text_op(ops, up.x + 62, up.y + 32, "Coming soon in the game", "body", 12, M.C.soft, "nw")
  tag(measure, ops, hits, up.x + up.w - 66, up.y + 20, "soon", M.C.ink, M.C.pill, nil, "scroll")
  hits[#hits + 1] = { id = "upload_soon", enabled = true, r = up, layer = "scroll" }
  iy = iy + 74

  local paintings = view.paintings or {}
  if #paintings == 0 then
    text_op(ops, ix, iy, "No paintings yet.", "body", 14, M.C.soft, "nw")
    iy = iy + 30
  end
  for _, p in ipairs(paintings) do
    local row = { x = ix, y = iy, w = w - pad * 2, h = 64 }
    if p.id == view.selected then box_op(ops, row, M.C.pill, 14) end
    local thumb = { x = row.x + 8, y = row.y + 5, w = 42, h = 54 }
    box_op(ops, thumb, M.C.thumb, 7)
    if type(p.imageUrl) == "string" and p.imageUrl ~= "" then
      images[#images + 1] = { id = p.id, r = thumb }
    end
    text_op(ops, row.x + 60, row.y + 9, fit(measure, "ui", p.title, 15, row.w - 150), "ui", 15, M.C.ink, "nw")
    local fg, bg = tag_colours(p.tagKind)
    tag(measure, ops, hits, row.x + 60, row.y + 34, tostring(p.tag or "storage"), fg, bg, nil, "scroll")
    hits[#hits + 1] = { id = "select", data = p.id, r = row, layer = "scroll" }
    iy = iy + 68
  end
  local h = iy - y + 6
  prepend_card(ops, 1, { x = x, y = y, w = w, h = h }, "scroll")
  return { ops = ops, hits = hits, fields = {}, images = images, height = h }
end

-- The whole section. `view` is { paintings, selected, detail, form, notice, notice_bad, busy,
-- confirm_delete }. The GUI script keeps the form values, so the plaque preview is live.
function M.layout(view, W, H, measure, clip)
  local wide = W > 760
  local x0 = wide and 280 or 16
  local content_w = wide and (W - x0 - 40) or (W - 32)
  local y = wide and 32 or (clip.y + 16)
  local ops, hits = {}, {}

  box_op(ops, { x = clip.x, y = clip.y, w = clip.w, h = clip.h }, M.C.wall, 0, "root")
  local heading_px = wide and 44 or 34
  heading(ops, x0, y, "Paintings", heading_px)
  y = y + math.floor(heading_px * 1.9)
  local sub = wrapped(measure, "body", "Everything a visitor can read or click on a painting lives here.", wide and 16 or 14, content_w)
  text_op(ops, x0, y, sub, "body", wide and 16 or 14, M.C.soft, "nw")
  y = y + (select(2, sub:gsub("\n", "\n")) + 1) * (wide and 22 or 20) + 14

  -- Tabs: the library now, QR codes as the SA-08 slot.
  local tab_h = 34
  local tw = text_width(measure, "ui", "Library", 14) + 30
  box_op(ops, { x = x0, y = y, w = tw, h = tab_h }, M.C.pill, 17, "scroll")
  text_op(ops, x0 + tw / 2, y + tab_h / 2, "Library", "ui", 14, M.C.ink, "c")
  local qx = x0 + tw + 8
  local qw = text_width(measure, "ui", "QR codes", 14) + 74
  box_op(ops, { x = qx, y = y, w = qw, h = tab_h }, M.C.card, 17, "scroll")
  text_op(ops, qx + 14, y + tab_h / 2, "QR codes", "ui", 14, M.C.soft, "w")
  tag(measure, ops, hits, qx + qw - 52, y + 7, "soon", M.C.ink, M.C.pill, "qr_soon", "scroll")
  hits[#hits + 1] = { id = "qr_soon", r = { x = qx, y = y, w = qw, h = tab_h }, layer = "scroll" }
  y = y + tab_h + 18

  if view.notice and view.notice ~= "" and (type(view.detail) ~= "table") then
    text_op(ops, x0, y, wrapped(measure, "body", view.notice, 14, content_w), "body", 14, view.notice_bad and M.C.bad or M.C.live_ink, "nw")
    y = y + (select(2, view.notice:gsub("\n", "\n")) + 1) * 20 + 12
  end

  local list_w = 320
  local gap = 20
  local editor_w = content_w - list_w - gap
  local all_fields, all_images = {}, {}
  local content_end
  if wide and editor_w >= 300 then
    local list = list_layout(view, x0, y, list_w, measure)
    local editor = editor_layout(view, W, x0 + list_w + gap, y, editor_w, measure, wide)
    local place = placement_layout(view, x0 + list_w + gap, y + editor.height + 16, editor_w, measure)
    for _, op in ipairs(list.ops) do ops[#ops + 1] = op end
    for _, op in ipairs(editor.ops) do ops[#ops + 1] = op end
    for _, op in ipairs(place.ops) do ops[#ops + 1] = op end
    for _, h in ipairs(list.hits) do hits[#hits + 1] = h end
    for _, h in ipairs(editor.hits) do hits[#hits + 1] = h end
    for _, h in ipairs(place.hits) do hits[#hits + 1] = h end
    for k, v in pairs(editor.fields or {}) do all_fields[k] = v end
    for _, im in ipairs(list.images or {}) do all_images[#all_images + 1] = im end
    for _, im in ipairs(editor.images or {}) do all_images[#all_images + 1] = im end
    content_end = y + editor.height + 16 + place.height
  else
    local list = list_layout(view, x0, y, content_w, measure)
    local editor = editor_layout(view, W, x0, y + list.height + 16, content_w, measure, wide)
    local place = placement_layout(view, x0, y + list.height + 16 + editor.height + 16, content_w, measure)
    for _, op in ipairs(list.ops) do ops[#ops + 1] = op end
    for _, op in ipairs(editor.ops) do ops[#ops + 1] = op end
    for _, op in ipairs(place.ops) do ops[#ops + 1] = op end
    for _, h in ipairs(list.hits) do hits[#hits + 1] = h end
    for _, h in ipairs(editor.hits) do hits[#hits + 1] = h end
    for _, h in ipairs(place.hits) do hits[#hits + 1] = h end
    for k, v in pairs(editor.fields or {}) do all_fields[k] = v end
    for _, im in ipairs(list.images or {}) do all_images[#all_images + 1] = im end
    for _, im in ipairs(editor.images or {}) do all_images[#all_images + 1] = im end
    content_end = y + list.height + 16 + editor.height + 16 + place.height
  end

  for _, op in ipairs(ops) do op.layer = op.layer or "scroll" end
  return { ops = ops, hits = hits, clip = clip, fields = all_fields, images = all_images, content = content_end + 20 }
end

return M

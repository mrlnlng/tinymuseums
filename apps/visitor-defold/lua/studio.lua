-- The game Studio's shell and overview (apps/web/src/app/studio/page.tsx, StudioNav.tsx), as a
-- pure layout: no Defold calls and no HTTP, so test/studio_test.lua runs it under LuaJIT.
-- main/studio/studio.gui_script paints the ops with main/pond/ops.lua (a generic GUI painter) and
-- routes /api/studio/* through lua/net.lua. CSS pixels, y down from the top, like the web.
local M = {}
local Paintings = require "lua.studio_paintings"
local Guestboard = require "lua.studio_guestboard"
local Bugs = require "lua.studio_bugs"
local Doors = require "lua.studio_doors"
local Hang = require "lua.studio_hang"

-- The QR codes tab of Paintings (SA-08), kept in its own module.
local Codes = require "lua.studio_codes"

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
  hall_wall = hex("741633"),
  hall_ink = hex("fdebc8"),
  atelier = hex("3a0f12"),
  pond = hex("bfe3f2"),
  pond_ink = hex("24402c"),
  bad = hex("c0533a"),
  warn = hex("ffd9c7"),
  warn_ink = hex("8a3a22"),
  live = hex("d4ead9"),
  live_ink = hex("2f5a3d"),
  white = hex("ffffff"),
}

-- The web StudioNav's sections in document order. `soon` ones show the friendly panel for now.
M.SECTIONS = {
  { id = "overview", label = "Overview" },
  { id = "hang", label = "Hang paintings", badge = "hang" },
  { id = "doors", label = "Doors", badge = "doors" },
  { id = "paintings", label = "Paintings" },
  { id = "visits", label = "Visits" },
  { id = "analytics", label = "Visitors" },
  { id = "guestboard", label = "Guest board" },
  { id = "bugs", label = "Bug reports", badge = "bugs" },
  { id = "performance", label = "Performance" },
}

function M.section(id)
  for _, s in ipairs(M.SECTIONS) do if s.id == id then return s end end
  return M.SECTIONS[1]
end

-- What a session/overview status means for the screen: the API's 401 opens the sign-in form, 403
-- names a valid artist who is not the hall owner, anything else is a connection problem.
function M.session_state(status)
  if status == 200 then return "overview" end
  if status == 401 then return "signin" end
  if status == 403 then return "forbidden" end
  return "unavailable"
end

function M.badges(overview)
  if type(overview) ~= "table" then return {} end
  local hang = type(overview.waiting) == "table" and type(overview.waiting.locations) == "table" and #overview.waiting.locations or 0
  local doors = type(overview.waiting) == "table" and overview.waiting.doors and 1 or 0
  local bugs = type(overview.counts) == "table" and tonumber(overview.counts.openBugs) or 0
  return { hang = hang, doors = doors, bugs = bugs }
end

function M.plural(n, word)
  n = tonumber(n) or 0
  return n .. " " .. word .. (n == 1 and "" or "s")
end

function M.subtitle(overview)
  local total = type(overview) == "table" and type(overview.waiting) == "table" and tonumber(overview.waiting.total) or 0
  if total > 0 then
    return M.plural(total, "place") .. " with changes waiting. Visitors see the museum as it was until you publish."
  end
  return "Everything you have changed is live."
end

-- The overview's four stat cards, in the web page's order. `link` is a section.
function M.stats(overview)
  local c = type(overview) == "table" and type(overview.counts) == "table" and overview.counts or {}
  local empty = tonumber(c.emptyFrames) or 0
  local rooms = type(overview) == "table" and type(overview.needsLook) == "table" and overview.needsLook.emptyFrames or {}
  local labels, seen = {}, {}
  for _, frame in ipairs(rooms) do
    if frame.locationLabel and not seen[frame.locationLabel] then
      seen[frame.locationLabel] = true
      labels[#labels + 1] = frame.locationLabel
    end
  end
  return {
    { label = "Paintings", n = tonumber(c.paintings) or 0, sub = (tonumber(c.hanging) or 0) .. " hanging · " .. (tonumber(c.storage) or 0) .. " in storage", link = "paintings" },
    { label = "Empty frames", n = empty, sub = empty > 0 and table.concat(labels, ", ") or "every frame is filled", link = "hang" },
    { label = "Missing details", n = tonumber(c.missingDetails) or 0, bad = (tonumber(c.missingDetails) or 0) > 0, sub = "no shop link or description", link = "paintings" },
    { label = "Wall views", n = tonumber(c.wallViews) or 0, sub = "See who came by", link = "analytics" },
  }
end

-- Text wrapped to maxw at the web's CSS px. measure(font, s, px) returns width in px. Explicit
-- newlines are kept; return the lines and the width the longest one needed.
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

local function wrapped(measure, font, text, px, maxw)
  return table.concat(M.wrap(measure, font, text, px, maxw), "\n")
end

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

local function hit(hits, h)
  hits[#hits + 1] = h
end

-- A pill button: `kind` primary (pink), normal (yellow), quiet (outline drawn as a paler fill) or
-- dark. `enabled` false keeps the hit but draws it faded, as the web's disabled button.
local function button(measure, ops, hits, x, y, w, h, label, kind, action, data, enabled, layer)
  local bg, fg = M.C.pill, M.C.ink
  if kind == "primary" then bg, fg = M.C.script, M.C.white end
  if kind == "dark" then bg, fg = M.C.hall_ink, M.C.hall_wall end
  if kind == "quiet" then bg, fg = M.C.card, M.C.ink end
  local colour = { bg[1], bg[2], bg[3], enabled == false and 0.45 or 1 }
  box_op(ops, { x = x, y = y, w = w, h = h }, colour, h / 2, layer)
  local ty = y + h / 2 + 1
  text_op(ops, x + w / 2, ty, label, "ui", math.max(14, h * 0.36), { fg[1], fg[2], fg[3], enabled == false and 0.6 or 1 }, "c")
  hit(hits, { id = action, data = data, enabled = enabled ~= false, r = { x = x, y = y, w = w, h = h }, layer = layer })
end

local function button_width(measure, label, h)
  return text_width(measure, "ui", label, math.max(14, h * 0.36)) + h * 1.1
end

local function card(ops, r, layer)
  box_op(ops, { x = r.x - 2, y = r.y - 2, w = r.w + 4, h = r.h + 4 }, M.C.border, 26, layer)
  box_op(ops, r, M.C.card, 24, layer)
end

local function tag(measure, ops, x, y, label, fg, bg, layer)
  local w = math.max(44, text_width(measure, "ui", label, 12) + 20)
  box_op(ops, { x = x, y = y, w = w, h = 20 }, bg, 10, layer)
  text_op(ops, x + w / 2, y + 10, label, "ui", 12, fg, "c")
  return w
end

-- A heading, the way the web's .st-top h1 / .st-card h2 use the script face.
local function heading(ops, x, y, s, px, layer)
  text_op(ops, x, y, s, "title", px, M.C.script, "nw")
end

-- The sidebar (desktop) or the brand row plus horizontal scroller (phone). The nav canvas is painted
-- separately from the content so each can scroll on its own axis.
local function nav_layout(view, W, H, measure)
  local ops, hits = {}, {}
  local wide = (W > 760 and H > 480)
  -- A sideways phone is a 600 px-tall computer window (lua/screen_scale.lua): the sidebar fits, but
  -- only with a compact pitch. Below 680 px the rows and the footer become one 44 px-pitch column.
  local compact = wide and H < 680
  local top_h = wide and H or 102
  box_op(ops, { x = 0, y = 0, w = wide and 240 or W, h = top_h }, M.C.hall_wall, 0)
  local badges = M.badges(view.overview)
  local label_y = wide and (compact and 14 or 26) or 10
  text_op(ops, wide and 24 or 16, label_y, wide and "Tiny Museum\nStudio" or "Tiny Museum Studio", "title", wide and (compact and 20 or 24) or 20, M.C.hall_ink, "nw")
  local signed_in = view.view == "overview" or view.view == "soon" or view.view == "codes"
    or view.view == "guestboard" or view.view == "visits" or view.view == "analytics"
    or view.view == "paintings" or view.view == "bugs" or view.view == "artrep" or view.view == "doors" or view.view == "hang"
    or view.view == "performance" or view.view == "upload"
  if wide and not signed_in then
    -- The web's signed-out Studio shows only the brand and a way back; there are no sections to open.
    -- The button sits below the two-line brand, never over it.
    button(measure, ops, hits, 18, compact and 104 or 112, 204, 44, "Back to the hall", "quiet", "close", nil, true)
    return { ops = ops, hits = hits, clip = nil, content = top_h }
  end
  if wide then
    local y = compact and 100 or 136
    local first = { "overview", "hang", "doors", "paintings" }
    local minor = { "visits", "analytics", "guestboard", "bugs", "performance" }
    local main_h, main_step = compact and 44 or 46, compact and 44 or 50
    local minor_h, minor_step = compact and 44 or 38, compact and 44 or 40
    local function row(id, y, height, font)
      local s = M.section(id)
      local current = (view.section or "overview") == id
      if current then
        box_op(ops, { x = 10, y = y, w = 220, h = height }, M.C.hall_ink, 14)
      end
      local fg = current and M.C.hall_wall or M.C.hall_ink
      local label = s.label
      text_op(ops, 24, y + height / 2 - font * 0.05, label, "ui", font, fg, "w")
      local count = s.badge and badges[s.badge] or 0
      if count and count > 0 then
        local bw = math.max(24, text_width(measure, "ui", tostring(count), 12) + 12)
        box_op(ops, { x = 220 - bw - 8, y = y + height / 2 - 10, w = bw, h = 20 }, M.C.pill, 10)
        text_op(ops, 220 - bw / 2 - 8, y + height / 2, tostring(count), "ui", 12, M.C.ink, "c")
      end
      hit(hits, { id = "section", data = id, r = { x = 0, y = y, w = 240, h = height } })
    end
    for _, id in ipairs(first) do row(id, y, main_h, 16); y = y + main_step end
    y = y + 4
    box_op(ops, { x = 18, y = y, w = 204, h = 1 }, { 0.99, 0.92, 0.78, 0.25 }, 0)
    y = y + (compact and 9 or 14)
    for _, id in ipairs(minor) do row(id, y, minor_h, 14); y = y + minor_step end
    -- The web nav's own links at the end: pinned to the bottom on a tall window, and below the rows
    -- on a short one (where a bottom anchor would sit over the last sections).
    if compact then
      button(measure, ops, hits, 18, y + 2, 204, 40, "Open the museum", "quiet", "open_museum", nil, true)
      button(measure, ops, hits, 18, y + 44, 204, 40, "Sign out", "quiet", "sign_out", nil, true)
    else
      button(measure, ops, hits, 18, H - 100, 204, 38, "Open the museum", "quiet", "open_museum", nil, true)
      button(measure, ops, hits, 18, H - 54, 204, 38, "Sign out", "quiet", "sign_out", nil, true)
    end
    return { ops = ops, hits = hits, clip = nil, content = top_h }
  end
  -- Phone: a close control on the brand row, then one scroller of section pills. The close control
  -- and the pills are 44 tall: a phone's easy tap target (they were 30 and 34).
  local close_w, close_h = 72, 44
  button(measure, ops, hits, W - close_w - 12, 0, close_w, close_h, "Close", "dark", "close", nil, true)
  if not signed_in then return { ops = ops, hits = hits, clip = nil, content = 0 } end
  -- The scroller runs edge to edge, so a cut-off pill reads as "more this way", not a clipped box.
  local clip = { x = 0, y = 44, w = W, h = 44 }
  local x = 12
  local total = x
  for _, s in ipairs(M.SECTIONS) do
    local count = s.badge and badges[s.badge] or 0
    local label = s.label .. ((count and count > 0) and (" " .. count) or "")
    local w = text_width(measure, "ui", label, 14) + 26
    local current = (view.section or "overview") == s.id
    box_op(ops, { x = x, y = clip.y, w = w, h = 44 }, current and M.C.hall_ink or { 0.99, 0.92, 0.78, 0.14 }, 22, "scroll")
    text_op(ops, x + w / 2, clip.y + 22, label, "ui", 14, current and M.C.hall_wall or M.C.hall_ink, "c")
    ops[#ops].layer = "scroll" -- the pill and its label must travel together in the phone scroller
    hit(hits, { id = "section", data = s.id, r = { x = x, y = clip.y, w = w, h = 44 }, scroll = "nav" })
    x = x + w + 8
    total = x + 4
  end
  return { ops = ops, hits = hits, clip = clip, content = total, top_h = 88 }
end

local function push_list_item(measure, ops, hits, x, y, w, item, layer)
  local tagw = tag(measure, ops, x, y, item.tag, item.tag_fg or M.C.warn_ink, item.tag_bg or M.C.warn, layer)
  local link_w = item.href and 58 or 0
  local body_w = math.max(40, w - tagw - link_w - 18)
  local lines = M.wrap(measure, "body", item.text, 14, body_w)
  for i, line in ipairs(lines) do
    text_op(ops, x + tagw + 10, y + 5 + (i - 1) * 20, line, "body", 14, M.C.ink, "nw")
  end
  if item.href then
    text_op(ops, x + w - 4, y + 5, item.href, "ui", 14, M.C.script, "ne")
    hit(hits, { id = "section", data = item.section, r = { x = x, y = y, w = w, h = math.max(30, #lines * 20 + 6) }, layer = layer })
  end
  return math.max(30, #lines * 20 + 12)
end

local function overview_layout(view, W, H, measure, clip)
  local o = view.overview or {}
  local ops, hits = {}, {}
  box_op(ops, { x = clip.x, y = clip.y, w = clip.w, h = clip.h }, M.C.wall, 0, "root")
  local wide = (W > 760 and H > 480)
  local x0 = wide and 280 or 16
  local content_w = wide and (W - x0 - 40) or (W - 32)
  local y = wide and 32 or (clip.y + 16)
  local heading_px = wide and 44 or 34
  local actions_w = 0

  heading(ops, x0, y, "Your museum", heading_px, "scroll")
  -- The script face's tails reach well below its size: 2.1x keeps them off the subtitle.
  local heading_h = heading_px * 2.1
  local sub = wrapped(measure, "body", M.subtitle(o), wide and 16 or 14, wide and math.min(content_w, 640) or content_w)
  local sub_y = y + heading_h + 4
  text_op(ops, x0, sub_y, sub, "body", wide and 16 or 14, M.C.soft, "nw")
  local sub_lines = select(2, sub:gsub("\n", "\n")) + 1
  local top_h = heading_h + 4 + sub_lines * (wide and 22 or 20)
  y = y + top_h + 18

  -- Actions: the upload link and Publish all, wrapped onto their own line on a phone.
  local up_w = button_width(measure, "+ Upload painting", 44)
  local pub_w = button_width(measure, "Publish all  " .. tostring((o.waiting and o.waiting.total) or 0), 44)
  local waiting = type(o.waiting) == "table" and tonumber(o.waiting.total) or 0
  if wide then
    local ax = x0 + content_w - up_w - pub_w - 10
    button(measure, ops, hits, ax, y - top_h - 4, up_w, 44, "+ Upload painting", "normal", "section", "paintings", true, "scroll")
    button(measure, ops, hits, ax + up_w + 10, y - top_h - 4, pub_w, 44, "Publish all  " .. waiting, "primary", "publish_all", nil, waiting > 0, "scroll")
  else
    button(measure, ops, hits, x0, y, up_w, 44, "+ Upload painting", "normal", "section", "paintings", true, "scroll")
    button(measure, ops, hits, x0 + up_w + 8, y, pub_w, 44, "Publish all  " .. waiting, "primary", "publish_all", nil, waiting > 0, "scroll")
    y = y + 58
  end

  if view.notice and view.notice ~= "" then
    text_op(ops, x0, y, wrapped(measure, "body", view.notice, 14, content_w), "body", 14, view.notice_bad and M.C.bad or M.C.live_ink, "nw")
    y = y + (select(2, view.notice:gsub("\n", "\n")) + 1) * 20 + 12
  end

  if o.hidden then
    local r = { x = x0, y = y, w = content_w, h = 118 }
    card(ops, r, "scroll")
    heading(ops, x0 + 20, y + 16, "Your paintings are hidden", 24, "scroll")
    text_op(ops, x0 + 20, y + 66, wrapped(measure, "body", "Until your wall is hanging, visitors do not see your paintings in the hall.", 14, content_w - 40), "body", 14, M.C.soft, "nw")
    y = y + 134
  end

  -- Four stat cards: 4 across on desktop, 2 across on a phone.
  local cols = wide and 4 or 2
  local gap = 12
  local card_w = (content_w - gap * (cols - 1)) / cols
  local stats = M.stats(o)
  for i, stat in ipairs(stats) do
    local col = (i - 1) % cols
    local row = math.floor((i - 1) / cols)
    local r = { x = x0 + col * (card_w + gap), y = y + row * 144, w = card_w, h = 136 }
    card(ops, r, "scroll")
    text_op(ops, r.x + 14, r.y + 12, stat.label, "ui", 13, M.C.soft, "nw")
    text_op(ops, r.x + 14, r.y + 26, tostring(stat.n), "title", 34, stat.bad and M.C.bad or M.C.ink, "nw")
    text_op(ops, r.x + 14, r.y + 104, wrapped(measure, "body", stat.sub, 13, r.w - 24), "body", 13, M.C.soft, "nw")
    hit(hits, { id = "section", data = stat.link, r = r, layer = "scroll" })
  end
  y = y + (math.ceil(#stats / cols)) * 144 + 4

  -- The museum's rooms. The cards stay inside the panel: three across only while they fit, otherwise
  -- they wrap to a new row (at 1366x768 the third card used to spill 20 px past the panel's edge).
  local room_gap = 12
  local room_pad = 20
  local inner_w = content_w - room_pad * 2
  local min_card = 200
  local cols = wide and math.max(1, math.min(3, math.floor((inner_w + room_gap) / (min_card + room_gap)))) or 1
  local rw = wide and ((inner_w - room_gap * (cols - 1)) / cols) or inner_w
  local rh = wide and 172 or 88
  local rooms = type(o.rooms) == "table" and o.rooms or {}
  local rows = math.max(1, math.ceil(#rooms / cols))
  local card_h = 84 + rows * (rh + 10) + 8
  card(ops, { x = x0, y = y, w = content_w, h = card_h }, "scroll")
  heading(ops, x0 + 20, y + 14, "The museum", 26, "scroll")
  text_op(ops, x0 + 20, y + 66, "Open a room to hang paintings or move its doors", "body", 13, M.C.soft, "nw")
  for i, room in ipairs(rooms) do
    local rx = x0 + room_pad + ((i - 1) % cols) * (rw + room_gap)
    local ry = y + 84 + math.floor((i - 1) / cols) * (rh + 10)
    local bg = room.id == "hall" and M.C.hall_wall or room.id == "atelier" and M.C.atelier or M.C.pond
    local fg = room.id == "pond" and M.C.pond_ink or M.C.hall_ink
    box_op(ops, { x = rx, y = ry, w = rw, h = rh }, bg, 18, "scroll")
    text_op(ops, rx + 14, ry + 12, room.label, "title", 22, fg, "nw")
    local foot = room.id == "pond" and ("No frames · " .. M.plural(room.doors, "door"))
      or (M.plural(room.paintings, "painting") .. " · " .. M.plural(room.doors, "door"))
    text_op(ops, rx + 14, ry + rh - 26, foot, "ui", 13, fg, "nw")
    local badge_label = room.unpublished and "changes" or (room.emptyFrames and room.emptyFrames > 0 and "empty frame" or nil)
    if badge_label then
      local badge_w = math.max(44, text_width(measure, "ui", badge_label, 12) + 20)
      local badge_bg = room.unpublished and M.C.pill or M.C.warn
      local badge_fg = room.unpublished and M.C.ink or M.C.warn_ink
      tag(measure, ops, rx + rw - 14 - badge_w, ry + 12, badge_label, badge_fg, badge_bg, "scroll")
    end
    hit(hits, { id = "section", data = room.id == "atelier" and "hang" or (room.id == "pond" and "doors" or "hang"), r = { x = rx, y = ry, w = rw, h = rh }, layer = "scroll" })
  end
  y = y + card_h + 16

  -- Waiting to go live / Needs a look: side by side on desktop, stacked on a phone.
  local two_w = wide and ((content_w - 16) / 2) or content_w
  local left_items, right_items = {}, {}
  if o.waiting then
    for _, loc in ipairs(o.waiting.locations or {}) do
      left_items[#left_items + 1] = { tag = loc.label, text = "Paintings moved, added or taken down", href = "Review", section = "hang" }
    end
    if o.waiting.doors then left_items[#left_items + 1] = { tag = "Doors", text = "Doors moved, added or removed", href = "Review", section = "doors" } end
  end
  if o.needsLook then
    for _, frame in ipairs(o.needsLook.emptyFrames or {}) do
      right_items[#right_items + 1] = { tag = "Empty frame", text = frame.label, href = "Fill", section = "hang" }
    end
    for _, work in ipairs(o.needsLook.paintings or {}) do
      right_items[#right_items + 1] = { tag = "Painting", text = work.title .. " — " .. table.concat(work.problems or {}, " · "), href = "Fix", section = "paintings" }
    end
  end
  local function list_card(cx, w, title, items, empty)
    local lines_h = 0
    for _, item in ipairs(items) do
      lines_h = lines_h + math.max(30, #M.wrap(measure, "body", item.text, 14, math.max(40, w - 110)) * 20 + 12)
    end
    local h = 88 + ( #items == 0 and 30 or lines_h ) + 14
    card(ops, { x = cx, y = y, w = w, h = h }, "scroll")
    heading(ops, cx + 18, y + 12, title, 24, "scroll")
    if #items == 0 then
      text_op(ops, cx + 18, y + 68, empty, "body", 14, M.C.soft, "nw")
    else
      local iy = y + 88
      for _, item in ipairs(items) do
        iy = iy + push_list_item(measure, ops, hits, cx + 18, iy, w - 36, item, "scroll")
      end
    end
    return h
  end
  local lh = list_card(x0, two_w, "Waiting to go live", left_items, "Nothing waiting.")
  local rh2 = wide and list_card(x0 + two_w + 16, two_w, "Needs a look", right_items, "All good.") or 0
  if wide then
    y = y + math.max(lh, rh2) + 16
  else
    y = y + lh + 12
    y = y + list_card(x0, two_w, "Needs a look", right_items, "All good.") + 16
  end
  return { ops = ops, hits = hits, clip = clip, content = y }
end

local function centered_card(W, H, wide_w, height, left)
  left = left or 0
  local w = math.min(W - left - 32, wide_w)
  local x = left + (W - left - w) / 2
  local y = math.max(24, (H - height) / 2 - 40)
  return { x = x, y = y, w = w, h = height }
end

local function signin_layout(view, W, H, measure, clip)
  local ops, hits = {}, {}
  box_op(ops, { x = clip.x, y = clip.y, w = clip.w, h = clip.h }, M.C.wall, 0, "root")
  local wide = (W > 760 and H > 480)
  local r = centered_card(W, H, 430, 430, wide and 240 or 0)
  card(ops, r)
  heading(ops, r.x + 24, r.y + 22, "Studio sign-in", 32)
  local intro = wrapped(measure, "body", "Use your artist email and password. This is the same Studio account the website uses.", 14, r.w - 48)
  local iy = r.y + 84
  text_op(ops, r.x + 24, iy, intro, "body", 14, M.C.soft, "nw")
  iy = iy + (select(2, intro:gsub("\n", "\n")) + 1) * 20 + 18
  local fields = {}
  local function field(id, label, secret)
    text_op(ops, r.x + 24, iy, label, "ui", 14, M.C.ink, "nw")
    local box = { x = r.x + 24, y = iy + 22, w = r.w - 48, h = 46 }
    box_op(ops, { x = box.x - 2, y = box.y - 2, w = box.w + 4, h = box.h + 4 }, M.C.border, 14)
    box_op(ops, box, M.C.white, 12)
    fields[id] = { x = box.x, y = box.y, w = box.w, h = box.h, px = 16, secret = secret, label = label }
    iy = iy + 84
  end
  field("email", "Email", false)
  field("password", "Password", true)
  local err = view.error
  if err and err ~= "" then
    text_op(ops, r.x + 24, iy - 6, wrapped(measure, "body", err, 13, r.w - 48), "body", 13, M.C.bad, "nw")
    iy = iy + 24
  end
  button(measure, ops, hits, r.x + 24, iy, r.w - 48, 46, view.busy and "Signing in…" or "Sign in", "primary", "signin_submit", nil, not view.busy)
  iy = iy + 60
  button(measure, ops, hits, r.x + 24, iy, 150, 38, "Back to the hall", "quiet", "close", nil, true)
  if not html5 then
    text_op(ops, r.x + 24, iy + 48, wrapped(measure, "body", "The artist sign-in needs the website's cookie: open the game at /museum/studio in a browser.", 12, r.w - 48), "body", 12, M.C.soft, "nw")
  end
  return { ops = ops, hits = hits, clip = clip, fields = fields, content = r.y + r.h + 24 }
end

local function forbidden_layout(view, W, H, measure, clip)
  local ops, hits = {}, {}
  box_op(ops, { x = clip.x, y = clip.y, w = clip.w, h = clip.h }, M.C.wall, 0, "root")
  local r = centered_card(W, H, 430, 270, (W > 760 and H > 480) and 240 or 0)
  card(ops, r)
  heading(ops, r.x + 24, r.y + 22, "This account can't use the Studio", 28)
  local body = wrapped(measure, "body", "The Studio belongs to the museum owner's artist account. Sign out and sign in with that account, or come back to the hall.", 14, r.w - 48)
  text_op(ops, r.x + 24, r.y + 86, body, "body", 14, M.C.soft, "nw")
  local iy = r.y + 86 + (select(2, body:gsub("\n", "\n")) + 1) * 22 + 16
  button(measure, ops, hits, r.x + 24, iy, r.w - 48, 44, "Sign out", "primary", "sign_out", nil, true)
  button(measure, ops, hits, r.x + 24, iy + 56, 170, 38, "Back to the hall", "quiet", "close", nil, true)
  return { ops = ops, hits = hits, clip = clip, content = r.y + r.h + 24 }
end

local function soon_layout(view, W, H, measure, clip)
  local ops, hits = {}, {}
  box_op(ops, { x = clip.x, y = clip.y, w = clip.w, h = clip.h }, M.C.wall, 0, "root")
  local s = M.section(view.section)
  local x0 = (W > 760 and H > 480) and 280 or 16
  local w = (W > 760 and H > 480) and (W - x0 - 40) or (W - 32)
  local y = (W > 760 and H > 480) and 32 or (clip.y + 16)
  heading(ops, x0, y, s.label, (W > 760 and H > 480) and 44 or 34)
  local r = { x = x0, y = y + 64, w = w, h = 220 }
  card(ops, r)
  heading(ops, r.x + 20, r.y + 18, "Coming soon in the game Studio", 26)
  text_op(ops, r.x + 20, r.y + 70, wrapped(measure, "body", "This part of the Studio is still on the website. The overview is ready in the game now, and the rest is on its way.", 14, r.w - 40), "body", 14, M.C.soft, "nw")
  if r.w < 430 then
    button(measure, ops, hits, r.x + 20, r.y + 132, r.w - 40, 44, "Back to overview", "primary", "section", "overview", true)
    button(measure, ops, hits, r.x + 20, r.y + 186, r.w - 40, 44, "Back to the hall", "quiet", "close", nil, true)
    return { ops = ops, hits = hits, clip = clip, content = r.y + r.h + 56 }
  end
  button(measure, ops, hits, r.x + 20, r.y + 150, 200, 44, "Back to overview", "primary", "section", "overview", true)
  button(measure, ops, hits, r.x + 232, r.y + 150, 150, 44, "Back to the hall", "quiet", "close", nil, true)
  return { ops = ops, hits = hits, clip = clip, content = r.y + r.h + 24 }
end

local function message_layout(view, W, H, measure, clip)
  local ops, hits = {}, {}
  box_op(ops, { x = clip.x, y = clip.y, w = clip.w, h = clip.h }, M.C.wall, 0, "root")
  local title = view.view == "loading" and "Opening the Studio…" or "The Studio can't open"
  local body = view.view == "loading" and "One moment." or "Check your connection and try again."
  local r = centered_card(W, H, 430, 200, (W > 760 and H > 480) and 240 or 0)
  card(ops, r)
  heading(ops, r.x + 24, r.y + 24, title, 28)
  text_op(ops, r.x + 24, r.y + 86, wrapped(measure, "body", body, 14, r.w - 48), "body", 14, M.C.soft, "nw")
  if view.view ~= "loading" then
    button(measure, ops, hits, r.x + 24, r.y + 126, 150, 44, "Try again", "primary", "retry", nil, true)
    button(measure, ops, hits, r.x + 190, r.y + 126, 180, 44, "Back to the hall", "quiet", "close", nil, true)
  end
  return { ops = ops, hits = hits, clip = clip, content = r.y + r.h + 24 }
end

-- The whole screen: a nav canvas (sidebar or phone top scroller) and a content canvas with its own
-- vertical scroller. `view` is { view, section, overview, error, notice, busy }.
function M.layout(view, W, H, measure)
  local wide = (W > 760 and H > 480)
  local nav = nav_layout(view, W, H, measure)
  local content_clip = wide and { x = 240, y = 0, w = W - 240, h = H } or { x = 0, y = nav.top_h or 88, w = W, h = H - (nav.top_h or 88) }
  local body
  if view.view == "overview" then body = overview_layout(view, W, H, measure, content_clip)
  elseif view.view == "codes" then body = Codes.layout(view, W, H, measure, content_clip, M.C)
  elseif view.view == "paintings" then body = Paintings.layout(view, W, H, measure, content_clip)
  elseif view.view == "hang" then body = Hang.layout(view, W, H, measure, content_clip)
  elseif view.view == "upload" then body = require("lua.studio_upload").layout(view, W, H, measure, content_clip, M)
  elseif view.view == "performance" then body = require("lua.studio_performance").layout(view, W, H, measure, content_clip, M)
  elseif view.view == "guestboard" then body = Guestboard.layout(view, W, H, measure, content_clip, M)
  elseif view.view == "signin" then body = signin_layout(view, W, H, measure, content_clip)
  elseif view.view == "forbidden" then body = forbidden_layout(view, W, H, measure, content_clip)
  elseif view.view == "soon" then body = soon_layout(view, W, H, measure, content_clip)
  elseif view.view == "bugs" then body = Bugs.layout(view, W, H, measure, content_clip, M)
  elseif view.view == "artrep" then body = require("lua.studio_art_reports").layout(view, W, H, measure, content_clip, M)
  elseif view.view == "doors" then body = Doors.layout(view, W, H, measure, content_clip, M.C)
  elseif view.view == "visits" or view.view == "analytics" then
    body = require("lua.studio_visits").layout(view, W, H, measure, content_clip, M)
  else body = message_layout(view, W, H, measure, content_clip) end
  -- The content canvas has its own vertical scroller: every content op belongs to it.
  for _, op in ipairs(body.ops) do op.layer = op.layer or "scroll" end
  return { nav = nav, content = body, wide = wide }
end

-- Hits below the scroll offset: a tap is at `y` in the clip; the layout item is at y + scroll.
function M.hit_at(L, x, y, scroll, nav_scroll)
  if not L then return nil end
  local clip = L.nav.clip
  local in_nav = clip and x >= clip.x and x <= clip.x + clip.w and y >= clip.y and y <= clip.y + clip.h
  for _, h in ipairs(L.nav.hits) do
    if h.scroll == "nav" then
      -- The scrolled pills only exist inside the clip; the brand row's Close does not scroll.
      if in_nav then
        local hx = h.r.x - (nav_scroll or 0)
        if x >= hx and x <= hx + h.r.w and y >= h.r.y and y <= h.r.y + h.r.h then return h end
      end
    elseif x >= h.r.x and x <= h.r.x + h.r.w and y >= h.r.y and y <= h.r.y + h.r.h then
      return h
    end
  end
  local cc = L.content.clip
  if cc and (x < cc.x or x > cc.x + cc.w or y < cc.y or y > cc.y + cc.h) then return nil end
  for _, h in ipairs(L.content.hits) do
    if x >= h.r.x and x <= h.r.x + h.r.w and y + (scroll or 0) >= h.r.y and y + (scroll or 0) <= h.r.y + h.r.h then return h end
  end
  return nil
end

function M.max_scroll(L, W, H)
  if not L then return 0 end
  return math.max(0, L.content.content - (L.content.clip.h or H))
end

function M.max_nav_scroll(L, W)
  if not L or not L.nav.clip then return 0 end
  return math.max(0, (L.nav.content or 0) - L.nav.clip.w)
end

return M

-- What every Studio section draws with: the web Studio's palette, the painter ops
-- (main/pond/ops.lua) and text wrapping. Requires nothing, so any section can require it
-- without a build cycle through lua/studio.lua.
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
  hall_wall = hex("741633"),
  hall_ink = hex("fdebc8"),
  atelier = hex("3a0f12"),
  pond = hex("bfe3f2"),
  pond_ink = hex("24402c"),
  floor = hex("8a5c3c"),
  atelier_floor = hex("2a0a0c"),
  gold = hex("d9b36c"),
  mat = hex("f6e8cc"),
  tray = hex("e9d4ad"),
  thumb = hex("f3ddba"),
  bad = hex("c0533a"),
  danger = hex("a83a2a"),
  warn = hex("ffd9c7"),
  warn_ink = hex("8a3a22"),
  live = hex("d4ead9"),
  live_ink = hex("2f5a3d"),
  white = hex("ffffff"),
}

function M.box(ops, r, color, radius, layer)
  ops[#ops + 1] = { k = "box", r = r, color = color, radius = radius or 0, layer = layer }
end

function M.text(ops, x, y, s, font, px, color, pivot)
  if s == nil or s == "" then return end
  ops[#ops + 1] = { k = "text", x = x, y = y, s = s, font = font, px = px, color = color or M.C.ink, pivot = pivot or "nw" }
end

function M.hit(hits, h)
  hits[#hits + 1] = h
end

function M.heading(ops, x, y, s, px)
  M.text(ops, x, y, s, "title", px, M.C.script)
end

function M.card(ops, r, radius, layer)
  radius = radius or 24
  M.box(ops, { x = r.x - 2, y = r.y - 2, w = r.w + 4, h = r.h + 4 }, M.C.border, radius + 2, layer)
  M.box(ops, r, M.C.card, radius, layer)
end

function M.text_width(measure, font, s, px)
  return measure(font, s or "", px)
end

function M.button_width(measure, label, h)
  return M.text_width(measure, "ui", label, math.max(14, h * 0.36)) + h * 1.1
end

function M.tag(measure, ops, x, y, label, fg, bg, layer)
  local w = math.max(44, M.text_width(measure, "ui", label, 12) + 20)
  M.box(ops, { x = x, y = y, w = w, h = 20 }, bg, 10, layer)
  M.text(ops, x + w / 2, y + 10, label, "ui", 12, fg, "c")
  return w
end

-- Greedy word wrap by measured width; a blank line in the text stays a blank line.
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

function M.wrapped(measure, font, text, px, maxw)
  return table.concat(M.wrap(measure, font, text, px, maxw), "\n")
end

function M.fit(measure, font, s, px, w)
  s = tostring(s or "")
  if M.text_width(measure, font, s, px) <= w then return s end
  local cut = s
  while #cut > 0 and M.text_width(measure, font, cut .. "...", px) > w do cut = cut:sub(1, -2) end
  return cut .. "..."
end

-- A text input's box. Its value is never drawn: on HTML5 the page's real input sits over the box,
-- placed by the GUI script from `fields`.
function M.field(measure, ops, fields, x, y, w, id, label, value, height, tag_name, px)
  M.text(ops, x, y, label, "ui", 14)
  local box = { x = x, y = y + 22, w = w, h = height }
  M.box(ops, { x = box.x - 2, y = box.y - 2, w = box.w + 4, h = box.h + 4 }, M.C.border, 12)
  M.box(ops, box, M.C.white, 10)
  fields[id] = { x = box.x, y = box.y, w = box.w, h = box.h, px = px or 15, tag = tag_name or "input", label = label, value = value }
  return box.y + box.h
end

return M

-- The notice card (mock 6) and the drawing both it and the player card (main/presence/card.lua) use:
-- a cream card with a dark-plum outline, a round portrait (with a small badge), a title, a dashed
-- divider and round buttons with labels. Reusable for any ask ("wants to visit your place!", "wants to
-- play rock, paper, scissors!"):
--
--   local n = Notice.new()
--   Notice.show(n, {
--     id = "visit:<pid>",            -- anything; Notice.shown(n) returns it
--     title = "Ada wants to visit your place!",
--     portrait = "cat",              -- a character kind (bunny | cat | otter | bruce | cheese)
--     badge = "house",               -- "house" | "rps" | nil: the small picture on the portrait
--     buttons = {                    -- drawn left to right, right-aligned; none makes a plain message
--       { id = "no", label = "Not now", color = "red", icon = "x" },
--       { id = "yes", label = "Let them in", color = "green", icon = "tick" },
--     },
--     seconds = 2.5,                 -- optional: hides itself after this long
--     on_press = function(id) end,   -- a button's id; called once, then the card hides
--     on_timeout = function() end,   -- optional: `seconds` ran out
--   }, clock)
--   Notice.update(n, clock, top)     -- every frame; `top` is the CSS y under the top-right pill
--   Notice.press(n, gx, gy)          -- a press in GUI units: true when the card took it
--   Notice.hide(n)
--
-- Every node is a child of one root at the card's top-left; children are in CSS px at full size and
-- the root scales by the window's CSS scale times lua/ask.lua's card scale.
local Ask = require "lua.ask"
local Art = require "lua.dobo_art"
local Screen = require "lua.screen"

local M = {}

local FONT_PX = 32
M.PLUM = vmath.vector4(0x70 / 255, 0x24 / 255, 0x3a / 255, 1)
M.GREEN = vmath.vector4(0x2f / 255, 0x8a / 255, 0x3a / 255, 1)
M.DASH = vmath.vector4(0xdf / 255, 0xcb / 255, 0xc9 / 255, 1)
M.SHADOW = vmath.vector4(0x3a / 255, 0x0c / 255, 0x1c / 255, 0.28)
local KINDS = { bunny = true, cat = true, otter = true, bruce = true, cheese = true }
local BUTTONS = { red = "btn_round_red", green = "btn_round_green", pink = "btn_round_pink", yellow = "btn_round_yellow" }
local ICONS = { x = "x_white", tick = "tick_white" }

-- Drawing helpers, in a root's CSS px (x right, y down) ------------------------------------------------

local function put(n, parent, x, y, w, h)
  gui.set_parent(n, parent)
  gui.set_position(n, vmath.vector3(x + w / 2, -(y + h / 2), 0))
  gui.set_inherit_alpha(n, true)
  return n
end

-- A picture from one of the GUI's atlases, its art drawn at `art_scale` (3 for the 3x art).
function M.pic(parent, texture, anim, x, y, w, h, art_scale, slice)
  local n = gui.new_box_node(vmath.vector3(), vmath.vector3(1, 1, 0))
  gui.set_texture(n, texture)
  gui.play_flipbook(n, anim)
  local s = art_scale or 3
  if slice then gui.set_slice9(n, vmath.vector4(slice, slice, slice, slice)) end
  gui.set_size(n, vmath.vector3(w * s, h * s, 0))
  gui.set_scale(n, vmath.vector3(1 / s, 1 / s, 1))
  return put(n, parent, x, y, w, h)
end

-- A UI kit picture (lua/dobo_art.lua) `h` tall centred on (cx, cy), its width from its own shape.
function M.kit(parent, name, cx, cy, h)
  local a = Art.art[name] or Art.icons[name]
  local w = h * a.w / a.h
  local n = gui.new_box_node(vmath.vector3(), vmath.vector3(a.tw, a.th, 0))
  gui.set_texture(n, Art.icons[name] and "doboicons" or "dobo")
  gui.play_flipbook(n, name)
  gui.set_size_mode(n, gui.SIZE_MODE_MANUAL)
  gui.set_size(n, vmath.vector3(a.tw, a.th, 0))
  gui.set_scale(n, vmath.vector3(w / a.tw, h / a.th, 1))
  return put(n, parent, cx - w / 2, cy - h / 2, w, h), w
end

function M.text(parent, font, px, color, s, x, y, pivot, wrap_w, line)
  local n = gui.new_text_node(vmath.vector3(), s)
  gui.set_font(n, font)
  gui.set_color(n, color)
  gui.set_pivot(n, pivot or gui.PIVOT_W)
  local k = px / FONT_PX
  gui.set_scale(n, vmath.vector3(k, k, 1))
  gui.set_parent(n, parent)
  gui.set_inherit_alpha(n, true)
  gui.set_position(n, vmath.vector3(x, -y, 0))
  if wrap_w then
    gui.set_line_break(n, true)
    gui.set_size(n, vmath.vector3(wrap_w / k, 0, 0))
    local font_res = gui.get_font_resource(font)
    local one = resource.get_text_metrics(font_res, "Ag", { leading = 1 }).height
    gui.set_leading(n, (line or px * 1.25) / (one * k))
  end
  return n
end

function M.text_width(font, px, s)
  return resource.get_text_metrics(gui.get_font_resource(font), s).width * px / FONT_PX
end

-- Lines a wrapped string takes at px in wrap_w.
function M.lines(font, px, s, wrap_w)
  local res = gui.get_font_resource(font)
  local k = px / FONT_PX
  local one = resource.get_text_metrics(res, "Ag", { leading = 1 }).height
  local m = resource.get_text_metrics(res, s, { width = wrap_w / k, line_break = true, leading = 1 })
  return math.max(1, math.floor(m.height / one + 0.5))
end

-- The card body: cream with its plum outline, a soft shadow under it.
function M.card(parent, w, h)
  local shadow = M.pic(parent, "presence", "ask-card", 0, 4, w, h, 3, 66)
  gui.set_color(shadow, M.SHADOW)
  return M.pic(parent, "presence", "ask-card", 0, 0, w, h, 3, 66)
end

-- A dashed line from x to x + w at y.
function M.dashes(parent, x, y, w)
  local dash, gap = 4, 2
  local i = x
  while i + dash <= x + w do
    local n = gui.new_box_node(vmath.vector3(), vmath.vector3(dash, 1.5, 0))
    gui.set_color(n, M.DASH)
    put(n, parent, i, y - 0.75, dash, 1.5)
    i = i + dash + gap
  end
end

-- A round portrait of a character kind, d across, in its plum ring.
function M.portrait(parent, kind, cx, cy, d)
  local ring = gui.new_pie_node(vmath.vector3(), vmath.vector3(d, d, 0))
  gui.set_color(ring, M.PLUM)
  gui.set_perimeter_vertices(ring, 64)
  put(ring, parent, cx - d / 2, cy - d / 2, d, d)
  local inner = d - 6
  local face = gui.new_pie_node(vmath.vector3(), vmath.vector3(inner, inner, 0))
  gui.set_texture(face, "presence")
  gui.play_flipbook(face, "avatar-" .. (KINDS[kind] and kind or "bunny"))
  gui.set_size_mode(face, gui.SIZE_MODE_MANUAL)
  gui.set_size(face, vmath.vector3(inner, inner, 0))
  gui.set_perimeter_vertices(face, 64)
  put(face, parent, cx - inner / 2, cy - inner / 2, inner, inner)
  return ring
end

-- A badge picture: "house" (the UI kit's), "rps" (lua's composed rock, paper and scissors), "timer".
function M.badge(parent, name, cx, cy, h)
  if name == "rps" then return M.pic(parent, "presence", "rps", cx - h / 2, cy - h / 2, h, h) end
  return M.kit(parent, name == "house" and "i_home" or name == "timer" and "i_timer" or name, cx, cy, h)
end

-- A round button of `color` with a white `icon` (x | tick) or a picture badge (house | rps) on it.
function M.disc(parent, color, icon, cx, cy, d)
  local n = M.kit(parent, BUTTONS[color] or BUTTONS.pink, cx, cy + d * 0.06, d * 1.12)
  local face = cy - d * 0.04
  if ICONS[icon] then M.kit(parent, ICONS[icon], cx, face, d * 0.42)
  elseif icon then M.badge(parent, icon, cx, face, d * 0.66) end
  return n
end

-- The root and body the notice, the player card and the rps panel share ---------------------------------

function M.new()
  local n = { root = gui.new_box_node(vmath.vector3(), vmath.vector3(0, 0, 0)) }
  gui.set_color(n.root, vmath.vector4(1, 1, 1, 1))
  gui.set_enabled(n.root, false)
  return n
end

-- Deletes what is drawn and hides the root.
function M.clear(n)
  if n.body then gui.delete_node(n.body) end
  n.body = nil
  gui.set_enabled(n.root, false)
end

-- A fresh empty body in place of the last one.
function M.body(n)
  if n.body then gui.delete_node(n.body) end
  n.body = gui.new_box_node(vmath.vector3(), vmath.vector3(0, 0, 0))
  gui.set_color(n.body, vmath.vector4(1, 1, 1, 1)) -- a zero-size box draws nothing; its alpha is inherited
  gui.set_parent(n.body, n.root)
  gui.set_inherit_alpha(n.body, true)
  return n.body
end

-- Puts the root at CSS (x, y) with its content `unit` GUI units per CSS px.
function M.put_root(n, S, x, y, unit, alpha)
  gui.set_position(n.root, vmath.vector3(S.left + x * S.css, S.top - y * S.css, 0))
  gui.set_scale(n.root, vmath.vector3(unit, unit, 1))
  gui.set_alpha(n.root, alpha)
end

-- A press in GUI units, in the root's own CSS px.
function M.to_local(n, unit, gx, gy)
  local p = gui.get_position(n.root)
  return (gx - p.x) / unit, (p.y - gy) / unit
end

function M.within(lx, ly, r, grow)
  return lx >= r.x - grow and lx <= r.x + r.w + grow and ly >= r.y - grow and ly <= r.y + r.h + grow
end

-- The notice --------------------------------------------------------------------------------------------

function M.shown(n) return n.spec and n.spec.id end

function M.hide(n)
  M.clear(n)
  n.spec, n.hits = nil, nil
end

-- Builds the card at full size (W x H CSS px from lua/ask.lua).
local function build(n, spec)
  local W = Ask.NOTICE_W
  local body = M.body(n)
  n.hits = {}
  local plain = #(spec.buttons or {}) == 0
  local title_w = W - 108 - 22
  local lines = M.lines("body", 20, spec.title, title_w)
  local H = plain and math.max(96, 30 + lines * 25 + 30) or Ask.NOTICE_H
  n.h = H
  M.card(body, W, H)
  local py = plain and H / 2 or 55
  M.portrait(body, spec.portrait, 57, py, 74)
  if spec.badge then M.badge(body, spec.badge, 87, py + 28, 30) end
  local ty = plain and H / 2 - (lines - 1) * 12.5 or (lines == 1 and 55 or 42)
  M.text(body, "body", 20, M.PLUM, spec.title, 108, ty, gui.PIVOT_W, title_w, 25)
  if plain then return end
  M.dashes(body, 20, 106, W - 40)
  -- Buttons right-aligned, each a disc and its label.
  local right, cy, d = W - 22, 146, 48
  for i = #spec.buttons, 1, -1 do
    local b = spec.buttons[i]
    local lw = M.text_width("body", 17, b.label)
    local lx = right - lw
    local dx = lx - 10 - d / 2
    M.disc(body, b.color, b.icon, dx, cy, d)
    M.text(body, "body", 17, b.color == "green" and M.GREEN or M.PLUM, b.label, lx, cy, gui.PIVOT_W)
    n.hits[#n.hits + 1] = { id = b.id, x = dx - d / 2 - 4, y = cy - 26, w = right - dx + d / 2 + 8, h = 52 }
    right = dx - d / 2 - 24
  end
end

function M.show(n, spec, clock)
  M.hide(n)
  n.spec, n.at = spec, clock
  build(n, spec)
  gui.set_enabled(n.root, true)
end

local function pop(t)
  if t < 0.12 then return t / 0.12, 0.9 + 0.1 * t / 0.12 end
  return 1, 1
end

function M.update(n, clock, top)
  if not n.spec then return end
  if n.spec.seconds and clock - n.at >= n.spec.seconds then
    local done = n.spec.on_timeout
    M.hide(n)
    if done then done() end
    return
  end
  local S = Screen.ui_live()
  local W, Hh = S.css_w or 390, S.css_h or 844
  local k = Ask.scale(W, Hh)
  local fit = math.min(k, (W - 2 * Ask.MARGIN) / Ask.NOTICE_W)
  local place = Ask.notice_place(W, Hh, fit, top)
  local a, s = pop(clock - n.at)
  n.k, n.S, n.place = fit, S, place
  M.put_root(n, S, place.x + place.w * (1 - s) / 2, place.y, S.css * fit * s, a)
  if n.logged ~= n.at and html5 then
    n.logged = n.at
    html5.run(("console.log('TM_NOTICE at %.1f %.1f %.1f %.3f')"):format(place.x, place.y, place.w, fit))
  end
end

-- A press in GUI units: a button answers; anywhere else on the card is just the card's.
function M.press(n, gx, gy)
  if not n.spec or not n.place then return false end
  local lx, ly = M.to_local(n, n.S.css * n.k, gx, gy)
  -- Buttons keep a 44 CSS px target even when the card is drawn small.
  local grow = math.max(0, (44 / n.k - 52) / 2)
  for _, h in ipairs(n.hits or {}) do
    if M.within(lx, ly, h, grow) then
      local spec = n.spec
      M.hide(n)
      if spec.on_press then spec.on_press(h.id) end
      return true
    end
  end
  return lx >= 0 and lx <= Ask.NOTICE_W and ly >= 0 and ly <= (n.h or Ask.NOTICE_H)
end

return M

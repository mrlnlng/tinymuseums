-- The app's one set of buttons, icons, panels and arrows: the dobo_ui Cozy UI Pack (see lua/dobo_art.lua and
-- tools/build-dobo-art.py). A GUI that uses this declares `textures { name: "dobo" texture: "/assets/dobo/dobo.atlas" }`.
-- x, y, w, h are css px in the owner's screen layout `s` (top-left origin), like main/paint/ui.lua.
-- Labels stay in the fonts `ui` (buttons, headings) and `body` (Sniglet): the pack's own lettering is never used.
local UI = require "main.paint.ui"
local Art = require "lua.dobo_art"

local M = {}
M.TEXTURE = "dobo"
M.ICONS = "doboicons"      -- the outline glyph set (names "i_<name>"); a .gui that draws glyphs declares this texture as well
local SCALE = Art.SCALE
M.INK = 0x502d27           -- the pack's outline brown, for text on cream/wood
M.CREAM = 0xfffeeb
-- The ribbon face ends above its tails. Centre headings on the face.
M.RIBBON_CENTER = 0.34

-- Shape carries meaning as well as colour: plain pills for calm notes and running counts, the pointed tag for wins
-- (something finished or earned), the puffy soft bar for gentle cautions, and the squarer sign for errors.
local NOTICE = {
  info = "btn_pill_cream", progress = "btn_pill_blue",
  success = "btn_hex_lime", reward = "btn_hex_yellow",
  warning = "btn_soft_yellow", error = "btn_rect_red",
}

function M.notice_art(kind)
  return NOTICE[kind] or NOTICE.info
end

function M.notice(node, kind, w, h, css)
  return M.skin(node, M.notice_art(kind), w, h, css, true)
end

-- Skin an existing box without changing its position, pivot or parent.
-- Width and height are CSS pixels; css converts them to the caller's GUI space.
function M.skin(n, name, w, h, css, keep_height)
  local a = Art.art[name] or Art.icons[name]
  gui.set_size_mode(n, gui.SIZE_MODE_MANUAL)
  gui.set_texture(n, Art.icons[name] and M.ICONS or M.TEXTURE)
  gui.play_flipbook(n, name)
  local k = css
  if a.slice then
    local l, t, r, b = unpack(a.slice)
    k = css / SCALE
    if keep_height then
      t, b, k = 0, 0, h * css / a.th
    end
    if l + r > 0 then k = math.min(k, w * css / (l + r)) end
    if t + b > 0 then k = math.min(k, h * css / (t + b)) end
    gui.set_slice9(n, vmath.vector4(l, t, r, b))
  else
    gui.set_slice9(n, vmath.vector4())
  end
  gui.set_size(n, vmath.vector3(w * css / k, h * css / k, 0))
  gui.set_scale(n, vmath.vector3(k, k, 1))
  gui.set_color(n, vmath.vector4(1, 1, 1, 1))
  return n
end

-- A picture stretched to (w, h); `color` (0xRRGGBB) tints it, nil keeps it as drawn.
function M.image(s, root, name, x, y, w, h, color, alpha)
  local n = UI.box(s, root, x, y, w, h, color or 0xffffff)
  gui.set_texture(n, Art.icons[name] and M.ICONS or M.TEXTURE)
  gui.play_flipbook(n, name)
  if alpha then gui.set_color(n, UI.rgb(color or 0xffffff, alpha)) end
  return n
end

-- An image at its natural logical size, top-left at (x, y); `k` scales it. Returns node, w, h.
function M.sprite(s, root, name, x, y, k, color)
  local a = Art.art[name]
  k = k or 1
  return M.image(s, root, name, x, y, a.w * k, a.h * k, color), a.w * k, a.h * k
end

-- Same, centred on (cx, cy).
function M.at(s, root, name, cx, cy, k, color)
  local a = Art.art[name]
  k = k or 1
  return M.image(s, root, name, cx - a.w * k / 2, cy - a.h * k / 2, a.w * k, a.h * k, color)
end

-- A panel/container (box_wood, box_grey, box_cream, box_blue, card_red, card_wood, plank, hotbar): 9-slice, the painted
-- corners keep their size.
function M.panel(s, root, name, x, y, w, h, color)
  local a = Art.art[name]
  local n = M.image(s, root, name, x, y, w, h, color)
  gui.set_slice9(n, vmath.vector4(a.slice[1], a.slice[2], a.slice[3], a.slice[4]))
  gui.set_size(n, vmath.vector3(w * s.css * SCALE, h * s.css * SCALE, 0))
  gui.set_scale(n, vmath.vector3(1 / SCALE, 1 / SCALE, 1))
  return n
end

-- A pill / rect button of `kind` = "pill" or "rect" in `color` = cream | wood | red | green | pink, stretched to w x h.
-- The art is drawn at its natural height and the whole node scaled to fit, so the rounded ends stay round.
-- Returns node and the face rect {x, y, w, h} (inside the painted lip) where a label belongs.
function M.button(s, root, kind, color, x, y, w, h)
  local name = "btn_" .. kind .. "_" .. color
  local a = Art.art[name]
  local n = UI.box(s, root, x, y, w, h, 0xffffff)
  M.skin(n, name, w, h, s.css, true)
  local top, bottom = a.face[1] * h, a.face[2] * h
  return n, { x = x, y = y + top, w = w, h = h - top - bottom }
end

-- A round or square icon button ("round" | "square") of `color` and diameter d, centred on (cx, cy); returns node, face rect.
function M.disc(s, root, shape, color, cx, cy, d)
  local name = "btn_" .. shape .. "_" .. color
  local a = Art.art[name]
  local k = d / (a.th / SCALE)
  local w, h = a.w * k, a.h * k
  local n = M.image(s, root, name, cx - w / 2, cy - h / 2, w, h)
  local top, bottom = a.face[1] * h, a.face[2] * h
  return n, { x = cx - w / 2, y = cy - h / 2 + top, w = w, h = h - top - bottom }
end

-- A glyph from the icon set (plus, close, heart, heart_dark, bolt) of height `size`, centred on (cx, cy);
-- ring = true uses the dark-rimmed variant that reads on cream.
function M.icon(s, root, name, cx, cy, size, ring)
  local a = Art.art[(ring and "iconr_" or "icon_") .. name]
  local k = size / a.h
  return M.image(s, root, (ring and "iconr_" or "icon_") .. name, cx - a.w * k / 2, cy - a.h * k / 2, a.w * k, a.h * k)
end

-- A glyph from the outline icon set by name (see lua/dobo_art.lua `icons`: home, gear, mail, heart, pencil, star, ...), height `size`,
-- centred on (cx, cy). Needs the `doboicons` texture in the .gui.
function M.glyph(s, root, name, cx, cy, size)
  local a = Art.icons["i_" .. name]
  local k = size / a.h
  return M.image(s, root, "i_" .. name, cx - a.w * k / 2, cy - a.h * k / 2, a.w * k, a.h * k)
end

-- A horizontally stretched strip (label_*, header_*, tab_long_*/tab_short_*, bar_*, bar_bg, separator): the ends keep their
-- painted size, the whole thing scaled to height h. Returns node.
function M.strip(s, root, name, x, y, w, h)
  local n = UI.box(s, root, x, y, w, h, 0xffffff)
  return M.skin(n, name, w, h, s.css, true)
end

-- dir = left | right | up | down, tone = wood | cream; k scales the natural size.
function M.arrow(s, root, dir, tone, cx, cy, k)
  return M.at(s, root, "arrow_" .. dir .. "_" .. (tone or "wood"), cx, cy, k)
end

-- state = "on" | "x" | "off"; size = box edge in css px.
function M.check(s, root, state, x, y, size)
  local name = state == "on" and "check_on" or state == "x" and "check_x" or "check_off"
  local a = Art.art[name]
  return M.image(s, root, name, x, y, size * a.w / a.h, size)
end

-- An inventory slot (selected = the lit one) of edge `size`.
function M.slot(s, root, x, y, size, selected)
  local name = selected and "slotsel_wood" or "slot_wood"
  local a = Art.art[name]
  return M.image(s, root, name, x, y, size * a.w / a.h, size)
end

-- Button with a centred label: the owner's hit list (owner.buttons) gets { node, action, label, x, y, w, h }, like UI.button.
-- opts: color (default "pink" for primary, else "cream"), kind ("pill" default), size (font px, default 16), text (label colour).
function M.text_button(owner, root, value, x, y, w, h, action, opts)
  opts = opts or {}
  local s = owner.screen
  local color = opts.color or (opts.primary and "pink" or "cream")
  local n, face = M.button(s, root, opts.kind or "rect", color, x, y, w, h)
  local size = opts.size or 16
  UI.label(s, root, value, face.x, face.y + (face.h - size) / 2 - 3, face.w, size, {
    center = true, heading = true, color = opts.text or (color == "red" and 0x321916 or M.INK),
  })
  if action then owner.buttons[#owner.buttons + 1] = { node = n, action = action, label = value, x = x, y = y, w = w, h = h } end
  return n
end

return M

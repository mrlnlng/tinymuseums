-- A sticky note's nodes (StickyNote.tsx, museum.css .sticky-note*): border, paper, the curled foot, the
-- message (clipped) and the name, in CSS px. Shared by the board (guestboard.gui_script) and its notes
-- pinned on the hall's board (guestboard_pins.gui_script); their .gui files name the fonts "note" and
-- "note-bold" and the texture "economy".
local G = require "lua.guestboard"

local M = {}
local FONT = 32 -- every .font here is 32 px
local function rgb(hex, a) return vmath.vector4(math.floor(hex / 65536) / 255, math.floor(hex / 256) % 256 / 255, hex % 256 / 255, a or 1) end

function M.box(parent, texture, anim)
  local n = gui.new_box_node(vmath.vector3(), vmath.vector3(0, 0, 0))
  gui.set_pivot(n, gui.PIVOT_NW)
  if texture then gui.set_texture(n, texture); if anim then gui.play_flipbook(n, anim) end end
  if parent then gui.set_parent(n, parent); gui.set_inherit_alpha(n, true) end
  return n
end

function M.text(parent, font, color, pivot)
  local n = gui.new_text_node(vmath.vector3(), "")
  gui.set_font(n, font)
  gui.set_color(n, rgb(color))
  gui.set_pivot(n, pivot or gui.PIVOT_N)
  gui.set_line_break(n, true)
  if parent then gui.set_parent(n, parent); gui.set_inherit_alpha(n, true) end
  return n
end

function M.width_of(n, s, px)
  return resource.get_text_metrics(gui.get_font_resource(gui.get_font(n)), s).width * px / FONT
end

-- A rect in CSS px (y down, absolute) on a NW node; under a parent, (ox, oy) is the parent's GUI position.
function M.put(H, n, r, ox, oy)
  if ox then gui.set_position(n, vmath.vector3(r.x - ox, H - r.y - oy, 0))
  else gui.set_position(n, vmath.vector3(r.x, H - r.y, 0)) end
  gui.set_size(n, vmath.vector3(r.w, r.h, 0))
end

-- Text at px wrapping in w (CSS px), its anchor at (x, y) relative to its parent (GUI y up).
function M.put_text(n, x, y, w, px, s, leading)
  local k = px / FONT
  gui.set_scale(n, vmath.vector3(k, k, 1))
  gui.set_size(n, vmath.vector3(w / k, 4000, 0))
  gui.set_position(n, vmath.vector3(x, y, 0))
  if leading then gui.set_leading(n, leading) end
  if s then gui.set_text(n, s) end
end

-- StickyNote.tsx: border, paper, the curled foot, the message (clipped) and the name.
function M.new(parent)
  local n = { root = M.box(parent) }
  n.edge = M.box(n.root)
  n.curl = M.box(n.root, "economy", "curl")
  n.paper = M.box(n.root)
  n.clip = M.box(n.paper)
  gui.set_clipping_mode(n.clip, gui.CLIPPING_MODE_STENCIL)
  gui.set_clipping_visible(n.clip, false)
  n.message = M.text(n.clip, "note", 0x000000, gui.PIVOT_NW)
  n.name = M.text(n.paper, "note-bold", 0x6e5a70, gui.PIVOT_NW)
  gui.set_line_break(n.name, false)
  return n
end

-- A note in rect r (CSS px, absolute). note: { message, name, color }; placeholder: the compose screen's
-- empty fields (opacity 0.4). hide_text: the page's own fields draw the text instead.
function M.show(H, stage_w, n, r, note, opts)
  opts = opts or {}
  local length = G.message_length(note.message or "")
  local L = G.note(r, stage_w, length)
  gui.set_enabled(n.root, true)
  M.put(H, n.root, { x = r.x, y = r.y, w = 0, h = 0 })
  local ox, oy = r.x, H - r.y
  M.put(H, n.edge, r, ox, oy)
  gui.set_color(n.edge, rgb(G.EDGE[note.color] or G.EDGE.pink))
  M.put(H, n.curl, L.curl, ox, oy)
  M.put(H, n.paper, L.paper, ox, oy)
  gui.set_color(n.paper, rgb(G.PAPER[note.color] or G.PAPER.pink))
  local px, py = L.paper.x, H - L.paper.y
  local m = L.message
  M.put(H, n.clip, m, px, py)
  local msg_px, name_px = L.message_font, L.name_font
  if opts.fields then msg_px, name_px = math.max(16, msg_px), math.max(16, name_px) end -- .sticky-note-field: max(16px, 1em)
  local message, name = note.message or "", note.name or ""
  local faded = {}
  if opts.fields and message == "" then message, faded.message = "Write your note…", true end
  if opts.fields and name == "" then name, faded.name = "Your name", true end
  if opts.caret == "message" then message = (faded.message and "" or message) .. "|" faded.message = false end
  if opts.caret == "name" then name = (faded.name and "" or name) .. "|" faded.name = false end
  M.put_text(n.message, 0, 0, m.w, msg_px, message, 1.355 / 1.362) -- line-height 1.355; Noto's own line is 1.362 em
  gui.set_color(n.message, rgb(0x000000, faded.message and 0.4 or 1))
  local nm = L.name
  gui.set_text(n.name, G.ellipsis(name, nm.w, function(s) return M.width_of(n.name, s, name_px) end))
  -- Its line box (1.2) sits on the bottom edge; Noto's own line is 1.362 em, so the glyphs start above it.
  local top = nm.y + nm.h - 1.2 * name_px - 0.081 * name_px
  M.put_text(n.name, nm.x - L.paper.x, -(top - L.paper.y), nm.w, name_px)
  gui.set_color(n.name, rgb(0x6e5a70, faded.name and 0.4 or 1))
  gui.set_enabled(n.message, not opts.hide_text)
  gui.set_enabled(n.name, not opts.hide_text)
end

function M.hide(n) gui.set_enabled(n.root, false) end

-- A pink pill button with its label (.guestboard-button); disabled is the web's filter, baked.

return M

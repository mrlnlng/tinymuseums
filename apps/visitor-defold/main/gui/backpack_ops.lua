-- Turns lua/backpack.lua draw ops into GUI nodes (called from main/gui/backpack.gui_script). Ops are
-- CSS px with y down on a W x H screen; "scroll" ops hang under a stencil clip and a scroll node.
local M = {}

local FONT_PX = { title = 48, body = 32, ui = 32 }
local PIVOT = { w = gui.PIVOT_W, e = gui.PIVOT_E, c = gui.PIVOT_CENTER, nw = gui.PIVOT_NW, ne = gui.PIVOT_NE, n = gui.PIVOT_N }
M.FONT_PX = FONT_PX

local function v4(c) return c and vmath.vector4(c[1], c[2], c[3], c[4] or 1) or vmath.vector4(1, 1, 1, 1) end

function M.measure(font, s, px, wrap)
  local k = px / FONT_PX[font]
  local res = gui.get_font_resource(hash(font))
  if wrap then
    local m = resource.get_text_metrics(res, s, { width = wrap / k, line_break = true })
    return m.width * k, m.height * k
  end
  local m = resource.get_text_metrics(res, s)
  return m.width * k, m.height * k
end

function M.canvas(W, H, scale, left, bottom)
  return { W = W, H = H, scale = scale or 1, left = left or 0, bottom = bottom or 0, nodes = {} }
end

local function track(cv, n) cv.nodes[#cv.nodes + 1] = n; return n end

function M.clear(cv)
  for _, n in ipairs(cv.nodes) do gui.delete_node(n) end
  cv.nodes, cv.scroll, cv.scroll_base = {}, nil, nil
end

local function pos(cv, r, parent_y)
  local s = cv.scale
  local ox = parent_y and 0 or cv.left
  local oy = parent_y and 0 or cv.bottom
  return vmath.vector3(ox + (r.x + r.w / 2) * s, oy + ((parent_y or cv.H) - (r.y + r.h / 2)) * s, 0)
end

local function box(cv, op, parent, py)
  local s, r, radius = cv.scale, op.r, op.radius or 0
  local n
  if op.round and radius > 0.5 then
    local k = math.max(0.02, math.min(radius, r.w / 2, r.h / 2) * s) / 48
    n = gui.new_box_node(pos(cv, r, py), vmath.vector3(math.max(96, r.w * s / k), math.max(96, r.h * s / k), 0))
    gui.set_texture(n, "backpack"); gui.play_flipbook(n, "round")
    gui.set_slice9(n, vmath.vector4(48, 48, 48, 48))
    gui.set_scale(n, vmath.vector3(k, k, 1))
  else
    n = gui.new_box_node(pos(cv, r, py), vmath.vector3(r.w * s, r.h * s, 0))
    gui.set_texture(n, "backpack"); gui.play_flipbook(n, "white")
  end
  gui.set_color(n, v4(op.color))
  if op.rotation then gui.set_rotation(n, vmath.vector3(0, 0, op.rotation)) end
  if parent then gui.set_parent(n, parent) end
  return track(cv, n)
end

local function image(cv, op, parent, py)
  local s, r = cv.scale, op.r
  local n = gui.new_box_node(pos(cv, r, py), vmath.vector3(r.w * s, r.h * s, 0))
  gui.set_texture(n, op.texture)
  gui.play_flipbook(n, op.anim)
  if op.rotation then gui.set_rotation(n, vmath.vector3(0, 0, op.rotation)) end
  gui.set_color(n, v4(op.color))
  if parent then gui.set_parent(n, parent) end
  return track(cv, n)
end

local function text(cv, op, parent, py)
  local s = cv.scale
  local ox, oy = py and 0 or cv.left, py and 0 or cv.bottom
  local n = gui.new_text_node(vmath.vector3(ox + op.x * s, oy + ((py or cv.H) - op.y) * s, 0), op.s)
  gui.set_font(n, op.font)
  local k = op.px / FONT_PX[op.font]
  gui.set_scale(n, vmath.vector3(k * s, k * s, 1))
  gui.set_pivot(n, PIVOT[op.pivot] or gui.PIVOT_W)
  gui.set_color(n, v4(op.color))
  if op.wrap then
    gui.set_line_break(n, true)
    gui.set_size(n, vmath.vector3(op.wrap / k, 400, 0))
  end
  if parent then gui.set_parent(n, parent) end
  track(cv, n)
  if op.underline then
    local w = M.measure(op.font, op.s, op.px)
    local x0 = op.pivot == "c" and op.x - w / 2 or op.pivot == "e" and op.x - w or op.x
    local top = (op.pivot == "nw" or op.pivot == "ne" or op.pivot == "n") and op.y or op.y - op.px * 0.6
    box(cv, { r = { x = x0, y = top + op.px * 0.95, w = w, h = 1.5 }, color = op.color, radius = 0.75 }, parent, py)
  end
  return n
end

function M.paint(cv, L)
  M.clear(cv)
  local s = cv.scale
  local scroll_node
  for _, op in ipairs(L.ops) do
    local parent
    local scroll_local = op.layer == "scroll" and L.clip ~= nil
    if scroll_local then
      if not scroll_node then
        local c = L.clip
        local clip_node = track(cv, gui.new_box_node(pos(cv, c), vmath.vector3(c.w * s, c.h * s, 0)))
        gui.set_clipping_mode(clip_node, gui.CLIPPING_MODE_STENCIL)
        gui.set_clipping_visible(clip_node, false)
        gui.set_texture(clip_node, "backpack"); gui.play_flipbook(clip_node, "white")
        scroll_node = track(cv, gui.new_box_node(vmath.vector3(-(c.x + c.w / 2) * s, -(cv.H - (c.y + c.h / 2)) * s, 0), vmath.vector3(0, 0, 0)))
        gui.set_parent(scroll_node, clip_node)
      end
      parent = scroll_node
    end
    local local_y = scroll_local and cv.H or nil
    if op.k == "box" then box(cv, op, parent, local_y)
    elseif op.k == "image" then image(cv, op, parent, local_y)
    elseif op.k == "text" then text(cv, op, parent, local_y) end
  end
  cv.scroll = scroll_node
  cv.scroll_base = scroll_node and gui.get_position(scroll_node)
  return scroll_node
end

function M.set_scroll(cv, y)
  if cv.scroll then gui.set_position(cv.scroll, cv.scroll_base + vmath.vector3(0, y * cv.scale, 0)) end
end

return M

-- Turns draw ops (lua/pondpanels.lua, lua/backpack.lua, the Studio) into GUI nodes (call from a gui_script).
-- Ops are CSS px with y down on a W x H screen; "scroll" ops go under a stencil clip and a scroll node the caller moves.
local Dobo = require "main.ui_kit.dobo"
local M = {}
local Art = require "lua.pondart"

local FONT_PX = { title = 48, body = 32, ui = 32, sniglet = 32 }
local PIVOT = { w = gui.PIVOT_W, e = gui.PIVOT_E, c = gui.PIVOT_CENTER, nw = gui.PIVOT_NW, ne = gui.PIVOT_NE, n = gui.PIVOT_N }
M.FONT_PX = FONT_PX

local function v4(c) return c and vmath.vector4(c[1], c[2], c[3], c[4] or 1) or vmath.vector4(1, 1, 1, 1) end

-- The measure function the layout needs: width and wrapped height in CSS px.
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

-- A canvas: nodes made for one paint, deleted on the next. W,H and every layout rect are the web's CSS
-- pixels; scale is Screen's design units per CSS pixel, applied once here so the card keeps its CSS size.
function M.canvas(W, H, scale, left, bottom)
  return { W = W, H = H, scale = scale or 1, left = left or 0, bottom = bottom or 0, nodes = {}, natural = {} }
end

local function track(cv, n) cv.nodes[#cv.nodes + 1] = n; return n end

function M.clear(cv)
  for _, n in ipairs(cv.nodes) do gui.delete_node(n) end
  cv.nodes, cv.clip, cv.scroll, cv.groups = {}, nil, nil, nil
end

local function pos(cv, r, parent_y)
  local s = cv.scale
  -- Scroll children hang from a zero-sized node already moved to the screen's origin, so they keep
  -- screen-local design coordinates; root nodes add the fit's left/bottom offset.
  local ox = parent_y and 0 or cv.left
  local oy = parent_y and 0 or cv.bottom
  return vmath.vector3(ox + (r.x + r.w / 2) * s, oy + ((parent_y or cv.H) - (r.y + r.h / 2)) * s, 0)
end

-- A rounded box: the 3x "round" image (corner 48 px) slice-9'd and scaled to the radius.
local function box(cv, op, parent, py)
  local s = cv.scale
  local r, radius = op.r, op.radius or 0
  local n
  local texture = cv.texture or "fish"
  if radius > 0.5 then
    local k = math.max(0.02, math.min(radius, r.w / 2, r.h / 2) * s) / 48
    n = gui.new_box_node(pos(cv, r, py), vmath.vector3(math.max(96, r.w * s / k), math.max(96, r.h * s / k), 0))
    gui.set_texture(n, texture); gui.play_flipbook(n, "round")
    gui.set_slice9(n, vmath.vector4(48, 48, 48, 48))
    gui.set_scale(n, vmath.vector3(k, k, 1))
  else
    n = gui.new_box_node(pos(cv, r, py), vmath.vector3(r.w * s, r.h * s, 0))
    gui.set_texture(n, texture); gui.play_flipbook(n, "white")
  end
  gui.set_color(n, v4(op.color))
  if parent then gui.set_parent(n, parent) end
  return track(cv, n)
end

local function image(cv, op, parent, py)
  local s = cv.scale
  local r = op.r
  local n = gui.new_box_node(pos(cv, r, py), vmath.vector3(r.w * s, r.h * s, 0))
  gui.set_texture(n, op.texture)
  gui.play_flipbook(n, op.anim)
  if op.texture == Dobo.TEXTURE then
    Dobo.skin(n, op.anim, r.w, r.h, s, op.anim:match("^btn_") ~= nil or op.anim == "notice_pill")
  elseif op.slice then
    -- Slice borders in the image's pixels; the image is drawn at half scale (baked at 2x), times the
    -- screen's CSS scale.
    gui.set_slice9(n, vmath.vector4(op.slice[1], op.slice[2], op.slice[3], op.slice[4]))
    -- The art is baked at op.art_scale device pixels per CSS px (2 for the panel cards, 3 for the
    -- sheets' soft card shadow); draw it at that scale and let the slice borders keep their CSS size.
    local k = op.art_scale or 2
    gui.set_size(n, vmath.vector3(r.w * k, r.h * k, 0))
    gui.set_scale(n, vmath.vector3((1 / k) * s, (1 / k) * s, 1))
  elseif op.fit then
    if Art.SIZES[op.anim] then
      local w, h = Art.fit(op.anim, r.w, r.h)
      gui.set_size(n, vmath.vector3(w * s, h * s, 0))
    else
      local key = op.texture .. "/" .. op.anim
      local nat = cv.natural[key]
      if not nat then
        gui.set_size_mode(n, gui.SIZE_MODE_AUTO)
        nat = gui.get_size(n)
        cv.natural[key] = nat
        gui.set_size_mode(n, gui.SIZE_MODE_MANUAL)
      end
      local k = math.min(r.w / math.max(1, nat.x), r.h / math.max(1, nat.y))
      gui.set_size(n, vmath.vector3(nat.x * k * s, nat.y * k * s, 0))
    end
  end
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
  -- A canvas painting over a blurred backdrop keeps its words crisp: the font's own material is tagged
  -- "gui" (drawn into the blur target), so the sheet passes a "gui_front" text material (panels.gui).
  if cv.text_material then gui.set_material(n, cv.text_material) end
  local k = op.px / FONT_PX[op.font]
  gui.set_scale(n, vmath.vector3(k * s, k * s, 1))
  gui.set_pivot(n, PIVOT[op.pivot] or gui.PIVOT_W)
  gui.set_color(n, v4(op.color))
  if op.wrap then
    gui.set_line_break(n, true)
    gui.set_size(n, vmath.vector3(op.wrap / k, 400, 0))
  end
  -- A card that measures its own line boxes (the paged NPC cards) forces the same leading the box was
  -- laid out with, as the sheets' help card does.
  if op.leading then
    local metrics = resource.get_text_metrics(gui.get_font_resource(hash(op.font)), "Ag")
    gui.set_leading(n, op.leading * FONT_PX[op.font] / (metrics.max_ascent + metrics.max_descent))
  end
  if parent then gui.set_parent(n, parent) end
  track(cv, n)
  op.node = n
  if op.underline then
    local w = M.measure(op.font, op.s, op.px)
    local x0 = op.pivot == "c" and op.x - w / 2 or op.pivot == "e" and op.x - w or op.x
    -- The op's y is the text's anchor, not its top: NW/NE/N anchor at the top, W/E/C at the middle.
    -- A CSS underline sits just below the baseline, not through the x-height (P2-15).
    local top = (op.pivot == "nw" or op.pivot == "ne" or op.pivot == "n") and op.y or op.y - op.px * 0.6
    box(cv, { r = { x = x0, y = top + op.px * 0.95, w = w, h = 1.5 }, color = op.color }, parent, py)
  end
  return n
end

-- Paints a layout (ops, clip) afresh; the scroll node is returned for the caller to move.
function M.paint(cv, L)
  M.clear(cv)
  local s = cv.scale
  local scroll_node
  for _, op in ipairs(L.ops) do
    local parent
    local scroll_local = op.layer == "scroll" and L.clip ~= nil
    if scroll_local then
      if not scroll_node then
        -- Made at the first scrolled op: root nodes draw in creation order, so the card behind comes first.
        local c = L.clip
        local clip_node = track(cv, gui.new_box_node(pos(cv, c), vmath.vector3(c.w * s, c.h * s, 0)))
        gui.set_clipping_mode(clip_node, gui.CLIPPING_MODE_STENCIL)
        gui.set_clipping_visible(clip_node, false)
        gui.set_texture(clip_node, "fish"); gui.play_flipbook(clip_node, "white")
        -- An empty box (size 0 draws nothing) at the screen's origin, so its children keep screen positions.
        scroll_node = track(cv, gui.new_box_node(vmath.vector3(-(c.x + c.w / 2) * s, -(cv.H - (c.y + c.h / 2)) * s, 0), vmath.vector3(0, 0, 0)))
        gui.set_parent(scroll_node, clip_node)
      end
      parent = scroll_node
    end
    -- A turned group: a holder at its centre (screen coordinates, as the scroll node keeps them), turned;
    -- its ops' nodes are hung from it at their place relative to that centre.
    local g, at = op.group, nil
    if g then
      cv.groups = cv.groups or {}
      local holder = cv.groups[g.id]
      -- A group inside the scroll node speaks the same screen-local coordinates as its siblings (no
      -- left/bottom offset); a root group keeps the canvas offsets. The old absolute position put every
      -- turned bounty card far outside the board's clip (the blank bounties panel).
      local scrolled = parent == scroll_node
      local cx = scrolled and g.cx * s or cv.left + g.cx * s
      local cy = scrolled and (cv.H - g.cy) * s or cv.bottom + (cv.H - g.cy) * s
      at = vmath.vector3(cx, cy, 0)
      if not holder then
        holder = track(cv, gui.new_box_node(at, vmath.vector3(0, 0, 0)))
        gui.set_rotation(holder, vmath.vector3(0, 0, -g.rot))
        if parent then gui.set_parent(holder, parent) end
        cv.groups[g.id] = holder
      end
      parent = holder
    end
    local n
    -- Scroll children hang from the origin node and keep screen-local coordinates; root and group
    -- children are absolute (a group's holder subtracts its own centre afterwards).
    local local_y = scroll_local and cv.H or nil
    if op.k == "box" then n = box(cv, op, parent, local_y)
    elseif op.k == "image" then n = image(cv, op, parent, local_y)
    elseif op.k == "text" then n = text(cv, op, parent, local_y) end
    if n and at then gui.set_position(n, gui.get_position(n) - at) end
  end
  cv.scroll = scroll_node
  cv.scroll_base = scroll_node and gui.get_position(scroll_node)
  return scroll_node
end

function M.set_scroll(cv, y)
  if cv.scroll then gui.set_position(cv.scroll, cv.scroll_base + vmath.vector3(0, y * cv.scale, 0)) end
end

return M

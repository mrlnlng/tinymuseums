-- main/gui/museum_map.gui_script outside the engine, for test/museum_map_card_test.lua: gui nodes as plain tables, a screen
-- of w x h CSS px at one design unit each, and what the card posts, enters and logs kept in lists.
local V = {}
V.__index = V
local function vec(x, y, z, w) return setmetatable({ x = x or 0, y = y or 0, z = z or 0, w = w or 0 }, V) end
V.__add = function(a, b) return vec(a.x + b.x, a.y + b.y, a.z + b.z, a.w + b.w) end
V.__sub = function(a, b) return vec(a.x - b.x, a.y - b.y, a.z - b.z, a.w - b.w) end
V.__mul = function(a, k) return vec(a.x * k, a.y * k, a.z * k, a.w * k) end

return function(w, h, session, view, measure)
  local out = { posts = {}, entered = {}, lines = {}, nodes = {} }
  local gui = { PIVOT_CENTER = "c", PIVOT_W = "w", PIVOT_E = "e", PIVOT_NW = "nw", PIVOT_S = "s", CLIPPING_MODE_STENCIL = "stencil", SIZE_MODE_MANUAL = 1 }
  local function node(kind, pos, size, text)
    local n = { kind = kind, pos = pos, size = size, text = text, scale = vec(1, 1, 1), color = vec(1, 1, 1, 1), pivot = "c", on = true }
    out.nodes[#out.nodes + 1] = n
    return n
  end
  function gui.new_box_node(p, s) return node("box", p, s) end
  function gui.new_pie_node(p, s) return node("pie", p, s) end
  function gui.new_text_node(p, t) return node("text", p, vec(), t) end
  for name, key in pairs { position = "pos", size = "size", scale = "scale", color = "color", pivot = "pivot", text = "text", font = "font",
    texture = "texture", parent = "parent", enabled = "on", clipping_mode = "clip" } do
    gui["set_" .. name] = function(n, v) assert(v ~= nil or key == "parent", name); n[key] = v end
  end
  for _, name in ipairs { "slice9", "size_mode", "shadow", "outline", "leading", "perimeter_vertices", "clipping_visible", "render_order" } do gui["set_" .. name] = function() end end
  function gui.play_flipbook(n, a) n.anim = a end
  function gui.get_font_resource(f) return f end
  function gui.delete_node(n)
    local function under(m) while m do if m == n then return true end m = m.parent end end
    for i = #out.nodes, 1, -1 do if under(out.nodes[i]) then table.remove(out.nodes, i) end end
  end
  local env = setmetatable({}, { __index = _G })
  local globals = { gui = gui, hash = function(s) return s end, vmath = { vector3 = vec, vector4 = function(x, y, z, a) return y and vec(x, y, z, a) or vec(x, x, x, x) end },
    resource = { get_text_metrics = function(f, t) return { width = measure and measure(f, t) or #t * 18 } end },
    msg = { post = function(url, id, m) out.posts[#out.posts + 1] = { url = url, id = id, message = m } end }, socket = { gettime = function() return 100 end },
    print = function(l) out.lines[#out.lines + 1] = l end }
  local screen = { left = 0, right = w, top = h, bottom = 0, css = 1, css_w = w, css_h = h, dpr = 1, page_dpr = 1, safe = {} }
  session.hooks, session.enter = true, function(room) out.entered[#out.entered + 1] = room end
  local fakes = { ["main.session"] = session, ["main.account"] = {}, ["lua.hall_view"] = view, ["lua.visit"] = { track = function() end },
    ["lua.screen"] = { ui_live = function() return screen end, press = function(a) return a.screen_x, a.screen_y end } }
  local own = { "main.gui.hall_plan_view", "main.ui_kit.dobo", "main.paint.ui", "main.probe" }
  local kept, real = {}, {}
  function out.run(fn)
    for k, v in pairs(globals) do real[k] = rawget(_G, k); _G[k] = v end
    for k, v in pairs(fakes) do kept[k] = package.loaded[k]; package.loaded[k] = v end
    for _, k in ipairs(own) do package.loaded[k] = nil end
    local good, err = pcall(fn)
    for k in pairs(globals) do _G[k] = real[k] end
    for k in pairs(fakes) do package.loaded[k] = kept[k] end
    for _, k in ipairs(own) do package.loaded[k] = nil end
    if not good then error(err, 0) end
  end
  out.env, out.self, out.screen = env, {}, screen
  function out.load()
    local chunk = assert(loadfile("main/gui/museum_map.gui_script"))
    setfenv(chunk, env)()
    env.init(out.self)
  end
  function out.input(id, a) return env.on_input(out.self, id, a or { pressed = true }) end
  -- A press at x, y (CSS px, y down) let go dx, dy further on.
  function out.press(x, y, dx, dy)
    out.input("press", { pressed = true, screen_x = x, screen_y = h - y })
    if dx then out.input("press", { screen_x = x + dx, screen_y = h - y - dy }) end
    out.input("press", { released = true, screen_x = x + (dx or 0), screen_y = h - y - (dy or 0) })
  end
  function out.last(pattern)
    for i = #out.lines, 1, -1 do if out.lines[i]:match(pattern) then return out.lines[i] end end
  end
  return out
end

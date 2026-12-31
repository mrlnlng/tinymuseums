-- lua/strip_view.lua, and main/render/blur.render_script drawing with it: the script runs against a small stand-in for
-- the engine that keeps every draw's viewport, matrices and target, and the checks project places through those.
package.path = "./?.lua;" .. package.path
local Strip = require "lua.strip_view"
local Plan = require "lua.hall_plan"
local U, Z = Plan.U, Plan.Z
local SPLIT, CAMERA_Z, NEAR, FAR = Z.wall + 0.5, 24, 0.1, 200

local SIZES = { { 390, 844, 1 }, { 390, 844, 3 }, { 844, 390, 2 }, { 1280, 720, 1 }, { 1440, 900, 1.25 }, { 1920, 1080, 1.5 }, { 2560, 1080, 1 } }

-- A matrix as the engine's scripts see one: m<row><column>.
local mt = {}
mt.__mul = function(a, b)
  local r = setmetatable({}, mt)
  for i = 0, 3 do for j = 0, 3 do
    local n = 0
    for k = 0, 3 do n = n + a["m" .. i .. k] * b["m" .. k .. j] end
    r["m" .. i .. j] = n
  end end
  return r
end
local function matrix(set)
  local m = setmetatable({}, mt)
  for i = 0, 3 do for j = 0, 3 do m["m" .. i .. j] = i == j and 1 or 0 end end
  for k, v in pairs(set or {}) do m[k] = v end
  return m
end

-- The render script in an engine whose camera stands at x, y and sees w x h; draws land in `r.draws`.
local function renderer(width, height, cam)
  local r = { draws = {}, clears = {}, deleted = 0 }
  local now = { target = "screen" }
  local render = {
    RENDER_TARGET_DEFAULT = "screen", FRUSTUM_PLANES_ALL = "all",
    get_window_width = function() return width end, get_window_height = function() return height end,
    get_width = function() return width end, get_height = function() return height end,
    predicate = function(t) return t[1] end, constant_buffer = function() return {} end,
    render_target = function(name) return name end, delete_render_target = function() r.deleted = r.deleted + 1 end,
    set_render_target = function(t) assert(t, "no target"); now.target = t end,
    set_viewport = function(x, y, w, h) now.viewport = { x, y, w, h } end,
    set_view = function(m) now.view = m end, set_projection = function(m) now.proj = m end,
    set_camera = function() now.view, now.proj = nil, nil end,
    enable_texture = function(_, t) now.texture = t end,
    clear = function() r.clears[#r.clears + 1] = now.target; r.draws[#r.draws + 1] = { clear = true, target = now.target } end,
    draw = function(what, o)
      local c = o and o.constants
      r.draws[#r.draws + 1] = { what = what, target = now.target, viewport = now.viewport, view = now.view, proj = now.proj,
        frustum = o and o.frustum, planes = o and o.frustum_planes, texture = now.texture, mode = c and c.blur.y, alpha = c and c.blur.z }
    end,
  }
  setmetatable(render, { __index = function() return function() end end })
  local env = setmetatable({
    render = render, graphics = setmetatable({}, { __index = function(_, k) return k end }), hash = function(s) return s end,
    sys = { get_config_number = function(_, d) return d end, get_config_int = function(_, d) return d end },
    vmath = { matrix4 = matrix, vector4 = function(x, y, z, w) return { x = x, y = y, z = z, w = w } end,
      matrix4_orthographic = function() return matrix() end },
    camera = { get_cameras = function() return { "cam" } end, get_enabled = function() return true end,
      get_view = function() return matrix({ m03 = -cam.x, m13 = -cam.y, m23 = -CAMERA_Z }) end,
      get_projection = function() return matrix({ m00 = 2 / cam.w, m11 = 2 / cam.h, m22 = -2 / (FAR - NEAR), m23 = -(FAR + NEAR) / (FAR - NEAR) }) end,
      get_near_z = function() return NEAR end, get_far_z = function() return FAR end },
  }, { __index = _G })
  local chunk = assert(loadfile("main/render/blur.render_script"))
  setfenv(chunk, env)
  chunk()
  local self = {}
  env.init(self)
  function r.send(id, message) env.on_message(self, id, message) end
  function r.frame() r.draws, r.clears = {}, {}; env.update(self); return r.draws end
  return r
end

-- Where a draw puts a world place, in window pixels, and whether it is inside the viewport and the depths kept.
local function project(d, x, y, z)
  local m, v = d.proj * d.view, d.viewport
  local cx, cy, cz = m.m00 * x + m.m03, m.m11 * y + m.m13, m.m22 * z + m.m23
  return v[1] + (cx + 1) / 2 * v[3], v[2] + (cy + 1) / 2 * v[4], math.abs(cx) <= 1 and math.abs(cy) <= 1, math.abs(cz) <= 1, cz
end

-- Three rooms side by side as lua/hall_join.lua gives them: the visitor's in the middle, a far one each side.
local A, B, C = unpack(Plan.new({ slots = 0, doors = 0 }).rooms)
local function scene(size, over)
  local width, height = size[1] * size[3], size[2] * size[3]
  local h = 740 * U
  local w = h * width / height
  local cam = { x = B.x0 + 0.013, y = 300 * U, w = w, h = h }
  local left, right = cam.x - w / 2, cam.x + w / 2
  local a, b = B.x0, math.min(right, B.x0 + w * 0.3)
  local list = {
    { room = B.id, dx = 0, dy = 0, x0 = a, x1 = b, alpha = 1, over = false },
    { room = A.id, dx = B.x0 - A.x1, dy = 0, x0 = left, x1 = (B.x0 - A.x1) + A.x1, alpha = 1, over = false },
    { room = C.id, dx = b - C.x0, dy = 0, x0 = C.x0 + (b - C.x0), x1 = right, alpha = 1, over = false },
  }
  if over then list[4] = { room = "over", dx = -7, dy = 0, x0 = left, x1 = right, alpha = over, over = true } end
  return list, cam, width, height, left, w
end

local function tiles(draws, target)
  local t = {}
  for _, d in ipairs(draws) do if d.what == "tile" and d.target == target then t[#t + 1] = d end end
  return t
end

test("rooms that meet share one whole pixel edge, and together they fill the window", function()
  for _, size in ipairs(SIZES) do
    local list, _, width, _, left, w = scene(size)
    local s = Strip.spans(list, left, w, width)
    eq(s[2][1], 0); eq(s[2][2], s[1][1]); eq(s[1][2], s[3][1]); eq(s[3][2], width)
    for _, span in ipairs(s) do eq(span[1] % 1, 0); eq(span[2] % 1, 0); ok(span[2] > span[1]) end
  end
end)

test("two sums of one edge that fall either side of half a pixel still round to one edge", function()
  local s = Strip.spans({ { x0 = 0, x1 = 50.5 - 1e-10 }, { x0 = 50.5 + 1e-10, x1 = 100 } }, 0, 100, 100)
  eq(s[1][2], s[2][1])
  s = Strip.spans({ { x0 = -1 / 0, x1 = -5 }, { x0 = -5, x1 = 1 / 0 } }, 0, 100, 100)
  eq(s[1][1], 0); eq(s[1][2], 0, "a room off the window has no pixels"); eq(s[2][1], 0); eq(s[2][2], 100)
end)

test("a widened span stays in the window", function()
  local a, b = Strip.widen({ 4, 90 }, 20, 100)
  eq(a, 0); eq(b, 100)
  a, b = Strip.widen({ 40, 60 }, 20, 100)
  eq(a, 20); eq(b, 80)
end)

test("the script puts a place on the pixel the whole camera would, through any room's cut", function()
  for _, size in ipairs(SIZES) do
    local list, cam, width, height, left, w = scene(size)
    local r = renderer(width, height, cam)
    r.send("strips", { list = list, split = SPLIT })
    local draws = tiles(r.frame(), "screen")
    eq(#draws, 7, "three walls, three fronts, the screen")
    local spans, margin = Strip.spans(list, left, w, width), math.ceil(Strip.MARGIN / w * width)
    local order = { 1, 2, 3, 3, 2, 1 } -- walls, then figures with the visitor's own room last
    for n, i in ipairs(order) do
      local d, s = draws[n], list[i]
      local by = n <= 3 and Strip.BLEED or margin
      eq(d.viewport[1], math.max(0, spans[i][1] - by))
      eq(d.viewport[1] + d.viewport[3], math.min(width, spans[i][2] + by))
      eq(d.viewport[4], height); eq(d.planes, "all")
      for _, at in ipairs({ s.x0, (s.x0 + s.x1) / 2, s.x1 }) do
        local px, py = project(d, at - s.dx, cam.y + 0.5, n <= 3 and Z.wall or Z.figure)
        near(px, (at - left) / w * width, 1e-6)
        near(py, height / 2 + 0.5 / cam.h * height, 1e-6)
      end
    end
  end
end)

test("every depth of the hall is drawn in one pass, and nearer stays nearer", function()
  for _, visitor_z in ipairs({ false, 0 }) do
    local list, cam, width, height = scene(SIZES[4])
    local r = renderer(width, height, cam)
    r.send("strips", { list = { list[1] }, split = SPLIT, visitor_z = visitor_z or nil })
    local draws = tiles(r.frame(), "screen")
    eq(#draws, visitor_z and 4 or 3)
    local at = visitor_z and { floor = 1, wall = 1, wall_art = 2, figure = 2, rail = 2, visitor = 3, shadow = 3, dust = 4, edges = 4 }
      or { floor = 1, wall = 1, wall_art = 2, figure = 2, rail = 2, dust = 3, edges = 3 }
    local depth = { floor = Z.floor, wall = Z.wall, wall_art = Z.wall_art, figure = Z.figure, rail = Z.rail, visitor = 0.05, shadow = -0.02,
      dust = 12.8, edges = 13 }
    for name, n in pairs(at) do
      for i, d in ipairs(draws) do
        local _, _, _, kept, cz = project(d, cam.x, cam.y, depth[name])
        eq(kept, i == n, name .. " in pass " .. i)
        local _, _, _, _, nearer = project(d, cam.x, cam.y, depth[name] + 0.01)
        ok(nearer < cz, name)
      end
    end
    for i = 2, #draws do -- no depth falls between two passes
      local edge = i == 2 and SPLIT or (visitor_z and i == 3) and -Strip.BODY or Strip.SCREEN_Z
      for _, e in ipairs({ -0.001, 0.001 }) do
        local kept = 0
        for _, d in ipairs(draws) do if select(4, project(d, cam.x, cam.y, edge + e)) then kept = kept + 1 end end
        eq(kept, 1)
      end
    end
  end
end)

test("fading rooms are one picture over the others, under the visitor and the screen's own", function()
  local list, cam, width, height = scene(SIZES[4], 0.4)
  local r = renderer(width, height, cam)
  r.send("strips", { list = list, split = SPLIT, visitor_z = 0 })
  local draws = r.frame()
  eq(#tiles(draws, "tm_strips_fade"), 2)
  eq(#tiles(draws, "screen"), 8)
  eq(r.clears[1], "tm_strips_fade"); eq(r.clears[2], "screen"); eq(#r.clears, 2)
  local seen, mixed = 0, nil
  for _, d in ipairs(draws) do
    if d.what == "tile" and d.target == "screen" then seen = seen + 1 end
    if d.what == "blur" then
      eq(mixed, nil, "mixed once"); mixed = seen
      eq(d.texture, "tm_strips_fade"); eq(d.mode, 3); eq(d.alpha, 0.4); eq(d.target, "screen"); eq(d.viewport[3], width)
    end
  end
  eq(mixed, 6, "after the solid rooms, before the visitor")
  list[4].alpha = 0
  eq(#tiles(r.frame(), "tm_strips_fade"), 0)
  r.send("strips", {})
  eq(r.deleted, 1, "the fade's target is let go")
end)

test("under a blur the rooms land in the blur's own picture", function()
  local list, cam, width, height = scene(SIZES[4], 0.4)
  local r = renderer(width, height, cam)
  local Screen = require "lua.screen"
  local live = Screen.live
  Screen.live = function() return { phone = false, css_w = width } end
  r.send("strips", { list = list, split = SPLIT })
  r.send("blur", { on = true, radius = 2 })
  local good, draws = pcall(r.frame)
  Screen.live = live
  ok(good, draws)
  eq(#tiles(draws, "tm_blur_scene"), 7); eq(#tiles(draws, "tm_strips_fade"), 2); eq(#tiles(draws, "screen"), 0)
end)

test("with one room the world is drawn as ever", function()
  local list, cam, width, height = scene(SIZES[4])
  local r = renderer(width, height, cam)
  local function names()
    local t = {}
    for _, d in ipairs(r.frame()) do t[#t + 1] = d.clear and "clear" or d.what end
    return table.concat(t, " ")
  end
  local plain = names()
  eq(plain, "clear model tile particle gui gui_front gui_over debug_text")
  r.send("strips", { list = list, split = SPLIT })
  ok(names() ~= plain)
  r.send("strips", {})
  eq(names(), plain)
end)

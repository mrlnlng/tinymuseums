-- The hall's building as flat quads in world units, farthest first: outside, floors, rugs, light, walls.
-- No Defold calls; main/hall/shell.script turns the list into one mesh. Lengths below are in tiles.
local HallPlan = require "lua.hall_plan"

local M = {}

-- What a quad's colour is multiplied by, in main/hall/shell.fp.
M.FLAT, M.DAMASK, M.MARBLE, M.GLOW, M.WOOD, M.GARLAND = 0, 1, 2, 3, 4, 5

local S, K = HallPlan.S, HallPlan.K
local THICK, CROWN, WAINSCOT = 0.26 * S, 0.24 * S, 0.52 * S
local DAMASK_TILE, MARBLE_TILE = 3.2 * S, 2.7 * S
local OUT = 4 * S -- how far the front door's floor and carpet run on, out of the view
local GARLAND_ASPECT = 2047 / 371 -- assets/hall/garland.png, one swag

local function rgb(hex, shade, alpha)
  local n = tonumber(hex:sub(2), 16)
  local s = (shade or 1) / 255
  return { math.min(1, math.floor(n / 65536) * s), math.min(1, math.floor(n / 256) % 256 * s), math.min(1, n % 256 * s), alpha or 1 }
end
local function clear(c) return { c[1], c[2], c[3], 0 } end

local OUTSIDE = rgb("#2b1518")
local CREAM, CREAM_LOW, CREAM_LINE = rgb("#f6e8cb"), rgb("#dcc49c"), rgb("#a98458")
local WOOD, WOOD_LIGHT, WOOD_DARK = rgb("#74432c"), rgb("#87523a"), rgb("#4d2a1d")
local GOLD = rgb("#d9ae5f")
local BOARDS = rgb("#cfa774") -- the floor, one wood all through the building
-- assets/room/floor-honey.png: the pixel rows between its boards, whose heights grow down the picture. Laid one
-- board at a time, all of them come out the same height.
local SEAMS, ART_W, ART_H = { 33, 51, 70.5, 91, 112, 134.5, 158, 182.5, 207.5 }, 512, 222
local BOARD = S / 2
local ART_WIDE = ART_W / 21.8 * BOARD * K -- the picture's width on the floor, its boards in proportion
local LIGHT = "#ffe8ac"
local SHADOW = "#1d0b0e"

-- One quad: corners from the bottom left, anticlockwise; one colour, or a second one along its `top`
-- or `right` edge.
local function quad(out, page, x0, y0, x1, y1, c, uv, top, right)
  out[#out + 1] = {
    page = page,
    p = { x0, y0, x1, y0, x1, y1, x0, y1 },
    uv = uv or { 0, 0, 1, 0, 1, 1, 0, 1 },
    c = { c, right or c, right or top or c, top or c },
  }
end

-- A floor rectangle.
local function floor_quad(out, page, x0, y0, x1, y1, c, top, right)
  local u0, v0, u1, v1 = x0 / MARBLE_TILE, y0 / MARBLE_TILE, x1 / MARBLE_TILE, y1 / MARBLE_TILE
  quad(out, page, x0, y0 * K, x1, y1 * K, c, page == M.MARBLE and { u0, v0, u1, v0, u1, v1, u0, v1 } or nil, top, right)
end

-- Any four corners, given in the order of quad().
local function four(out, page, p, c, uv)
  out[#out + 1] = { page = page, p = p, uv = uv or { 0, 0, 0, 0, 0, 0, 0, 0 }, c = c }
end

-- A quarter turn in `n` steps: f gets the sines and cosines of where each step starts and ends.
local function quarter(n, f)
  for i = 0, n - 1 do
    local a, b = i / n * math.pi / 2, (i + 1) / n * math.pi / 2
    f(math.sin(a), math.cos(a), math.sin(b), math.cos(b))
  end
end

local function each_corner(x0, y0, x1, y1, r, f)
  f(x0 + r, y0 + r, -1, -1) f(x1 - r, y0 + r, 1, -1) f(x0 + r, y1 - r, -1, 1) f(x1 - r, y1 - r, 1, 1)
end

-- A line `w` wide just inside a rectangle whose corners turn at radius r.
local function frame(out, x0, y0, x1, y1, w, c, r)
  floor_quad(out, M.FLAT, x0 + r, y0, x1 - r, y0 + w, c)
  floor_quad(out, M.FLAT, x0 + r, y1 - w, x1 - r, y1, c)
  floor_quad(out, M.FLAT, x0, y0 + r, x0 + w, y1 - r, c)
  floor_quad(out, M.FLAT, x1 - w, y0 + r, x1, y1 - r, c)
  local s = r - w
  each_corner(x0, y0, x1, y1, r, function(cx, cy, ex, ey)
    quarter(9, function(sa, ca, sb, cb)
      four(out, M.FLAT, { cx + ex * s * sa, (cy + ey * s * ca) * K, cx + ex * r * sa, (cy + ey * r * ca) * K,
        cx + ex * r * sb, (cy + ey * r * cb) * K, cx + ex * s * sb, (cy + ey * s * cb) * K }, { c, c, c, c })
    end)
  end)
end

-- A filled rectangle with rounded corners.
local function rounded(out, page, x0, y0, x1, y1, c, r)
  floor_quad(out, page, x0 + r, y0, x1 - r, y1, c)
  floor_quad(out, page, x0, y0 + r, x0 + r, y1 - r, c)
  floor_quad(out, page, x1 - r, y0 + r, x1, y1 - r, c)
  each_corner(x0, y0, x1, y1, r, function(cx, cy, ex, ey)
    quarter(9, function(sa, ca, sb, cb)
      local p, uv = { cx, cy, cx + ex * r * sa, cy + ey * r * ca, cx + ex * r * sb, cy + ey * r * cb, cx, cy }, {}
      for k = 1, 8 do uv[k] = p[k] / MARBLE_TILE end
      for k = 2, 8, 2 do p[k] = p[k] * K end
      four(out, page, p, { c, c, c, c }, uv)
    end)
  end)
end

-- One wallpaper all through the building: with a colour for each room, the walls did not read as one place.
local function theme_of(plan) return plan.themes.burgundy end

local function floor(out, r)
  -- Counted from the building's corner, so boards run on from room to room.
  for j = math.floor(r.y0 / BOARD + 0.5), math.floor(r.y1 / BOARD + 0.5) - 1 do
    local n = #SEAMS - 1
    local top, foot = 1 - SEAMS[n - j % n] / ART_H, 1 - SEAMS[n - j % n + 1] / ART_H
    local shift = math.floor(j / n) * 0.37 -- the joints of one set of boards do not line up with the next
    local u0, u1 = r.x0 / ART_WIDE + shift, r.x1 / ART_WIDE + shift
    quad(out, M.WOOD, r.x0, j * BOARD * K, r.x1, (j + 1) * BOARD * K, BOARDS, { u0, foot, u1, foot, u1, top, u0, top })
  end
end

local function rug(out, r)
  local turn = 0.7 * S
  rounded(out, M.FLAT, r.x0 - 0.05 * S, r.y0 - 0.12 * S, r.x1 + 0.05 * S, r.y1, rgb(SHADOW, 1, 0.25), turn)
  rounded(out, M.MARBLE, r.x0, r.y0, r.x1, r.y1, rgb(r.colour), turn)
  frame(out, r.x0, r.y0, r.x1, r.y1, 0.1 * S, rgb(r.colour, 0.72), turn)
  frame(out, r.x0 + 0.2 * S, r.y0 + 0.2 * S, r.x1 - 0.2 * S, r.y1 - 0.2 * S, 0.05 * S, GOLD, turn - 0.2 * S)
end

-- A flat ring on the floor (a disc when r0 is 0), from colour c0 inside to c1 outside.
local function ring(out, m, r0, r1, c0, c1)
  local n = 40
  local x, y = m.x, m.y * K
  for i = 0, n - 1 do
    local a, b = i / n * 2 * math.pi, (i + 1) / n * 2 * math.pi
    local ca, sa, cb, sb = math.cos(a), math.sin(a) * K, math.cos(b), math.sin(b) * K
    out[#out + 1] = {
      page = M.FLAT, uv = { 0, 0, 0, 0, 0, 0, 0, 0 },
      p = { x + r0 * ca, y + r0 * sa, x + r1 * ca, y + r1 * sa, x + r1 * cb, y + r1 * sb, x + r0 * cb, y + r0 * sb },
      c = { c0, c1, c1, c0 },
    }
  end
end

local function star(out, m, long, waist, turn, light, dark)
  for i = 0, 7 do
    local a = turn + i * math.pi / 4
    local function at(angle, r) return m.x + math.cos(angle) * r, (m.y + math.sin(angle) * r) * K end
    local tx, ty = at(a, long)
    for side = -1, 1, 2 do
      local wx, wy = at(a + side * math.pi / 8, waist)
      local c = side == 1 and light or dark
      out[#out + 1] = { page = M.FLAT, uv = { 0, 0, 0, 0, 0, 0, 0, 0 }, c = { c, c, c, c },
        p = { m.x, m.y * K, tx, ty, wx, wy, m.x, m.y * K } }
    end
  end
end

local function medallion(out, plan, m)
  local t = plan.themes.burgundy
  local red, cream, rose = rgb(t.wall), rgb(t.tiles[1]), rgb(t.tiles[2], 0.94)
  local r, soft = m.radius, 0.03 * S
  local function band(r0, r1, c)
    ring(out, m, r0 * r, r1 * r, c, c)
    ring(out, m, r1 * r, r1 * r + soft, c, clear(c))
  end
  -- From the outside in: each ring's soft edge lies over the one around it.
  band(0.95, 1, red)
  band(0.925, 0.95, GOLD)
  band(0.76, 0.925, cream)
  band(0.74, 0.76, GOLD)
  band(0, 0.74, rose)
  star(out, m, r * 0.74, r * 0.34, math.pi / 8, rgb(t.trim), rgb(t.trim, 0.84))
  star(out, m, r * 0.9, r * 0.3, 0, rgb(t.wall, 1.18), rgb(t.wall, 0.9))
  band(0.165, 0.2, GOLD)
  band(0, 0.165, cream)
end

-- Is there floor (a room or a join) at this point?
local function floor_at(plan, x, y)
  for _, list in ipairs { plan.rooms, plan.portals } do
    for _, r in ipairs(list) do
      if x > r.x0 and x < r.x1 and y > r.y0 and y < r.y1 then return true end
    end
  end
  return false
end

local function floor_shadow(out, w)
  local dark = rgb(SHADOW, 1, w.kerb and 0.16 or 0.34)
  local d = (w.kerb and 0.35 or 1.1) * S
  if w.facing == "S" then
    -- Fading out sideways where the wall turns a corner, and into a passage beside it.
    local a, b, none = w.x0 + (w.r0 or 0), w.x1 - (w.r1 or 0), clear(dark)
    if w.joined0 then four(out, M.FLAT, { a, w.y0 * K, a - 0.8 * S, w.y0 * K, a, (w.y0 - d) * K, a, w.y0 * K }, { dark, none, none, dark }) end
    if w.joined1 then four(out, M.FLAT, { b, w.y0 * K, b + 0.8 * S, w.y0 * K, b, (w.y0 - d) * K, b, w.y0 * K }, { dark, none, none, dark }) end
    floor_quad(out, M.FLAT, a, w.y0 - d, b, w.y0, none, dark)
    if w.r0 then four(out, M.FLAT, { a, w.y0 * K, w.x0, w.y0 * K, a, (w.y0 - d) * K, a, w.y0 * K }, { dark, none, none, dark }) end
    if w.r1 then four(out, M.FLAT, { b, w.y0 * K, w.x1, w.y0 * K, b, (w.y0 - d) * K, b, w.y0 * K }, { dark, none, none, dark }) end
  elseif w.facing == "N" then
    floor_quad(out, M.FLAT, w.x0, w.y0, w.x1, w.y0 + d, dark, clear(dark))
  else
    -- Beside a side wall, fading out towards both its ends.
    local x, far, none = w.x0, w.x0 + (w.facing == "E" and 1 or -1) * d * 0.6, clear(dark)
    local fade = math.min(0.8 * S, (w.y1 - w.y0) / 3)
    local a, b = w.y0 + fade, w.y1 - fade
    four(out, M.FLAT, { x, a * K, far, a * K, far, b * K, x, b * K }, { dark, none, none, dark })
    four(out, M.FLAT, { x, w.y0 * K, far, a * K, x, a * K, x, w.y0 * K }, { none, none, dark, none })
    four(out, M.FLAT, { x, w.y1 * K, far, b * K, x, b * K, x, w.y1 * K }, { none, none, dark, none })
  end
end

-- A passage is darker than the rooms it joins: most under its arch and along its sides, so it reads as a way through.
local function passage_shadow(out, a, back)
  local dark, side = rgb(SHADOW, 1, 0.42), rgb(SHADOW, 1, 0.3)
  local wide, deep, mid = 0.9 * S, math.min(4.6 * S, back - a.y), rgb(SHADOW, 1, 0.16)
  floor_quad(out, M.FLAT, a.x0, a.y, a.x1, a.y + 0.7 * S, dark, mid)
  floor_quad(out, M.FLAT, a.x0, a.y + 0.7 * S, a.x1, a.y + deep, mid, clear(mid))
  for _, e in ipairs { { a.x0, wide }, { a.x1, -wide } } do
    local x, far, none = e[1], e[1] + e[2], clear(side)
    four(out, M.FLAT, { x, a.y * K, far, a.y * K, far, (back - wide) * K, x, (back - wide) * K }, { side, none, none, side })
    four(out, M.FLAT, { x, (back - wide) * K, far, (back - wide) * K, x, back * K, x, (back - wide) * K }, { side, none, none, side })
  end
end

-- A soft pool of light, cut off at x0 and x1 when given (a wall's ends).
local function glow(out, x, y, rx, ry, alpha, x0, x1)
  local a, b = math.max(x - rx, x0 or -math.huge), math.min(x + rx, x1 or math.huge)
  local u0, u1 = (a - x + rx) / (2 * rx), (b - x + rx) / (2 * rx)
  quad(out, M.GLOW, a, y - ry, b, y + ry, rgb(LIGHT, 1, alpha), { u0, 0, u1, 0, u1, 1, u0, 1 })
end

-- The moulding along a wall's top, and the top itself.
local function crown(out, theme, x0, x1, top)
  quad(out, M.FLAT, x0, top - CROWN, x1, top, CREAM_LOW, nil, CREAM)
  quad(out, M.FLAT, x0, top - CROWN, x1, top - CROWN + 0.03 * S, CREAM_LINE)
  quad(out, M.FLAT, x0, top - 0.1 * S, x1, top - 0.075 * S, CREAM_LOW)
  quad(out, M.FLAT, x0, top, x1, top + THICK * K, rgb(theme.trim, 0.95))
end

local function back_wall(out, plan, w, theme, x0, x1)
  local y, h = w.y0 * K, w.high
  local top, u0, u1, v = y + h, x0 / DAMASK_TILE, x1 / DAMASK_TILE, h / DAMASK_TILE
  quad(out, M.DAMASK, x0, y, x1, top, rgb(theme.wall, 0.86), { u0, 0, u1, 0, u1, v, u0, v }, rgb(theme.wall, 1.08))
  for _, l in ipairs(plan.sconces) do
    if math.abs(l.wall - w.y0) < 0.01 and l.x > w.x0 and l.x < w.x1 then
      -- Kept clear of the wall's ends, so the light has faded out where the wall starts to turn.
      local x = math.max(x0 + 1.3 * S, math.min(x1 - 1.3 * S, l.x))
      glow(out, x, y + 1.9 * S, math.min(1.6 * S, x - x0, x1 - x), 1.6 * S, 0.24, x0, x1)
    end
  end
  -- The wood panel: boards of about one tile, a skirting and the gold line.
  quad(out, M.FLAT, x0, y, x1, y + WAINSCOT, WOOD)
  local n = math.max(1, math.floor((x1 - x0) / (1.05 * S) + 0.5))
  local board = (x1 - x0) / n
  for i = 0, n - 1 do
    local a, b = x0 + i * board + 0.1 * S, x0 + (i + 1) * board - 0.1 * S
    quad(out, M.FLAT, a, y + 0.14 * S, b, y + WAINSCOT - 0.08 * S, WOOD_DARK)
    quad(out, M.FLAT, a + 0.025 * S, y + 0.14 * S, b, y + WAINSCOT - 0.105 * S, WOOD_LIGHT)
  end
  quad(out, M.FLAT, x0, y, x1, y + 0.08 * S, WOOD_DARK)
  quad(out, M.FLAT, x0, y + WAINSCOT - 0.035 * S, x1, y + WAINSCOT, GOLD)
  local dark = rgb(SHADOW, 1, 0.3)
  quad(out, M.FLAT, x0, top - CROWN - 0.3 * S, x1, top - CROWN, clear(dark), nil, dark)
  crown(out, theme, x0, x1, top)
end

-- A wall seen end on or cut down: its front face, its top, and the light catching the edge between.
local function block(out, x0, y0, x1, y1, h, face, cap, edge)
  quad(out, M.FLAT, x0, y0 * K, x1, y0 * K + h, face)
  quad(out, M.FLAT, x0, y0 * K + h, x1, y1 * K + h, cap)
  quad(out, M.FLAT, x0, y0 * K + h, x1, y0 * K + h + 0.03 * S, edge)
end

-- A rounded corner: a back wall bending round to the side, or a kerb doing so.
local function curve(out, plan, c)
  local theme, h, r, o = theme_of(plan), c.high, c.r, c.r + (c.out and -THICK or THICK)
  local steps = c.out and 4 or 7
  local cx, cy = c.x + c.sx * r, c.y + c.sy * r
  local function at(radius, s, k) return cx - c.sx * radius * s, (cy - c.sy * radius * k) * K end
  local function top(sa, ca, sb, cb, colour)
    local x0, y0 = at(r, sa, ca)
    local x1, y1 = at(o, sa, ca)
    local x2, y2 = at(o, sb, cb)
    local x3, y3 = at(r, sb, cb)
    four(out, M.FLAT, { x0, y0 + h, x1, y1 + h, x2, y2 + h, x3, y3 + h }, { colour, colour, colour, colour })
  end
  if not c.back then
    local px, py = c.out and cx or c.x, c.out and cy or c.y -- outside starts from here
    local face, cap, edge = rgb(theme.trim, 0.6), rgb(theme.trim, 0.95), rgb(theme.trim, 1.25)
    quarter(steps, function(sa, ca, sb, cb)
      local x0, y0 = at(r, sa, ca)
      local x1, y1 = at(r, sb, cb)
      four(out, M.FLAT, { px, py * K, x0, y0, x1, y1, px, py * K }, { OUTSIDE, OUTSIDE, OUTSIDE, OUTSIDE })
    end)
    quarter(steps, function(sa, ca, sb, cb)
      local x0, y0 = at(o, sa, ca)
      local x1, y1 = at(o, sb, cb)
      four(out, M.FLAT, { x0, y0, x1, y1, x1, y1 + h, x0, y0 + h }, { face, face, face, face })
      top(sa, ca, sb, cb, cap)
      four(out, M.FLAT, { x0, y0 + h, x1, y1 + h, x1, y1 + h + 0.03 * S, x0, y0 + h + 0.03 * S }, { edge, edge, edge, edge })
    end)
    return
  end
  local arc, long = 0, r * math.pi / 2 / steps
  quarter(steps, function(sa, ca, sb, cb)
    local x0, y0 = at(r, sa, ca)
    local x1, y1 = at(r, sb, cb)
    local fa, fb = 1 - 0.34 * sa, 1 - 0.34 * sb -- it turns away from the light
    local function strip(page, z0, z1, colour, shade0, shade1, uv)
      shade1 = shade1 or shade0
      four(out, page, { x0, y0 + z0, x1, y1 + z0, x1, y1 + z1, x0, y0 + z1 },
        { rgb(colour, shade0 * fa), rgb(colour, shade0 * fb), rgb(colour, shade1 * fb), rgb(colour, shade1 * fa) }, uv)
    end
    local u0, u1, v = arc / DAMASK_TILE, (arc + long) / DAMASK_TILE, h / DAMASK_TILE
    arc = arc + long
    strip(M.DAMASK, 0, h, theme.wall, 0.86, 1.08, { u0, 0, u1, 0, u1, v, u0, v })
    local dark = rgb(SHADOW, 1, 0.3)
    four(out, M.FLAT, { x0, y0 + h - CROWN - 0.3 * S, x1, y1 + h - CROWN - 0.3 * S, x1, y1 + h - CROWN, x0, y0 + h - CROWN },
      { clear(dark), clear(dark), dark, dark })
    strip(M.FLAT, 0, WAINSCOT, "#74432c", 1)
    strip(M.FLAT, 0.14 * S, WAINSCOT - 0.105 * S, "#87523a", 1)
    strip(M.FLAT, 0, 0.08 * S, "#4d2a1d", 1)
    strip(M.FLAT, WAINSCOT - 0.035 * S, WAINSCOT, "#d9ae5f", 1)
    strip(M.FLAT, h - CROWN, h, "#dcc49c", 1, 1.1)
    strip(M.FLAT, h - CROWN, h - CROWN + 0.03 * S, "#a98458", 1)
    top(sa, ca, sb, cb, rgb(theme.trim, 0.95))
  end)
end

local function wall(out, plan, w)
  local theme = theme_of(plan)
  local cap = rgb(theme.trim, 0.95)
  if w.facing == "E" or w.facing == "W" then
    local x0 = w.facing == "E" and w.x0 - THICK or w.x0
    local y0, y1 = w.y0 == 0 and -OUT or w.y0 + (w.r0 or 0), w.y1 - (w.r1 or 0)
    -- Seen end on, a side wall is one plain band, running on from the curves at both its ends.
    block(out, x0, y0, x0 + THICK, y1, w.high, cap, cap, cap)
    return
  end
  -- The corner is this wall's where nothing is walked on beside it.
  local e = 0.05 * S
  local inside = w.y0 + (w.facing == "S" and -e or e)
  local x0 = w.r0 and w.x0 + w.r0 or floor_at(plan, w.x0 - e, inside) and w.x0 or w.x0 - THICK
  local x1 = w.r1 and w.x1 - w.r1 or floor_at(plan, w.x1 + e, inside) and w.x1 or w.x1 + THICK
  if w.kerb then
    block(out, x0, w.y0 - THICK, x1, w.y0, w.high, rgb(theme.trim, 0.6), cap, rgb(theme.trim, 1.25))
  else
    back_wall(out, plan, w, theme, x0, x1)
  end
end

-- The light on the floor in front of a wall, kept inside the building.
local function floor_pool(out, plan, l, rx, ry, alpha)
  local x0, x1
  for _, w in ipairs(plan.walls) do
    if w.facing == "S" and math.abs(l.wall - w.y0) < 0.01 and l.x > w.x0 and l.x < w.x1 then
      local e = 0.05 * S
      x0 = not floor_at(plan, w.x0 - e, w.y0 - e) and w.x0 or nil
      x1 = not floor_at(plan, w.x1 + e, w.y0 - e) and w.x1 or nil
    end
  end
  glow(out, l.x, (l.wall - ry) * K, rx, ry * K, alpha, x0, x1)
end

-- Tinsel hung in even swags from one end of its wall to the other, round the corners too. g as in plan.garlands.
local function garland(out, g, swag)
  local at = {} -- the wall's line from left to right: x, y, how far along it, how much light it gets
  local function add(x, y, light)
    local last = at[#at]
    at[#at + 1] = { x, y, last and last[3] + math.sqrt((x - last[1]) ^ 2 + (y - last[2]) ^ 2) or 0, light }
  end
  local function bend(c, from, to)
    for i = from, to, to > from and 1 or -1 do
      local a = i / 8 * math.pi / 2
      add(c.x + c.sx * c.r * (1 - math.sin(a)), c.y + c.sy * c.r * (1 - math.cos(a)), 1 - 0.34 * math.sin(a))
    end
  end
  if g.c0 then bend(g.c0, 8, 1) end
  add(g.x0, g.wall, 1)
  add(g.x1, g.wall, 1)
  if g.c1 then bend(g.c1, 1, 8) end
  local long = at[#at][3]
  local w = long / math.max(1, math.floor(long / (swag * S) + 0.5))
  local top = g.high - 0.06 * S
  local foot = top - w / GARLAND_ASPECT
  for i = 2, #at do
    local a, b = at[i - 1], at[i]
    local ca, cb = { a[4], a[4], a[4], 1 }, { b[4], b[4], b[4], 1 }
    four(out, M.GARLAND, { a[1], a[2] * K + foot, b[1], b[2] * K + foot, b[1], b[2] * K + top, a[1], a[2] * K + top },
      { ca, cb, cb, ca }, { a[3] / w, 0, b[3] / w, 0, b[3] / w, 1, a[3] / w, 1 })
  end
end

-- `lights`: { x, wall } for each hung painting, in floor units.
function M.build(plan, lights)
  local out = {}
  local v, far = plan.view, 40
  quad(out, M.FLAT, v.left - far, v.bottom - far, v.right + far, v.top + far, OUTSIDE)
  for _, r in ipairs(plan.rooms) do floor(out, r) end
  for _, r in ipairs(plan.portals) do
    floor(out, r.closed and { x0 = r.x0, x1 = r.x1, y0 = r.y0 - OUT, y1 = r.y1 } or r)
  end
  for _, c in ipairs(plan.corners) do
    if c.out then
      local x, y = c.x + c.sx * c.r, c.y + c.sy * c.r
      floor(out, { x0 = math.min(c.x, x), x1 = math.max(c.x, x), y0 = math.min(c.y, y), y1 = math.max(c.y, y) })
    end
  end
  medallion(out, plan, plan.medallion)
  for _, r in ipairs(plan.rugs) do rug(out, r) end
  -- Daylight through the front door, over its threshold and a little way in.
  for _, r in ipairs(plan.portals) do
    if r.y0 <= 0 then
      local day = rgb(LIGHT, 1, 0.38)
      local side = 1.2 * S
      floor_quad(out, M.FLAT, r.x0 + side, r.y0, r.x1 - side, r.y0 + 2.2 * S, day, clear(day))
      for _, e in ipairs { { r.x0 + side, r.x0 }, { r.x1 - side, r.x1 } } do
        four(out, M.FLAT, { e[1], r.y0 * K, e[2], r.y0 * K, e[1], (r.y0 + 2.2 * S) * K, e[1], r.y0 * K }, { day, clear(day), clear(day), day })
        floor_quad(out, M.FLAT, math.min(e[1], e[2]), r.y0 - OUT, math.max(e[1], e[2]), r.y0, e[1] < e[2] and day or clear(day), nil, e[1] < e[2] and clear(day) or day)
      end
      floor_quad(out, M.FLAT, r.x0 + side, r.y0 - OUT, r.x1 - side, r.y0, day)
    end
  end
  for _, a in ipairs(plan.arches) do
    for _, r in ipairs(plan.portals) do
      if r.x0 == a.x0 and r.x1 == a.x1 and r.y0 == a.y then passage_shadow(out, a, r.y1) end
    end
  end
  for _, w in ipairs(plan.walls) do floor_shadow(out, w) end
  for _, l in ipairs(lights) do floor_pool(out, plan, l, 1.7 * S, 1.5 * S, 0.6) end
  for _, l in ipairs(plan.sconces) do floor_pool(out, plan, l, 1.3 * S, 1.1 * S, 0.5) end

  local walls = {}
  for i, w in ipairs(plan.walls) do
    local cut = w.kerb and w.facing ~= "N" -- a passage's edge runs back from the wall beside it, so behind it
    walls[i] = { w = w, i = i, front = w.facing == "N" and w.y0 - THICK or cut and w.y0 + 0.01 or w.y0 }
  end
  for _, c in ipairs(plan.corners) do
    walls[#walls + 1] = { corner = c, i = #walls + 1, front = c.back and (c.out and c.y or c.y - c.r) or c.y - (c.out and c.r or THICK) }
  end
  table.sort(walls, function(a, b)
    if a.front ~= b.front then return a.front > b.front end
    return a.i < b.i
  end)
  for _, e in ipairs(walls) do
    if e.corner then curve(out, plan, e.corner) else wall(out, plan, e.w) end
  end
  for _, g in ipairs(plan.garlands) do garland(out, g, 4) end
  return out
end

-- The arches over the passages: each its own list of quads, as visitors walk behind it as well as in front.
-- Nothing here is see-through: drawn after sprites, a mesh blends as they do and its shadows would come out light.
function M.arches(plan)
  local theme, out = theme_of(plan), {}
  local TRIM, BEAM, WIDE, DROP = 0.13 * S, 0.8 * S, 1.3 * S, 0.7 * S
  for i, a in ipairs(plan.arches) do
    local quads, y, h = {}, a.y * K, a.high
    local x0, x1 = a.x0, a.x1
    local spring, crest = h - BEAM - DROP, h - BEAM
    local function paper(xa, xb, za, zb)
      local function shade(z) return rgb(theme.wall, 0.86 + 0.22 * z / h) end
      local ca, cb, c = shade(za), shade(zb), shade(h)
      four(quads, M.DAMASK, { xa, y + za, xb, y + zb, xb, y + h, xa, y + h }, { ca, cb, c, c },
        { xa / DAMASK_TILE, za / DAMASK_TILE, xb / DAMASK_TILE, zb / DAMASK_TILE, xb / DAMASK_TILE, h / DAMASK_TILE, xa / DAMASK_TILE, h / DAMASK_TILE })
    end
    paper(x0 + WIDE, x1 - WIDE, crest, crest)
    quad(quads, M.FLAT, x0 + WIDE, y + crest, x1 - WIDE, y + crest + TRIM, CREAM_LOW, nil, CREAM)
    for _, e in ipairs { { x0, 1 }, { x1, -1 } } do
      local x, d = e[1], e[2]
      quarter(8, function(sa, ca, sb, cb)
        local xa, xb = x + d * WIDE * (1 - ca), x + d * WIDE * (1 - cb)
        local za, zb = spring + DROP * sa, spring + DROP * sb
        paper(xa, xb, za, zb)
        -- The trim is as wide all round: its outer edge runs from beside the leg to above the crest.
        local oa, ob = xa - d * TRIM * ca, xb - d * TRIM * cb
        four(quads, M.FLAT, { xa, y + za, xb, y + zb, ob, y + zb + TRIM * sb, oa, y + za + TRIM * sa }, { CREAM_LOW, CREAM_LOW, CREAM, CREAM })
      end)
      quad(quads, M.FLAT, math.min(x, x - d * TRIM), y, math.max(x, x - d * TRIM), y + spring, d > 0 and CREAM or CREAM_LOW, nil, nil, d > 0 and CREAM_LOW or CREAM)
      quad(quads, M.FLAT, math.min(x + d * 0.03 * S, x - d * (TRIM + 0.05 * S)), y, math.max(x + d * 0.03 * S, x - d * (TRIM + 0.05 * S)), y + 0.16 * S, CREAM_LOW, nil, CREAM)
    end
    local z0, z1 = h - CROWN - 0.3 * S, h - CROWN
    local lit, dim, dark = rgb(theme.wall, 0.86 + 0.22 * z0 / h), rgb(theme.wall, 0.86 + 0.22 * z1 / h), rgb(SHADOW)
    for k = 1, 3 do dim[k] = dim[k] * 0.7 + dark[k] * 0.3 end
    quad(quads, M.DAMASK, a.x0, y + z0, a.x1, y + z1, lit,
      { a.x0 / DAMASK_TILE, z0 / DAMASK_TILE, a.x1 / DAMASK_TILE, z0 / DAMASK_TILE, a.x1 / DAMASK_TILE, z1 / DAMASK_TILE, a.x0 / DAMASK_TILE, z1 / DAMASK_TILE }, dim)
    crown(quads, theme, a.x0, a.x1, y + h)
    -- Shorter swags than on a wall, to stay clear of the opening.
    garland(quads, { x0 = x0, x1 = x1, wall = a.y, high = h }, 2.75)
    out[i] = { y = a.y, quads = quads, x0 = x0, x1 = x1, foot = y + crest, top = y + h }
  end
  return out
end

return M

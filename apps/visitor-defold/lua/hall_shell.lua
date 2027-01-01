-- The hall's rooms as flat quads in world units, seen square on and farthest first: dark surround, wall, floor, arches,
-- stairwells, light, cornice. One finish runs through the whole building: where two rooms adjoin, the pattern of
-- one carries on in the other. No Defold calls; main/hall/shell.script turns each room's list into one mesh that never
-- changes. Lengths are in room units (lua/hall_plan.lua U), heights up from the ground floor.
local Plan = require "lua.hall_plan"
local Data = require "lua.hall_plan_data"

local M = {}

-- What a quad's colour is multiplied by, in main/hall/shell.fp.
M.FLAT, M.DAMASK, M.GLOW, M.WOOD, M.GARLAND, M.SKIRT = 0, 1, 2, 3, 4, 5

local U = Plan.U
local UP, HIGH = Plan.UPSTAIRS / U, Plan.WALL / U
local FOOT, SKIRT, CROWN = Data.back, 20, 36 -- the wall meets the floor behind the feet; the skirting's and the cornice's height
local EDGE = 8 -- the balcony's front edge, below its feet
local DEEP = 1060 -- how far below the feet a tall screen may see the floor
local ABOVE = 1500 -- the dark over a room
local PITCH = Data.pitch -- from one room's left end to the next one's
local DARK, LIGHT = "#1d0b0e", "#ffe8ac"

-- The pictures (assets/hall): room units to a pixel, and sizes in pixels.
local PAPER = { s = 0.71, w = 750, h = 378, whole = 300 } -- the pattern repeats every 150 rows, so not at the picture's end
local FLOOR = { s = 0.528, w = 1588, h = 329, from = 181, to = 252 } -- its last whole board, which goes on below the picture
local SKIRTING = { w = 987 * SKIRT / 35 }
local SWAG, GARLAND_TOP, GARLAND_ASPECT = 433, 14, 2047 / 371

local function rgb(hex, alpha)
  local n = tonumber(hex:sub(2), 16)
  return { math.floor(n / 65536) / 255, math.floor(n / 256) % 256 / 255, n % 256 / 255, alpha or 1 }
end
local function clear(c) return { c[1], c[2], c[3], 0 } end

local WHITE, OUTSIDE = { 1, 1, 1, 1 }, rgb("#2b1518")
M.OUTSIDE = OUTSIDE -- what is seen past everything (main/hall/shell.script clears to it)
local CREAM, CREAM_LOW, CREAM_LINE = rgb("#f6e8cb"), rgb("#dcc49c"), rgb("#a98458")
local RAIL, RAIL_TOP, RAIL_LOW, RAIL_DEEP = rgb("#a5663a"), rgb("#d99a68"), rgb("#8a5130"), rgb("#6b3820")

-- How far each room's left end is along the run of rooms it adjoins, and where that run ends on a floor.
local function runs(plan)
  local at = { great = 0 } -- it adjoins others on both floors, so both count from it
  local function spread()
    local grew = true
    while grew do
      grew = false
      for _, j in ipairs(plan.joins) do
        local l, r = at[j.left], at[j.right]
        local w = (plan.by_id[j.left].x1 - plan.by_id[j.left].x0) / U
        if l and not r then at[j.right], grew = l + w, true
        elseif r and not l then at[j.left], grew = r - w, true end
      end
    end
  end
  spread()
  for _, room in ipairs(plan.rooms) do
    if not at[room.id] then at[room.id] = 0; spread() end
  end
  local function ends(room, y)
    local first, last, moved = room, room, true
    while moved do
      moved = false
      for _, j in ipairs(plan.joins) do
        if j.y == y and j.right == first.id then first, moved = plan.by_id[j.left], true end
        if j.y == y and j.left == last.id then last, moved = plan.by_id[j.right], true end
      end
    end
    return first, last
  end
  return at, ends
end

-- The quads of one room, given in its own units: x from its left end.
local function canvas(room)
  local out = { quads = {} }
  -- Any four corners, anticlockwise from the bottom left.
  function out.four(page, p, c, uv)
    local at = {}
    for k = 1, 8, 2 do at[k], at[k + 1] = room.x0 + p[k] * U, p[k + 1] * U end
    out.quads[#out.quads + 1] = { page = page, p = at, uv = uv or { 0, 0, 1, 0, 1, 1, 0, 1 }, c = c }
  end
  -- x0..x1 across, y0 (lower) to y1; one colour, or others at its corners from the bottom left.
  function out.rect(page, x0, y0, x1, y1, c, uv, br, tr, tl)
    out.four(page, { x0, y0, x1, y0, x1, y1, x0, y1 }, { c, br or c, tr or c, tl or c }, uv)
  end
  function out.fade_up(x0, y0, x1, y1, low, high) out.rect(M.FLAT, x0, y0, x1, y1, low, nil, low, high, high) end
  function out.fade_right(x0, y0, x1, y1, left, right) out.rect(M.FLAT, x0, y0, x1, y1, left, nil, right, right, left) end
  return out
end

-- Wallpaper on x0..x1, y0..y1; `run`: where this room is along its run.
local function paper(q, run, x0, y0, x1, y1)
  local tile, wide = PAPER.whole * PAPER.s, PAPER.w * PAPER.s
  local u0, u1 = (run + x0) / wide, (run + x1) / wide
  for n = math.floor(y0 / tile), math.ceil(y1 / tile) - 1 do
    local a, b = math.max(y0, n * tile), math.min(y1, (n + 1) * tile)
    local function v(y) return 1 - PAPER.whole / PAPER.h + (y - n * tile) / PAPER.s / PAPER.h end
    q.rect(M.DAMASK, x0, a, x1, b, WHITE, { u0, v(a), u1, v(a), u1, v(b), u0, v(b) })
  end
end

-- `strip`: draws each strip of them instead, given its page, top, low edge and the picture's uv for a place.
local function boards(q, run, x0, x1, top, bottom, strip)
  local wide = FLOOR.w * FLOOR.s
  local function row(y1, y0, from, to, shift)
    local a, b = 1 - from / FLOOR.h, 1 - to / FLOOR.h
    local function uv(x, y) return (run + x) / wide + shift, b + (a - b) * (y - y0) / (y1 - y0) end
    if strip then return strip(M.WOOD, y1, y0, uv) end
    local u0, u1 = uv(x0, y0), uv(x1, y0)
    q.rect(M.WOOD, x0, y0, x1, y1, WHITE, { u0, b, u1, b, u1, a, u0, a })
  end
  local y = math.max(bottom, top - FLOOR.to * FLOOR.s)
  row(top, y, 0, (top - y) / FLOOR.s, 0)
  local n = 0
  while y > bottom do
    n = n + 1
    local low = y - math.min(80, 42 + 9 * n)
    row(y, low, FLOOR.from, FLOOR.to, n * 0.37)
    y = low
  end
end

local function skirting(q, run, x0, x1, foot)
  local u0, u1 = (run + x0) / SKIRTING.w, (run + x1) / SKIRTING.w
  q.rect(M.SKIRT, x0, foot, x1, foot + SKIRT, WHITE, { u0, 0, u1, 0, u1, 1, u0, 1 })
  local dark = rgb(DARK, 0.4)
  q.fade_up(x0, foot, x1, foot + 8, dark, clear(dark))
  q.rect(M.FLAT, x0, foot + SKIRT - 0.5, x1, foot + SKIRT + 1.5, rgb(DARK, 0.6))
  -- The floor is in shade along the wall.
  q.fade_up(x0, foot - 14, x1, foot, clear(dark), rgb(DARK, 0.45))
end

-- Shade that thins out downwards from y: close under what sticks out, and a long soft one.
-- `into`: how far from its left end it takes to come in, where nothing sticks out in the room beside.
local function shade_under(q, x0, x1, y, close, long, into)
  for _, part in ipairs { { close, 0.4 }, { long, 0.34 } } do
    local dark, low = rgb(DARK, part[2]), y - part[1]
    if into then q.rect(M.FLAT, x0, low, x0 + into, y, clear(dark), nil, clear(dark), dark, clear(dark)) end
    q.fade_up(x0 + (into or 0), low, x1, y, clear(dark), dark)
  end
end

-- The wall that closes a room comes towards the viewer: from TURN inside the room's end `x` its foot runs down over the
-- floor, on past the end to `reach` beyond it, darker and darker. `d`: which way the room lies from it, 1 or -1.
local TURN = 44
local PAST = 600 -- how far past the end it can be made out
local TURNED, AT_END = 0.42, 0.56 -- how dark it is where it starts, and at the room's end
local function dusk(alpha) return { OUTSIDE[1], OUTSIDE[2], OUTSIDE[3], alpha } end
-- From x = i on the room's side to o: heights from `low` to `high` at each, one colour at each, the page's own uv for a place.
local function slope(q, page, i, o, ilow, ihigh, olow, ohigh, ci, co, uv)
  if i > o then i, o, ilow, ihigh, olow, ohigh, ci, co = o, i, olow, ohigh, ilow, ihigh, co, ci end
  local p, at = { i, ilow, o, olow, o, ohigh, i, ihigh }, nil
  if uv then
    at = {}
    for k = 1, 8, 2 do at[k], at[k + 1] = uv(p[k], p[k + 1]) end
  end
  q.four(page, p, { ci, co, co, ci }, at)
end

local function side_wall(q, run, x, d, foot, ceil, bottom, reach, top)
  local inner, far = x + d * TURN, x - d * reach
  local function line(at) return foot - (inner - at) * d * FOOT / TURN end
  local wide, tall = PAPER.w * PAPER.s, PAPER.h * PAPER.s
  local function damask(px, py) return (run + px) / wide, 1 - PAPER.whole / PAPER.h + (py - foot) / tall end
  local floor = line(x)
  slope(q, M.DAMASK, inner, x, foot, foot + SKIRT, floor, foot + SKIRT, WHITE, WHITE, damask)
  if reach > 0 then
    paper(q, run, math.min(x, far), math.max(bottom, line(far)), math.max(x, far), top)
    -- The floor ends along that line: each strip of boards is cut to it.
    boards(q, run, math.min(x, far), math.max(x, far), floor, bottom, function(page, top, low, uv)
      local function cut(y) return d * math.max(d * far, d * (inner - d * (foot - y) * TURN / FOOT)) end
      local a, b = cut(top), cut(low)
      local p = d > 0 and { b, low, x, low, x, top, a, top } or { x, low, b, low, a, top, x, top }
      local at = {}
      for k = 1, 8, 2 do at[k], at[k + 1] = uv(p[k], p[k + 1]) end
      q.four(page, p, { WHITE, WHITE, WHITE, WHITE }, at)
    end)
  end
  local edge = line(far)
  local dark = rgb(DARK, 0.6)
  slope(q, M.SKIRT, inner, far, foot, foot + SKIRT, edge, edge + SKIRT, WHITE, WHITE, function(px, py) return (run + px) / SKIRTING.w, (py - line(px)) / SKIRT end)
  slope(q, M.FLAT, inner, far, foot + SKIRT - 0.5, foot + SKIRT + 1.5, edge + SKIRT - 0.5, edge + SKIRT + 1.5, dark, dark)
  -- Its own shade, from the corner outward, and what it casts on the floor and on the wall that it meets.
  local turned, ended = dusk(TURNED), dusk(AT_END)
  slope(q, M.FLAT, inner, x, foot, ceil, floor, ceil, turned, ended)
  slope(q, M.FLAT, inner, x, bottom, foot, bottom, floor, dusk(0.28), ended)
  slope(q, M.FLAT, inner + d * 70, inner, bottom, foot, bottom, foot, clear(OUTSIDE), dusk(0.28))
  slope(q, M.FLAT, inner + d * 70, inner, foot, ceil, foot, ceil, clear(OUTSIDE), turned)
  if reach > 0 then slope(q, M.FLAT, x, far, bottom, top, bottom, top, ended, OUTSIDE) end
end

-- A soft pool of light, cut to the box x0..x1, y0..y1.
local function glow(q, x, y, rx, ry, alpha, x0, y0, x1, y1)
  local a, b, c, d = math.max(x - rx, x0), math.max(y - ry, y0), math.min(x + rx, x1), math.min(y + ry, y1)
  if c <= a or d <= b then return end
  local function u(v) return (v - x + rx) / (2 * rx) end
  local function v(w) return (w - y + ry) / (2 * ry) end
  q.rect(M.GLOW, a, b, c, d, rgb(LIGHT, alpha), { u(a), v(b), u(c), v(b), u(c), v(d), u(a), v(d) })
end

-- The cornice, and tinsel in whole swags from one end of the run of rooms to the other.
-- `turns`: { x, d, reach } for each closed end, where it goes on along the side wall and is lost in the dark.
local function cornice(q, w, top, from, to, turns)
  shade_under(q, 0, w, top - CROWN, 26, 130)
  local swag = (to - from) / math.max(1, math.floor((to - from) / SWAG + 0.5))
  local function garland(x) return (x - from) / swag end
  local low = top - GARLAND_TOP - swag / GARLAND_ASPECT
  q.fade_up(0, top - CROWN, w, top, CREAM_LOW, CREAM)
  q.rect(M.FLAT, 0, top - 17, w, top - 15, CREAM_LOW)
  q.rect(M.FLAT, 0, top - CROWN, w, top - CROWN + 3, CREAM_LINE)
  q.rect(M.GARLAND, 0, low, w, top - GARLAND_TOP, WHITE, { garland(0), 0, garland(w), 0, garland(w), 1, garland(0), 1 })
  for _, t in ipairs(turns) do
    local x, d, far = t[1], t[2], t[1] - t[2] * t[3]
    for _, part in ipairs { { x + d * TURN, x, TURNED, AT_END }, { x, far, AT_END, 1 } } do
      local i, o, near, away = part[1], part[2], part[3], part[4]
      -- Cream in shade goes warm, as grey it would look like another material.
      local function shaded(c, by) return by == 1 and OUTSIDE or { c[1] * (1 - 0.95 * by), c[2] * (1 - 1.3 * by), c[3] * (1 - 1.35 * by), 1 } end
      local function band(y0, y1, c) slope(q, M.FLAT, i, o, y0, y1, y0, y1, shaded(c, near), shaded(c, away)) end
      band(top - CROWN, top, CREAM_LOW)
      band(top - 15, top, CREAM)
      band(top - CROWN, top - CROWN + 3, CREAM_LINE)
      local function dim(by) return { 1 - by, 1 - by, 1 - by, math.min(1, 2 * (1 - by)) } end
      slope(q, M.GARLAND, i, o, low, top - GARLAND_TOP, low, top - GARLAND_TOP, dim(near), dim(away),
        function(px, py) return garland(px), (py - low) / (top - GARLAND_TOP - low) end)
    end
    -- Its shade on that wall thins out with it.
    local shade = rgb(DARK, 0.5)
    q.rect(M.FLAT, math.min(x, far), top - CROWN - 100, math.max(x, far), top - CROWN, clear(shade), nil, clear(shade), d > 0 and shade or clear(shade), d > 0 and clear(shade) or shade)
  end
end

-- A round-topped opening w wide around x, from `foot` to `top`, its curve `drop` high.
local STEPS = 18
local function opening(q, x, w, foot, top, drop)
  local o, spring = { x0 = x - w / 2, x1 = x + w / 2, spring = top - drop }, top - drop
  -- Along the curve, from `from` to `to` further out than the opening's edge.
  function o.band(from, to, c0, c1)
    local function at(by, i)
      local a = math.pi * (1 - i / STEPS)
      return x + (w / 2 + by) * math.cos(a), spring + (drop + by) * math.sin(a)
    end
    c1 = c1 or c0
    for i = 0, STEPS - 1 do
      local ax, ay = at(from, i)
      local bx, by = at(from, i + 1)
      local cx, cy = at(to, i + 1)
      local dx, dy = at(to, i)
      q.four(M.FLAT, { ax, ay, bx, by, cx, cy, dx, dy }, { c0, c0, c1, c1 })
    end
  end
  -- All of it in one colour.
  function o.fill(c)
    q.rect(M.FLAT, o.x0, foot, o.x1, spring, c)
    for i = 0, STEPS / 2 - 1 do
      local a, b = math.pi * i / STEPS, math.pi * (i + 1) / STEPS
      local ax, ay, bx, by = w / 2 * math.cos(a), spring + drop * math.sin(a), w / 2 * math.cos(b), spring + drop * math.sin(b)
      q.four(M.FLAT, { x - ax, ay, x + ax, ay, x + bx, by, x - bx, by }, { c, c, c, c })
    end
  end
  return o
end

-- A softly rounded plaster arch, and the next room beyond it: its floor running `back` to its wall. `dim`: how dark it is in there.
local TRIM, INNER, SHADE = 18, 5, 36
local function arch(q, run, x, w, foot, top, back, dim)
  local o = opening(q, x, w, foot, top, 0.39 * w)
  local x0, x1, spring, far = o.x0, o.x1, o.spring, foot + back
  -- The wallpaper already on the wall shows inside the curve: only the floor and the skirting are the next room's.
  boards(q, run + 300, x0, x1, far, foot)
  skirting(q, run + 300, x0, x1, far)
  if dim then o.fill(rgb(DARK, dim)) end
  glow(q, x, foot + 125, 90, 95, 0.12, x0, foot, x1, top)
  -- The shade of the wall's thickness inside.
  local deep = rgb(DARK, 0.62)
  o.band(-SHADE, 0, clear(deep), deep)
  q.fade_right(x0, foot, x0 + SHADE, spring, deep, clear(deep))
  q.fade_right(x1 - SHADE, foot, x1, spring, clear(deep), deep)
  o.band(TRIM - 1.5, TRIM, CREAM_LINE)
  o.band(INNER, TRIM - 1.5, CREAM)
  o.band(1, INNER, CREAM_LOW)
  o.band(0, 1, CREAM_LINE)
  for _, side in ipairs { { x0, -1 }, { x1, 1 } } do
    local e, d = side[1], side[2]
    local function post(from, to, c, y0, y1) q.rect(M.FLAT, math.min(e + d * from, e + d * to), y0, math.max(e + d * from, e + d * to), y1, c) end
    post(0, TRIM, CREAM_LINE, foot, spring)
    post(1, INNER, CREAM_LOW, foot, spring)
    post(INNER, TRIM - 1.5, CREAM, foot, spring)
    post(-0.5, TRIM + 4, CREAM_LINE, foot, foot + 24)
    post(1, TRIM + 2.5, CREAM, foot + 1.5, foot + 22.5)
  end
end

-- The way out over the front of the floor: light falls in through it, as wide as an arch at the front and lost before the
-- wall. The name and arrows in it are main/signs/signs.script's.
local SPILL = { near = 0.38, front = -52, slope = 0.3, soft = 26 } -- its strength, and from where down it no longer grows
local function spill(q, x, w, floor, foot, bottom)
  local lit, none = rgb(LIGHT, SPILL.near), rgb(LIGHT, 0)
  local front = floor + SPILL.front
  local function half(y) return w / 2 + (floor - y) * SPILL.slope end
  local function part(y0, y1, low, high)
    local a, b = half(y0), half(y1)
    q.four(M.FLAT, { x - a, y0, x + a, y0, x + b, y1, x - b, y1 }, { low, low, high, high })
    q.four(M.FLAT, { x - a - SPILL.soft, y0, x - a, y0, x - b, y1, x - b - SPILL.soft, y1 }, { none, low, high, none })
    q.four(M.FLAT, { x + a, y0, x + a + SPILL.soft, y0, x + b + SPILL.soft, y1, x + b, y1 }, { low, none, none, high })
  end
  part(front, foot, lit, none)
  part(bottom, front, lit, lit)
end

-- The stair's picture (assets/hall/red-stair.png), from its middle: its last step's height, and half its width there and at its foot.
local STEP_TOP, SLIM, BROAD, STAIR_FOOT = 392, 130, 186, -12
-- The doorway at the head of a climb, between the stair's top posts and under the tinsel; heights above the ground floor.
M.STAIR_DOOR = { w = 200, foot = STEP_TOP, top = 600, trim = TRIM }

-- What a stair standing in front of the wall takes from the light.
local function stair_shade(q, x)
  local dark = rgb(DARK, 0.42)
  for _, d in ipairs { -1, 1 } do
    local foot, top = x + d * (BROAD - 6), x + d * (SLIM - 6)
    if d < 0 then q.four(M.FLAT, { foot - 34, STAIR_FOOT, foot, STAIR_FOOT, top, STEP_TOP, top - 34, STEP_TOP }, { clear(dark), dark, dark, clear(dark) })
    else q.four(M.FLAT, { foot, STAIR_FOOT, foot + 34, STAIR_FOOT, top + 34, STEP_TOP, top, STEP_TOP }, { dark, clear(dark), clear(dark), dark }) end
  end
  q.fade_up(x - BROAD, STAIR_FOOT - 14, x + BROAD, STAIR_FOOT, clear(dark), dark)
end

-- The end of a floor, seen beside the open hall under the balcony: a beam `d` inwards from x, and its shade on the boards.
local function floor_end(q, x, d, top, bottom)
  local dark, wide = rgb(DARK, 0.5), 11
  local function bar(from, to, c) q.rect(M.FLAT, math.min(x + d * from, x + d * to), bottom, math.max(x + d * from, x + d * to), top, c) end
  local a, b = x + d * wide, x + d * (wide + 90)
  if d < 0 then q.fade_right(b, bottom, a, top, clear(dark), dark) else q.fade_right(a, bottom, b, top, dark, clear(dark)) end
  bar(0, wide, RAIL_LOW)
  bar(0, 3, RAIL_DEEP)
  bar(wide - 2, wide, RAIL)
end

-- The opening in the upper room's floor that the stair comes up through: it widens towards the viewer as the stair does.
local function stairwell(q, x, bottom)
  local rim, half, slope = 9, SLIM + 30, (BROAD - SLIM) / (STEP_TOP - STAIR_FOOT)
  local wide = half + slope * (STEP_TOP - bottom)
  local function slab(by, top, low, high)
    q.four(M.FLAT, { x - wide - by, bottom, x + wide + by, bottom, x + half + by, top, x - half - by, top }, { low, low, high, high })
  end
  local dark = rgb(DARK, 0.22)
  q.fade_up(x - half - rim, STEP_TOP + rim, x + half + rim, STEP_TOP + rim + 12, dark, clear(dark))
  slab(rim, STEP_TOP + rim, RAIL_LOW, RAIL)
  slab(rim - 6, STEP_TOP + rim - 6, RAIL_DEEP, RAIL_DEEP)
  slab(0, STEP_TOP, rgb(DARK), rgb("#4a2018"))
end

-- The balcony's wooden rail: a mesh of its own, in front of whoever stands behind it.
local STEP, WIDE, POST = 46, 9, rgb("#bb774a")
function M.rail(plan)
  local r = plan.rail
  local q = canvas(plan.by_id[r.room])
  local y, x0 = r.y / U, plan.by_id[r.room].x0
  local function bar(a, b, low, high, top)
    local mid = low + (high - low) * 0.6
    q.fade_up(a, low, b, mid, RAIL_LOW, RAIL)
    q.fade_up(a, mid, b, high, RAIL, top)
  end
  for _, part in ipairs { { r.x0, r.gap0 }, { r.gap1, r.x1 } } do
    local a, b = (part[1] - x0) / U, (part[2] - x0) / U
    local n = math.max(1, math.floor((b - a) / STEP + 0.5))
    for i = 1, n do
      local x = a + (b - a) * (i - 0.5) / n - WIDE / 2
      q.fade_right(x, y + 4, x + WIDE * 0.35, y + 62, RAIL, POST)
      q.fade_right(x + WIDE * 0.35, y + 4, x + WIDE, y + 62, POST, RAIL_LOW)
    end
    bar(a, b, y - 7.5, y + 4.5, RAIL)
    bar(a, b, y + 62, y + 76.5, RAIL_TOP)
  end
  -- A post at its left end, where the room beside may have no balcony.
  q.fade_right(0, y - 7.5, 5, y + 76, RAIL_TOP, RAIL)
  q.fade_right(5, y - 7.5, 18, y + 76, RAIL_DEEP, RAIL_LOW)
  q.rect(M.FLAT, 0, y + 72, 22, y + 79, RAIL_TOP)
  return q.quads
end

-- assets/hall/red-stair.png, wherever a stair is seen: { room, x, y, w, h }, in world units. Its middle is half-way
-- between where feet start on it and where they end, which is also the middle of the gap in the rail.
function M.stairs(plan)
  local out = {}
  for _, s in ipairs(plan.stairs) do
    local x = (s.x + s.top_x - s.shift) / 2
    local function put(room, at) out[#out + 1] = { room = room, x = at, y = s.y + 233 * U, w = 373 * U, h = 491 * U } end
    put(s.room, x)
    if s.to ~= s.room then put(s.to, x + s.shift) end
  end
  return out
end

-- `lights`: { room, x, bottom, h } for each hung painting. Returns each room as { id, x0, x1, quads, ceiling }: `ceiling`,
-- in the hall with a balcony, is the cornice of its ground floor, only there while the visitor is down there.
function M.build(plan, lights)
  local run, ends = runs(plan)
  -- Pools of light, by the floor they are on: { room, x along the run, y, rx, ry, alpha }.
  local pools = {}
  local function pool(id, x, y, rx, ry, alpha)
    local room = plan.by_id[id]
    pools[#pools + 1] = { room = room, x = run[id] + (x - room.x0) / U, y = y / U, rx = rx, ry = ry, alpha = alpha,
      level = room.balcony and y >= room.balcony and room.balcony or room.y0 }
  end
  for _, l in ipairs(lights) do pool(l.room, l.x, l.bottom + l.h / 2, 400, 360, 0.14) end
  for _, s in ipairs(plan.sconces) do pool(s.room, s.x, s.y, 220, 230, 0.13) end
  local function closed(room)
    local first, last = ends(room, room.y0)
    local left, right = first == room, last == room
    if room.balcony then
      local a, b = ends(room, room.balcony)
      left, right = left and a == room, right and b == room
    end
    return left, right
  end
  -- How far past a closed end is this room's to draw in. Where the next room's end is closed too they share the gap; a
  -- narrow one goes mostly to the right-hand end, which the view passes when the chat covers that side of the screen.
  local function beyond(l, r)
    local gap = (r.x0 - l.x1) / U
    local _, l_closed = closed(l)
    if l_closed and closed(r) then
      local right = math.max(gap / 2, math.min(gap - 210, 620))
      return right, gap - right - 10
    end
    return gap - 20, gap - 20
  end
  local out = {}
  for i, room in ipairs(plan.rooms) do
    local q, w, at = canvas(room), (room.x1 - room.x0) / U, run[room.id]
    local base, top = room.y0 / U, room.y1 / U
    local left, right = closed(room)
    -- The dark beyond a closed wall, short of the next room.
    local before, after = plan.rooms[i - 1], plan.rooms[i + 1]
    local low, high = base - DEEP, top + ABOVE
    local turns = {}
    q.rect(M.FLAT, 0, top, w, high, OUTSIDE)
    if left then
      local room_for = before and select(2, beyond(before, room)) or PITCH / 2
      q.rect(M.FLAT, -room_for, low, 0, high, OUTSIDE)
      turns[#turns + 1] = { 0, 1, math.min(PAST, room_for) }
    end
    if right then
      local room_for = after and beyond(room, after) or PITCH / 2
      q.rect(M.FLAT, w, low, w + room_for, high, OUTSIDE)
      turns[#turns + 1] = { w, -1, math.min(PAST, room_for) }
    end
    -- One floor of the room: its wall up to `ceil`, its boards down to `bottom`, and what is on them.
    local function storey(y, ceil, bottom)
      local floor, foot = y / U, y / U + FOOT
      local from, to = ends(room, y)
      paper(q, at, 0, foot + SKIRT, w, ceil)
      for _, p in ipairs(pools) do
        local x = p.x - at
        if p.level == y and x + p.rx > 0 and x - p.rx < w and ends(p.room, y) == from then
          glow(q, x, p.y, p.rx, p.ry, p.alpha, 0, foot + SKIRT, w, ceil)
        end
      end
      boards(q, at, 0, w, foot, bottom)
      local dark = rgb(DARK, 0.42)
      q.fade_up(0, foot - 75, w, foot, clear(dark), dark)
      skirting(q, at, 0, w, foot)
      -- Past the room's end the wall is one from the ground floor to the top: a balcony ends with the room.
      for _, t in ipairs(turns) do
        if y == room.y0 then side_wall(q, at, t[1], t[2], foot, ceil, bottom, t[3], top) else side_wall(q, at, t[1], t[2], foot, ceil, bottom, 0) end
      end
      for _, p in ipairs(plan.portals) do
        if p.room == room.id and p.y == y then
          local x = (p.x - room.x0) / U
          if p.kind == "arch" then arch(q, at, x, p.w / U, foot, floor + p.h / U, 57)
          elseif p.kind == "runner" then spill(q, x, p.w / U, floor, foot, bottom) end
        end
      end
      return run[from.id] - at, run[to.id] + (to.x1 - to.x0) / U - at
    end
    local ceiling
    local from, to = storey(room.y0, room.balcony and UP - EDGE or top, low)
    if room.balcony then
      local c = canvas(room)
      cornice(c, w, HIGH, from, to, turns)
      ceiling = c.quads
      from, to = storey(room.balcony, top, UP - EDGE)
      -- The balcony's edge, and its shade on the wall below.
      shade_under(q, 0, w, UP - EDGE, 34, 150, 120)
      q.rect(M.FLAT, 0, UP - EDGE, w, UP - EDGE + 3, RAIL_DEEP)
    end
    -- Where the floor runs on into a balcony there is nothing below that: the boards end in a beam.
    for _, j in ipairs(plan.joins) do
      if j.left == room.id and plan.by_id[j.right].balcony == j.y then floor_end(q, w, -1, UP - EDGE, low) end
      if j.right == room.id and plan.by_id[j.left].balcony == j.y then floor_end(q, 0, 1, UP - EDGE, low) end
    end
    for _, s in ipairs(plan.stairs) do
      local x = (s.x + s.top_x - s.shift) / 2
      if s.room == room.id then
        x = (x - room.x0) / U
        if s.to ~= s.room then arch(q, at, x, M.STAIR_DOOR.w, STEP_TOP, M.STAIR_DOOR.top, 26, 0.5) end
        stair_shade(q, x)
      elseif s.to == room.id then stairwell(q, (x + s.shift - room.x0) / U, low) end
    end
    cornice(q, w, top, from, to, turns)
    out[#out + 1] = { id = room.id, x0 = room.x0, x1 = room.x1, quads = q.quads, ceiling = ceiling }
  end
  return out
end

return M

-- The pond's living layer, ported from apps/web/src/features/rooms/pond/ambience.ts: light on the water, fish
-- under it and a koi leaping, rings, pads riding the water, ~110 tufts and wildflowers and three reed beds
-- leaning with the breeze, sun rays, pollen, falling petals, the gate's twinkling stars, glow and motes, the
-- journal book's glow, butterflies, the vignette and two rows of near grass sliding past.
-- Same seed (20241110) and the same order of draws as the web, so everything stands where it does there.
-- No Defold calls: M.new builds { items }, M.update moves them; main/pond/pond.script draws each item as a
-- sprite (img in assets/pond/pond_ambience.atlas, add = additive, water = the glints material).
-- Item fields: x, y (its centre, or its root when rooted), z, w, h (w < 0 mirrors), rot (radians), r, g, b, a.
local W = require "lua.pondwalk"
local Fx = require "lua.hall_fx"

local M = {}

M.SEED = 20241110
-- layout.json water (fractions of the painting).
M.WATER = { { 0.35, 0.67 }, { 0.5, 0.665 }, { 0.68, 0.67 }, { 0.745, 0.68 }, { 0.78, 0.69 }, { 0.799, 0.7 }, { 0.79, 0.72 },
  { 0.793, 0.74 }, { 0.808, 0.76 }, { 0.816, 0.78 }, { 0.804, 0.8 }, { 0.77, 0.82 }, { 0.68, 0.84 }, { 0.61, 0.85 },
  { 0.5, 0.854 }, { 0.39, 0.85 }, { 0.31, 0.84 }, { 0.25, 0.82 }, { 0.23, 0.8 }, { 0.225, 0.78 }, { 0.214, 0.76 },
  { 0.203, 0.74 }, { 0.225, 0.72 }, { 0.275, 0.71 }, { 0.279, 0.69 }, { 0.3, 0.68 } }
M.CATTAIL_ASPECT = 846 / 655
M.FRONT_ROWS = { { width = 3.5, height = 1.12, slide = -0.2, sink = 0.12 }, { width = 3.1, height = 0.8, slide = -0.38, sink = 0.09 } }

local function hex(s)
  return tonumber(s:sub(2, 3), 16) / 255, tonumber(s:sub(4, 5), 16) / 255, tonumber(s:sub(6, 7), 16) / 255
end

function M.inside_polygon(points, x, y)
  local inside, j = false, #points
  for i = 1, #points do
    local xi, yi, xj, yj = points[i][1], points[i][2], points[j][1], points[j][2]
    if (yi > y) ~= (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi then inside = not inside end
    j = i
  end
  return inside
end

local function smoothstep(e0, e1, x)
  local t = math.max(0, math.min(1, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
end

local function clamp(v, lo, hi) return math.max(lo, math.min(hi, v)) end

local BOX = { left = math.huge, right = -math.huge, top = math.huge, bottom = -math.huge }
for _, p in ipairs(M.WATER) do
  BOX.left, BOX.right = math.min(BOX.left, p[1]), math.max(BOX.right, p[1])
  BOX.top, BOX.bottom = math.min(BOX.top, p[2]), math.max(BOX.bottom, p[2])
end
M.WATER_BOX = BOX

local function static_landmarks()
  local out = {}
  for _, lm in ipairs(W.LANDMARKS) do if not lm.door then out[#out + 1] = lm end end
  return out
end

-- still: reduced motion (no petals, motes, butterflies; nothing moves). ground defaults to the pond's own.
function M.new(still, ground)
  ground = ground or { min_x = W.MIN_X, max_x = W.MAX_X }
  local SW, SH, groundY, feet = W.SCENE_WIDTH, W.SCENE_HEIGHT, W.GROUND_Y, W.LAYOUT.scene.feet
  local yAt = W.y_at
  local random = Fx.random(M.SEED)
  local items = {}
  local function item(img, o)
    local it = { img = img, x = 0, y = 0, z = o.z or 0, w = 1, h = 1, rot = 0, r = 1, g = 1, b = 1, a = o.a or 1,
      add = o.add, rooted = o.rooted }
    if o.colour then it.r, it.g, it.b = hex(o.colour) end
    items[#items + 1] = it
    return it
  end
  local LMS = static_landmarks()
  local function fraction_of(x, depth) return x / SW, feet - W.lift_at(depth) / SH end
  local function in_water(x, depth, margin)
    margin = margin or 0.012
    local fx, fy = fraction_of(x, depth)
    for _, d in ipairs({ { 0, 0 }, { margin, 0 }, { -margin, 0 }, { 0, margin * 1.5 }, { 0, -margin * 1.5 } }) do
      if M.inside_polygon(M.WATER, fx + d[1], fy + d[2]) then return true end
    end
    return false
  end
  local function on_path(x, depth)
    for _, lm in ipairs(LMS) do
      local p = lm.path
      if p and depth > -0.25 and math.abs(x - W.path_x(p, math.max(0, depth))) < (p.width / 2) * W.scale_at(math.max(-0.4, depth)) + 0.35 then return true end
    end
    return false
  end
  local function under_prop(x, depth)
    for _, lm in ipairs(LMS) do
      local reach = lm.width * W.scale_at(lm.depth) / 2 + 0.35
      if lm.kind == "exit" then
        if math.abs(x - lm.x) < reach + 0.5 then return true end
      else
        local left = lm.kind == "fishmonger" and reach * 1.7 or reach
        if depth > lm.depth * 0.72 and x > lm.x - left and x < lm.x + reach then return true end
      end
    end
    return false
  end

  -- Props stand on the lawn rather than floating over it.
  for _, lm in ipairs(LMS) do
    local s = W.scale_at(lm.depth)
    local width = lm.width * s * (lm.kind == "exit" and 1.15 or 1.1)
    local sh = item("amb-shadow", { a = 0.9, z = -0.26 })
    sh.w, sh.h, sh.x, sh.y = width, width * 0.2, lm.x, groundY + W.lift_at(lm.depth) + 0.03 * s
  end

  -- Light moving on the water (the glints shader over the water's mask).
  local centre = { x = (BOX.left + BOX.right) / 2 * SW, y = yAt((BOX.top + BOX.bottom) / 2) }
  local radius = { x = (BOX.right - BOX.left) / 2 * SW, y = (BOX.bottom - BOX.top) / 2 * SH }
  local water = item("amb-water", { z = -0.45 })
  water.water = true
  water.x, water.y, water.w, water.h = centre.x, centre.y, radius.x * 2, radius.y * 2
  water.centre, water.radius = centre, radius

  local function water_point(spread)
    spread = spread or 0.62
    for _ = 1, 20 do
      local angle = random() * math.pi * 2
      local reach = math.sqrt(random()) * spread
      local x = centre.x + math.cos(angle) * radius.x * reach
      local y = centre.y + math.sin(angle) * radius.y * reach
      if M.inside_polygon(M.WATER, x / SW, feet - (y - groundY) / SH) then return { x = x, y = y } end
    end
    return { x = centre.x, y = centre.y }
  end
  local function water_scale(y) return 0.72 + 0.28 * (1 - (y - (centre.y - radius.y)) / (radius.y * 2)) end

  local swimmers = {}
  for index = 0, 4 do
    local mesh = item("amb-fish", { a = 0.3, z = -0.46 })
    local home = water_point(0.5)
    swimmers[#swimmers + 1] = { mesh = mesh, home = home, reach_x = 0.7 + random() * 1.3, reach_y = 0.06 + random() * 0.14,
      speed = (0.1 + random() * 0.12) * (index % 2 == 1 and 1 or -1), phase = random() * math.pi * 2, size = 0.42 + random() * 0.3 }
  end
  local rings = {}
  for _ = 1, 6 do rings[#rings + 1] = { mesh = item("amb-ring", { a = 0, z = -0.44 }), age = 9, size = 1 } end
  local koi = item("amb-koi", { a = 0, z = -0.33 })
  local leap = { age = 9, from = { x = 0, y = 0 }, way = 1, height = 0.5, wait = 5 + random() * 4 }

  -- Smaller pads keep the big lily company (the lily itself is the room's own sprite: see M.lily).
  -- The owner's two small-pad designs alternate round the big pad, so the cluster and the notched
  -- single pad take turns; each keeps its own trimmed aspect instead of being stretched to the old art's.
  local SMALL_PADS = {
    { img = "lily-small", aspect = 513 / 273 },
    { img = "lily-variety", aspect = 512 / 270 },
  }
  local pads = {}
  for index, pad in ipairs({ { x = 0.262, y = 0.772, w = 0.062, flip = -1 }, { x = 0.432, y = 0.702, w = 0.05, flip = 1 },
    { x = 0.468, y = 0.812, w = 0.07, flip = -1 }, { x = 0.762, y = 0.735, w = 0.046, flip = 1 } }) do
    local art = SMALL_PADS[(index - 1) % #SMALL_PADS + 1]
    local mesh = item(art.img, { z = -0.36 })
    mesh.props = true -- drawn from the props atlas
    local width = pad.w * SW
    mesh.w, mesh.h, mesh.x = width * pad.flip, width / art.aspect, pad.x * SW
    pads[#pads + 1] = { mesh = mesh, y = yAt(pad.y), phase = (index - 1) * 1.7, sway = 0.012 }
  end
  local lily = { y = 0, phase = 4.2, sway = 0.016, dy = 0, rot = 0 }

  -- Grass, wildflowers and reeds that lean with the breeze; plants gather in drifts with open lawn between.
  local TUFTS = { "amb-tuft-0", "amb-tuft-1", "amb-tuft-2", "amb-tuft-3", "amb-tuft-4", "amb-tuft-5", "amb-tuft-6" }
  -- The owner's three hand-drawn blooms replace the painted ones, on the same stems and at the same spots.
  -- {x, y, width} in the 256 px tuft art; the blossoms are their own sprites so the breeze can turn them.
  local FLOWER_SLOTS = {
    ["amb-tuft-2"] = { { 87, 134, 34 } },
    ["amb-tuft-3"] = { { 63.5, 135, 47 }, { 186, 140.5, 48 } },
    ["amb-tuft-4"] = { { 98.5, 109, 37 }, { 148, 152, 46 }, { 165, 145, 40 } },
    ["amb-tuft-6"] = { { 86.5, 123.5, 50 } },
  }
  local FLOWERS = { { img = "flower-pink", aspect = 96 / 89 }, { img = "flower-blue", aspect = 96 / 89 },
    { img = "flower-lilac", aspect = 96 / 84 } }
  local drifts = {}
  for i = 1, 26 do
    drifts[i] = { x = ground.min_x - 1.4 + random() * (ground.max_x - ground.min_x + 2.6), depth = -0.2 + math.pow(random(), 0.8) * 1.25,
      flowers = random() < 0.6 }
  end
  local spots = {}
  local attempt = 0
  while attempt < 1600 and #spots < 110 do
    local drift = drifts[attempt % #drifts + 1]
    attempt = attempt + 1
    local x = drift.x + (random() - 0.5) * 1.9
    local depth = drift.depth + (random() - 0.5) * 0.3
    local ok = not (depth < -0.22 or depth > 1.08) and not (in_water(x, depth, 0.02) or on_path(x, depth) or under_prop(x, depth))
    if ok then
      for _, s in ipairs(spots) do
        if math.abs(s.x - x) < 0.3 and math.abs(s.depth - depth) < 0.07 then ok = false; break end
      end
    end
    if ok and not drift.flowers and random() < 0.75 then ok = false end
    if ok then
      local map
      if drift.flowers then map = TUFTS[math.floor(random() * #TUFTS) + 1] else map = random() < 0.5 and TUFTS[1] or TUFTS[2] end
      spots[#spots + 1] = { x = x, depth = depth, size = 0.5 + random() * 0.3, map = map, reed = false }
    end
  end
  for _, bed in ipairs({ { 0.205, 0.748 }, { 0.315, 0.676 }, { 0.805, 0.748 } }) do
    local lift = (feet - bed[2]) * SH
    spots[#spots + 1] = { x = bed[1] * SW + (random() - 0.5) * 0.08, depth = W.depth_at_lift(lift), size = 0.95 + random() * 0.35, map = "amb-cattail", reed = true }
  end
  -- Array.sort is stable: equal depths keep their order.
  for i, s in ipairs(spots) do s.order = i end
  table.sort(spots, function(a, b) if a.depth ~= b.depth then return a.depth > b.depth end return a.order < b.order end)
  local plants = {}
  for index, spot in ipairs(spots) do
    local mesh = item(spot.map, { rooted = true, z = -0.29 + (index - 1) * 0.0002 })
    local s = W.scale_at(spot.depth)
    local width = spot.size * s * (random() < 0.5 and -1 or 1)
    mesh.w, mesh.h = width, math.abs(width) * (spot.reed and M.CATTAIL_ASPECT or 1)
    mesh.x, mesh.y = spot.x, groundY + W.lift_at(spot.depth) - 0.03 * s
    local flowers = {}
    for k, slot in ipairs(FLOWER_SLOTS[spot.map] or {}) do
      local art = FLOWERS[(index + k) % #FLOWERS + 1]
      local bloom = item(art.img, { z = mesh.z + 0.0001 })
      local fw = slot[3] / 256 * math.abs(width) * 1.06
      bloom.w, bloom.h = fw, fw / art.aspect
      -- The bloom rides its stem: a local offset turned by the plant's own lean.
      bloom.lx = (slot[1] / 256 - 0.5) * width
      bloom.ly = (1 - slot[2] / 256) * math.abs(width)
      bloom.x, bloom.y = mesh.x + bloom.lx, mesh.y + bloom.ly
      flowers[k] = bloom
    end
    plants[#plants + 1] = { mesh = mesh, phase = random() * math.pi * 2, bend = spot.reed and 0.05 or 0.075, x = spot.x, depth = spot.depth,
      flowers = flowers }
  end

  -- Sun through the canopy.
  local rays = {}
  local x = ground.min_x - 1
  while x < ground.max_x + 2 do
    local mesh = item("amb-ray", { add = true, colour = "#fff0b8", a = 0, z = -0.31 })
    local lean = 0.34 + (random() - 0.5) * 0.06
    mesh.w, mesh.h, mesh.x, mesh.y, mesh.rot = 1.1 + random() * 1.7, SH * 0.78, x, yAt(0.36), lean
    rays[#rays + 1] = { mesh = mesh, phase = random() * math.pi * 2, strength = 0.15 + random() * 0.13, lean = lean }
    x = x + 1.5 + random() * 1.7
  end

  -- Pollen drifting through the light.
  local motes = {}
  for _ = 1, still and 0 or 54 do
    local colour = random() < 0.5 and "#fff6c8" or "#ffffff"
    local size = 0.04 + random() * 0.07
    local m = { mesh = item("amb-glow", { add = true, colour = colour, z = -0.16 }), size = size,
      x = ground.min_x - 2 + random() * (ground.max_x - ground.min_x + 4), y = groundY + 0.2 + random() * 4.4,
      rise = 0.03 + random() * 0.07, drift = 0.05 + random() * 0.1, phase = random() * math.pi * 2, glow = 0.35 + random() * 0.5 }
    motes[#motes + 1] = m
  end

  -- Blossom shaken loose from the trees.
  local TINTS = { "#ff9cc0", "#ffc4d8", "#f77fae", "#ffe3ec" }
  local span = ground.max_x - ground.min_x + 5
  local petals = {}
  local function start(petal, fresh)
    petal.x = ground.min_x - 2.5 + random() * span
    petal.land = groundY - 0.2 + random() * (W.FAR_LIFT + 0.3)
    petal.y = fresh and petal.land + random() * 5 or yAt(0.08 + random() * 0.36)
    petal.fall = 0.28 + random() * 0.3
    petal.drift = 0.12 + random() * 0.22
    petal.phase = random() * math.pi * 2
    petal.size = 0.07 + random() * 0.06
    petal.rest = 0
  end
  for _ = 1, still and 0 or 30 do
    local petal = { mesh = item("amb-petal", { colour = TINTS[math.floor(random() * #TINTS) + 1], a = 0, z = -0.15 }) }
    start(petal, true)
    petals[#petals + 1] = petal
  end

  -- The gate back to the museum: stars twinkling in its doorway (its sign swings in pond.script).
  local gate
  for _, lm in ipairs(LMS) do if lm.kind == "exit" then gate = lm end end
  local gate_h = gate.width / gate.aspect
  -- Fractions of the door's sprite, so the glow and sparkles follow the owner's wider redraw.
  local function gate_at(fx, fy) return gate.x + (fx - 0.5) * gate.width, groundY + (1 - fy) * gate_h end
  local door_glow = item("amb-glow", { add = true, colour = "#8d86ff", a = 0.2, z = -0.195 })
  door_glow.x, door_glow.y = gate_at(0.5, 1010 / 1369)
  door_glow.w, door_glow.h = (470 / 920) * gate.width, (900 / 1369) * gate_h
  local stars = {}
  for index, s in ipairs({ { 326, 668, 26 }, { 582, 808, 34 }, { 352, 1018, 22 }, { 562, 1098, 16 }, { 482, 598, 14 }, { 300, 880, 12 },
    { 600, 610, 10 }, { 532, 648, 5 }, { 310, 858, 5 }, { 442, 918, 4 }, { 612, 968, 5 }, { 392, 1168, 4 }, { 520, 1230, 5 }, { 330, 1250, 4 } }) do
    local big = s[3] > 8
    local mesh = big and item("amb-star", { z = -0.19 }) or item("amb-glow", { colour = "#fff3d2", z = -0.19 })
    mesh.x, mesh.y = gate_at(s[1] / 920, s[2] / 1369)
    stars[#stars + 1] = { mesh = mesh, size = (s[3] / 920) * (big and 2 or 3.2) * gate.width, phase = (index - 1) * 2.4,
      speed = 0.9 + ((index - 1) % 4) * 0.35 }
  end
  local gate_motes = {}
  for _ = 1, still and 0 or 7 do
    gate_motes[#gate_motes + 1] = { mesh = item("amb-glow", { add = true, colour = "#cfc8ff", a = 0, z = -0.188 }),
      px = (250 + random() * 420) / 920, t = random(), speed = 0.05 + random() * 0.06, phase = random() * 6,
      size = ((16 + random() * 16) / 920) * gate.width }
  end
  local gate_petals = {}
  for _ = 1, still and 0 or 6 do
    gate_petals[#gate_petals + 1] = { mesh = item("amb-petal", { colour = TINTS[math.floor(random() * #TINTS) + 1], a = 0, z = -0.15 }),
      x = 0, y = 0, land = 0, phase = random() * 6, wait = random() * 6, size = 0.06 + random() * 0.04, drift = 0 }
  end

  -- The open book on the stump glows warm; the unsteady flame sits over its page.
  local journal
  for _, lm in ipairs(LMS) do if lm.kind == "fishdex" then journal = lm end end
  local jw = journal.width * W.scale_at(journal.depth)
  local lx = journal.x
  local ly = groundY + W.lift_at(journal.depth) + (1 - 0.32) * (jw / journal.aspect)
  local lantern = item("amb-glow", { add = true, colour = "#ffc45e", a = 0.5, z = -0.19 })
  local flame = item("amb-glow", { add = true, colour = "#fff2b0", a = 0.7, z = -0.189 })
  lantern.x, lantern.y, flame.x, flame.y = lx, ly, lx, ly

  -- Butterflies wander between the flowers.
  local flutter = {}
  local FLIES = { { -3.3, "#fff8ec" }, { 2.9, "#ffe58a" }, { 8.9, "#c9b5f5" }, { 11.4, "#ffb3cf" }, { 5.6, "#fff8ec" } }
  for i = 1, still and 0 or 5 do
    local home, colour = FLIES[i][1], FLIES[i][2]
    local wings = { item("amb-wing", { colour = colour, z = -0.14 }), item("amb-wing", { colour = colour, z = -0.14 }) }
    flutter[#flutter + 1] = { wings = wings, home = home, x = home + (random() - 0.5) * 2, y = groundY + 0.8 + random() * 1.6,
      vx = 0, vy = 0, goal = { x = home, y = groundY + 1.5 }, ["until"] = 0, phase = random() * 10, size = 0.13 + random() * 0.04 }
  end

  -- The edges of the view fall into shade, and near leaves slide past faster than the garden behind them.
  local vignette = item("amb-vignette", { z = -0.13 })
  local fronts = {}
  for r, row in ipairs(M.FRONT_ROWS) do
    local turn = math.floor(random() * 3)
    local fx = ground.min_x - 6
    while fx < ground.max_x + 8 do
      local mesh = item(("amb-front-%d-%d"):format(r - 1, turn % 3), { rooted = true, z = -0.126 + (r - 1) * 0.002 })
      turn = turn + 1
      fronts[#fronts + 1] = { mesh = mesh, x = fx, phase = fx * 0.9 + (r - 1) * 2.1, width = row.width * (random() < 0.5 and -1 or 1),
        height = row.height * (0.92 + random() * 0.16), slide = row.slide, sink = row.sink }
      fx = fx + row.width * 0.74
    end
  end

  return { still = still, items = items, random = random, clock = 0, swimmers = swimmers, rings = rings, koi = koi, leap = leap,
    next_ripple = 1.5, pads = pads, lily = lily, plants = plants, rays = rays, motes = motes, petals = petals, start = start,
    stars = stars, door_glow = door_glow, gate_motes = gate_motes, gate_petals = gate_petals, gate_at = gate_at, lantern = lantern,
    flame = flame, jw = jw, flutter = flutter, vignette = vignette, fronts = fronts, water = water, centre = centre, radius = radius,
    water_point = water_point, water_scale = water_scale, ground = ground }
end

local function ripple(A, x, y, size)
  local ring
  for _, c in ipairs(A.rings) do if c.age >= 1 then ring = c; break end end
  ring = ring or A.rings[1]
  ring.age, ring.size = 0, size * A.water_scale(y)
  ring.mesh.x, ring.mesh.y = x, y
end

-- now: seconds since the room opened; view = { x, y, w, h } the camera's centre and size in world units.
function M.update(A, now, dt, view)
  local still, random = A.still, A.random
  local step = still and 0 or math.min(dt, 0.05)
  A.clock = A.clock + step
  local clock = A.clock
  local t = still and 0 or now
  local groundY = W.GROUND_Y
  A.water.time = t

  for _, s in ipairs(A.swimmers) do
    local angle = s.phase + t * s.speed
    local y = s.home.y + math.sin(angle * 2) * s.reach_y
    local size = s.size * A.water_scale(y)
    local heading = math.cos(angle) * s.speed >= 0 and 1 or -1
    local m = s.mesh
    m.x, m.y = s.home.x + math.sin(angle) * s.reach_x, y
    m.w, m.h = size * heading * (1 + 0.04 * math.sin(t * 5 + s.phase)), size * 0.5
    local edge = math.abs(m.x - A.centre.x) / A.radius.x
    m.a = 0.3 * (1 - smoothstep(0.62, 0.86, edge))
  end

  local leap = A.leap
  if not still then
    A.next_ripple = A.next_ripple - step
    if A.next_ripple <= 0 then
      local at = A.water_point(0.7)
      ripple(A, at.x, at.y, 0.5 + random() * 0.5)
      A.next_ripple = 1.8 + random() * 3.4
    end
    leap.wait = leap.wait - step
    if leap.wait <= 0 and leap.age >= 1 then
      leap.age = 0
      leap.from = A.water_point(0.45)
      leap.way = random() < 0.5 and -1 or 1
      leap.height = 0.42 + random() * 0.3
      leap.wait = 9 + random() * 12
      ripple(A, leap.from.x, leap.from.y, 0.7)
    end
  end
  for _, ring in ipairs(A.rings) do
    if ring.age >= 1 then ring.mesh.a = 0 else
      ring.age = ring.age + step / 2.2
      local grow = 0.25 + 0.75 * (1 - (1 - ring.age) ^ 2)
      ring.mesh.w, ring.mesh.h = ring.size * grow, ring.size * grow * 0.3
      ring.mesh.a = 0.7 * (1 - ring.age) * math.min(1, ring.age * 8)
    end
  end
  local koi = A.koi
  if leap.age < 1 then
    local was = leap.age
    leap.age = leap.age + step / 0.85
    local k = math.min(1, leap.age)
    local size = 0.5 * A.water_scale(leap.from.y)
    local slope = leap.height * 4 * (1 - 2 * k)
    koi.x, koi.y = leap.from.x + leap.way * 0.6 * k, leap.from.y + leap.height * 4 * k * (1 - k)
    koi.rot = math.atan2(slope, 0.6) * leap.way
    koi.w, koi.h = size * leap.way, size * 0.5
    koi.a = math.min(1, k * 10, (1 - k) * 10)
    if was < 1 and leap.age >= 1 then ripple(A, koi.x, leap.from.y, 0.95) end
  else
    koi.a = 0
  end

  for _, pad in ipairs(A.pads) do
    pad.mesh.y = pad.y + math.sin(t * 0.9 + pad.phase) * pad.sway
    pad.mesh.rot = math.sin(t * 0.6 + pad.phase * 1.3) * 0.018
  end
  local lily = A.lily
  lily.dy, lily.rot = math.sin(t * 0.9 + lily.phase) * lily.sway, math.sin(t * 0.6 + lily.phase * 1.3) * 0.018

  for _, p in ipairs(A.plants) do
    local gust = math.sin(p.x * 0.45 - t * 0.7) * 0.5 + 0.5
    p.mesh.rot = (math.sin(t * 1.5 + p.phase) * 0.45 + gust * gust * 0.9 - 0.2) * p.bend
    local c, s = math.cos(p.mesh.rot), math.sin(p.mesh.rot)
    for _, bloom in ipairs(p.flowers) do
      bloom.x = p.mesh.x + bloom.lx * c - bloom.ly * s
      bloom.y = p.mesh.y + bloom.lx * s + bloom.ly * c
      bloom.rot = p.mesh.rot
    end
  end
  for _, ray in ipairs(A.rays) do
    ray.mesh.a = ray.strength * (0.62 + 0.38 * math.sin(t * 0.32 + ray.phase))
    ray.mesh.rot = ray.lean + math.sin(t * 0.16 + ray.phase) * 0.012
  end

  local g = A.ground
  for _, m in ipairs(A.motes) do
    m.y = m.y + m.rise * step
    m.x = m.x + m.drift * step
    if m.y > groundY + 4.8 then m.y = groundY + 0.1 end
    if m.x > g.max_x + 2 then m.x = g.min_x - 2 end
    m.mesh.x, m.mesh.y = m.x + math.sin(clock * 0.5 + m.phase) * 0.18, m.y
    m.mesh.w, m.mesh.h = m.size, m.size
    m.mesh.a = m.glow * (0.4 + 0.6 * (math.sin(clock * 0.9 + m.phase) * 0.5 + 0.5) ^ 2)
  end

  for _, p in ipairs(A.petals) do
    local mesh = p.mesh
    if p.y > p.land then
      p.y = p.y - p.fall * step
      p.x = p.x + (p.drift + math.sin(clock * 1.4 + p.phase) * 0.3) * step
      mesh.rot = math.sin(clock * 1.7 + p.phase) * 0.9
      mesh.w, mesh.h = p.size * math.cos(clock * 2.3 + p.phase), p.size
      mesh.a = math.min(0.95, (W.y_at(0.02) - p.y) * 2)
    else
      p.rest = p.rest + step
      mesh.w, mesh.h = p.size, p.size * 0.45
      mesh.a = 0.9 * math.max(0, 1 - p.rest / 2.4)
      if p.rest > 2.4 then A.start(p, false) end
    end
    mesh.x, mesh.y = p.x, p.y
  end

  for _, s in ipairs(A.stars) do
    local pulse = math.sin(t * s.speed + s.phase) * 0.5 + 0.5
    local size = s.size * (0.62 + 0.5 * pulse)
    s.mesh.w, s.mesh.h = size, size
    s.mesh.rot = math.sin(t * 0.4 + s.phase) * 0.25
    s.mesh.a = still and 1 or 0.4 + 0.6 * pulse
  end
  A.door_glow.a = 0.16 + 0.1 * math.sin(t * 0.8)
  local flicker = still and 0.6 or 0.55 + 0.25 * math.sin(t * 7.3) * math.sin(t * 3.1 + 1) + 0.2 * math.sin(t * 1.3)
  local ls = A.jw * (0.22 + 0.05 * flicker)
  A.lantern.w, A.lantern.h, A.lantern.a = ls, ls, 0.16 + 0.16 * flicker
  A.flame.w, A.flame.h, A.flame.a = A.jw * 0.05, A.jw * (0.06 + 0.02 * flicker), 0.28 + 0.25 * flicker
  for _, m in ipairs(A.gate_motes) do
    m.t = (m.t + m.speed * step) % 1
    m.mesh.x, m.mesh.y = A.gate_at(m.px + math.sin(clock * 0.9 + m.phase) * 26 / 920, 1300 / 1369 - m.t * 760 / 1369)
    m.mesh.w, m.mesh.h = m.size, m.size
    m.mesh.a = 0.75 * math.sin(m.t * math.pi)
  end
  for _, p in ipairs(A.gate_petals) do
    if p.wait > 0 then
      p.wait = p.wait - step
      p.mesh.a = 0
      if p.wait <= 0 then
        p.x, p.y = A.gate_at((60 + random() * 800) / 920, (120 + random() * 380) / 1369)
        p.land = groundY - 0.15 + random() * 0.3
        p.drift = (random() - 0.3) * 0.3
      end
    else
      p.y = p.y - 0.34 * step
      p.x = p.x + (p.drift + math.sin(clock * 1.5 + p.phase) * 0.28) * step
      p.mesh.x, p.mesh.y = p.x, p.y
      p.mesh.rot = math.sin(clock * 1.8 + p.phase) * 0.9
      p.mesh.w, p.mesh.h = p.size * math.cos(clock * 2.4 + p.phase), p.size
      p.mesh.a = math.min(0.95, (p.y - p.land) * 3)
      if p.y <= p.land then p.wait = 1 + random() * 5 end
    end
  end

  if view then
    local v = A.vignette
    v.x, v.y, v.w, v.h = view.x, view.y, view.w * 1.04, view.h * 1.04
    local floor = view.y - view.h / 2
    for _, f in ipairs(A.fronts) do
      -- The roots stay put while the tips lean with the breeze (the web shears; a turn about the root here).
      local lean = (math.sin(t * 0.8 + f.phase) * 0.035 + math.sin(t * 1.9 + f.phase * 1.7) * 0.012) * f.height
      f.mesh.x, f.mesh.y = f.x + (view.x - f.x) * f.slide, floor - f.sink
      f.mesh.w, f.mesh.h = f.width, f.height
      f.mesh.rot = -math.atan2(lean, f.height)
    end
  end

  for _, fly in ipairs(A.flutter) do
    fly["until"] = fly["until"] - step
    if fly["until"] <= 0 then
      local low = random() < 0.35
      fly.goal = { x = fly.home + (random() - 0.5) * 4.4, y = groundY + (low and 0.25 + random() * 0.4 or 0.9 + random() * 2.1) }
      fly["until"] = 1.6 + random() * 2.8
    end
    fly.vx = fly.vx + ((fly.goal.x - fly.x) * 0.9 - fly.vx * 1.5) * step
    fly.vy = fly.vy + ((fly.goal.y - fly.y) * 0.9 - fly.vy * 1.5) * step
    fly.x, fly.y = fly.x + fly.vx * step, fly.y + fly.vy * step
    local beat = math.sin(clock * 17 + fly.phase)
    local rot = clamp(fly.vx * 0.5, -0.5, 0.5) * -1 + 0.15
    local by = fly.y + beat * 0.02
    for i, wing in ipairs(fly.wings) do
      local side = i == 1 and 1 or -1
      local w = side * fly.size * (0.25 + 0.75 * math.abs(beat))
      -- PlaneGeometry(1, 1.5).translate(0.5, 0, 0): each wing hinges at the body.
      local cx = w / 2
      wing.x, wing.y = fly.x + cx * math.cos(rot), by + cx * math.sin(rot)
      wing.w, wing.h, wing.rot = w, fly.size * 1.5, rot
    end
  end
end

-- Where a rooted item's centre sits: its root plus half its height, turned with it.
function M.centre(it)
  if not it.rooted then return it.x, it.y end
  local h = it.h / 2
  return it.x - h * math.sin(it.rot), it.y + h * math.cos(it.rot)
end

return M

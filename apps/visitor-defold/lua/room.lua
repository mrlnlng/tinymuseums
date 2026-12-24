-- The personal room's scene (apps/web/src/features/rooms/personal/room.ts, themes/cozy.ts and
-- themes/room-light.ts): where each placement stands, the backdrop's strips, and the dark of a dirty room.
-- World units as the web room: y up, the floor's back edge at y = 0. No Defold calls.
local SPEC = require "lua.cozy_spec"
local C = require "lua.config"
local Layout = require "lua.room_layout"
local Advent = require "lua.advent"
local M = { SPEC = SPEC, Layout = Layout }

local FEET_Y = C.character.centerY - C.character.height / 2
local WALL_FOOT = SPEC.floorY
local WALL_Y = 2.3
local FLOOR_HEIGHT = 2.6
local WALL_HEIGHT = 9
local CARPET_SINK = 0.7
local SKIRTING = { bottom = 0, top = 0.18, tile = 4.95 }
local PANELLING = { bottom = 0.18, top = 1.01 }
local FLOOR_TILE = 6
local WALL_WEAR_TILE = 4
M.CEILING = 4.55
-- The backdrop runs this far past each end, so a wide view shows more wall rather than a void.
local OVERHANG = 14

-- The owner's window is three pictures on one 1395x1257 canvas (tools/export-room.mjs used to bake
-- them into one drawing): the sky and hills behind, the clouds in the middle, the frame and curtains in
-- front. Each layer's rectangle is a fraction of the placed window, x from its left, y from its bottom,
-- measured from the exported alpha boxes (sky 157,617-1471,1632; clouds full width, y 400-783 in the
-- crop). The clouds tile at the window's full width, so two copies scroll one after the other.
M.WINDOW_ART = {
  frame = "prop-window-frame",
  sky = { image = "prop-window-sky", x0 = 41 / 768, y0 = 76 / 692, x1 = 764 / 768, y1 = 635 / 692 },
  clouds = { image = "prop-window-clouds", x0 = 0, y0 = 474 / 1257, x1 = 1, y1 = 857 / 1257 },
  glass = { x0 = 41 / 768, y0 = 76 / 692, x1 = 764 / 768, y1 = 635 / 692 },
  period = 48, -- seconds for one cloud tile to cross the window
}
-- The arched window's extra night sparkle: the bright star cores from window-arch-night.png, as a
-- fraction of the placed arch window (the source crop is 1259x1316).
M.ARCH_STARS = { image = "prop-arch-window-stars", x0 = 280 / 1259, y0 = 666 / 1316, x1 = 1006 / 1259, y1 = 1020 / 1316 }
M.NIGHT_FROM, M.NIGHT_TO = 19, 6

-- The player's local hour decides the arched window: 19:00-06:00 is night (the game has no other
-- day/night notion; the web player has no such prop yet).
function M.is_night(hour)
  hour = tonumber(hour) or 12
  return hour >= M.NIGHT_FROM or hour < M.NIGHT_TO
end

-- Where the cloud tile starts, 0 to 1, after `clock` seconds.
function M.cloud_offset(clock, period)
  period = tonumber(period) or M.WINDOW_ART.period
  if period <= 0 then return 0 end
  return ((tonumber(clock) or 0) / period) % 1
end

-- personal/room.ts: the door back to the hall and where visitors may walk.
M.DOOR_X, M.DOOR_BASE, M.DOOR_CLEAR, M.DOOR_HEIGHT = 1.0, -0.02, 0.85, 2.8
M.MIN_X, M.WALK_GAP = 0.6, 0.6

-- decorate/logic.ts REMOVED_PROCEDURAL_FISH (and the old bare bulb): no longer shown, and dropped from the draft on the next save.
M.REMOVED = { ["fish-minnow"] = true, ["fish-perch"] = true, ["fish-carp"] = true, ["fish-koi"] = true, ["fish-golden-koi"] = true, cat = true, ["bare-bulb"] = true }
-- core rooms/work.ts WEAR: wear across a whole surface, drawn over it rather than as a thing in the room.
M.WEAR = { ["wall-wear"] = "wall", ["floor-wear"] = "floor" }

-- The empty strip under a picture's feet, as a share of its height (the moon lamp's is its glow): a thing standing on a
-- shelf or the floor sinks by it, or it would hover.
local FOOT = { ["space-moon"] = 0.185, ["jewelry-box"] = 0.056, perfume = 0.042, ["pillow-red"] = 0.2, ["pillow-blue"] = 0.2, ["coastal-shell"] = 0.024 }

-- The grass floor starts with a dark strip, so a door on its edge looks lifted: there it stands a little lower.
function M.door_base(floor) return floor == "floor-cottage" and -0.1 or M.DOOR_BASE end

local function clamp(v, lo, hi) return math.max(lo, math.min(hi, v)) end

function M.kept(placements)
  local out = {}
  for _, p in ipairs(placements) do if not M.REMOVED[p.ref] then out[#out + 1] = p end end
  return out
end

-- The spec of a prop or mess, or nil.
function M.spec_of(p)
  if p.kind == "prop" then return SPEC.props[p.ref] end
  if p.kind == "mess" then return SPEC.messes[p.ref] end
end

-- cozy.ts cozyPlacementBase: world y of a placement's bottom edge. V2 floor things stand on their
-- depth's feet line (floorY - d); ceiling things hang from ceilingY - hang.
function M.base_y(p, height)
  if p.zone == "wall" then return p.y or WALL_Y - height / 2 end
  if p.zone == "ceiling" then
    local prop = SPEC.props[p.ref]
    return Layout.CEILING_Y - ((prop and prop.hang) or 0) - height
  end
  if p.zone == "top" then return p.y or WALL_FOOT end
  if p.d ~= nil then return Layout.FLOOR_Y - p.d end
  local prop = SPEC.props[p.ref]
  if prop and prop.floorCovering then return FEET_Y - CARPET_SINK * height end
  if p.ref == "dust" then return FEET_Y - 0.35 * height end
  return WALL_FOOT
end

local function floor_depth(ref, width)
  local prop = SPEC.props[ref]
  if ref == "dust" or (prop and prop.floorCovering) then return 0.08 end
  return 0.16 + math.max(0, math.min(0.36, (3 - width) * 0.09))
end

local function is_v2(p)
  return p.d ~= nil or p.size ~= nil or p.s ~= nil or p.o ~= nil or p.zone == "ceiling"
end

-- cozyTheme.depth: the z of a placement among the others (MODEL-V2 §6).
function M.depth(p, width, all)
  if p.zone == "ceiling" then return 0.11 end
  if p.zone == "wall" then return p.kind == "mess" and 0.03 or 0.05 end
  if p.zone == "top" then
    local parent
    for _, e in ipairs(all) do if e.id == p.on then parent = e end end
    local pspec = parent and SPEC.props[parent.ref]
    if not pspec then return floor_depth(p.ref, width) end
    local parentZ
    if parent.zone == "wall" then parentZ = 0.05
    else parentZ = (parent.zone == "floor" and parent.d ~= nil) and M.depth(parent, width, all)
      or floor_depth(parent.ref, pspec.width) end
    if p.s ~= nil or is_v2(parent) then return parentZ + 0.004 end
    return parentZ + 0.04
  end
  local prop = SPEC.props[p.ref]
  if p.d ~= nil and prop then
    if prop.floorCovering then return 0.08 + 0.05 * p.d / Layout.LAYOUT.depthMax end
    local playerD, depthMax = Layout.LAYOUT.playerD, Layout.LAYOUT.depthMax
    if p.d <= playerD then return 0.42 + 0.5 * p.d / depthMax end
    return 3.07 + 0.02 * (p.d - playerD) / (depthMax - playerD)
  end
  return floor_depth(p.ref, width)
end

-- cozyTheme.pose: cobwebs keep to the corners, whatever their saved x.
function M.pose(p, w, h, room_width)
  if p.kind ~= "mess" then return nil end
  if p.ref ~= "cobweb" then return nil end
  local left = p.x < room_width / 2
  return left and w / 2 or room_width - w / 2, M.CEILING - h, not left
end

-- createPlacementLayer.set: one sprite per placement, its height from its picture's aspect. Wear is a
-- cover over its whole surface. Each entry: id, image, x, y (centre), z, w, h, flip, and the extras the
-- web draws with it (a bulb's cord; furniture casts no shadows).
function M.prop_image(ref)
  return ref:match("^easel%-[3-6]$") and "prop-easel" or "prop-" .. ref
end

-- An old save holds only the height its shelf had then, and some furniture has been redrawn since: the thing rests on
-- the nearest shelf of the same piece when there is one close by.
function M.resting_y(placements, on, y)
  local best
  for _, surface in ipairs(Layout.surfaces(SPEC, placements)) do
    local off = surface.parentId == on and math.abs(surface.y - y) or math.huge
    if off < 0.3 and (not best or off < math.abs(best - y)) then best = surface.y end
  end
  return best and math.abs(best - y) > 0.02 and best or y
end

-- hung: the treats on the owner's Christmas tree (lua/advent.lua hung_list), drawn with it.
function M.items(placements, room_width, hung)
  local out = {}
  for index, p in ipairs(placements) do
    local surface = p.kind == "mess" and M.WEAR[p.ref]
    local spec = M.spec_of(p)
    local aspect = SPEC.aspect[p.ref]
    if surface then
      local bottom = surface == "wall" and SKIRTING.top or -FLOOR_HEIGHT
      local top = surface == "wall" and M.CEILING or 0
      out[#out + 1] = { id = p.id, placement = p, cover = true, image = p.ref, x0 = 0, x1 = room_width, bottom = bottom, top = top,
        tile_w = surface == "wall" and WALL_WEAR_TILE or FLOOR_TILE, z = surface == "wall" and -0.46 or -0.39 }
    elseif spec and aspect then
      local legacy_wall_shelf
      if p.zone == "top" and p.on and not is_v2(p) then
        local edge = Layout.surfaceFor(SPEC, placements, p.on, p.s)
        legacy_wall_shelf = edge and edge.parent.zone == "wall"
      end
      local w, h, base, px, pflip
      if is_v2(p) or legacy_wall_shelf then
        local k = p.size or 1
        local ds = (p.zone == "floor" and p.d ~= nil) and Layout.depthScale(p.d) or 1
        if p.zone == "top" then
          local s = p.s
          if s == nil then s = Layout.surfaceIndex(SPEC, placements, p.on, p.y) end
          local surface = Layout.surfaceFor(SPEC, placements, p.on, s)
          local pos = surface and Layout.riderPos(surface, p, SPEC)
          if surface then ds = surface.ds end
          w = spec.width * k * ds
          h = w / aspect
          px = (pos and pos.x) or p.x
          base = (pos and pos.y) or M.base_y(p, h)
        else
          w = spec.width * k * ds
          h = w / aspect
          px = p.x
          base = M.base_y(p, h)
        end
      else
        w = spec.width
        h = w / aspect
        local poseX, poseBase
        px, poseBase, pflip = M.pose(p, w, h, room_width)
        base = poseBase or M.base_y(p, h)
        if p.zone == "top" and p.on then base = M.resting_y(placements, p.on, base) end
      end
      if p.zone == "top" or p.zone == "floor" then base = base - (FOOT[p.ref] or 0) * h end
      local flip = (pflip == nil) and p.flip == true or pflip
      local it = { id = p.id, placement = p, image = M.prop_image(p.ref), x = px or p.x, y = base + h / 2,
        z = M.depth(p, w, placements) + (index - 1) * 0.0005, w = w, h = h, flip = flip }
      if p.ref == "window" then
        -- The drawing is three layers; the frame is the item (its box is also the tap target), the
        -- sky is painted behind it, and the clouds are two clipped copies room.script scrolls.
        local A = M.WINDOW_ART
        local left = it.x - w / 2
        it.image = A.frame
        -- A carried/preview ghost uses the composed picture (the frame alone has a transparent glass).
        it.preview_image = "prop-window"
        it.layers = { { image = A.sky.image,
          x = left + (A.sky.x0 + A.sky.x1) / 2 * w, y = base + (A.sky.y0 + A.sky.y1) / 2 * h,
          z = it.z - 0.0006, w = (A.sky.x1 - A.sky.x0) * w, h = (A.sky.y1 - A.sky.y0) * h } }
        it.cloud = { image = A.clouds.image, x = left, y = base + (A.clouds.y0 + A.clouds.y1) / 2 * h,
          z = it.z - 0.0003, w = w, h = (A.clouds.y1 - A.clouds.y0) * h }
      elseif p.ref == "arch-window" then
        it.night_image = "prop-arch-window-night"
      end
      if p.ref == Advent.TREE then it.treats = Advent.on_tree(hung, w, h, flip) end
      if p.ref == "bare-bulb" then
        local top = base + h
        local reach
        if p.zone == "ceiling" then reach = math.max(0, Layout.CEILING_Y - top)
        else reach = math.max(0, M.CEILING + 0.05 - top) end
        it.cord = { x = it.x, y = top + reach / 2, w = 0.012, h = reach }
      end
      out[#out + 1] = it
    end
  end
  return out
end

-- The Christmas tree under a tap at x, y, or nil: the painted tree, not the clear corners of its picture.
function M.tree_at(items, x, y)
  for _, it in ipairs(items or {}) do
    if it.placement and it.placement.ref == Advent.TREE then
      local u, v = (x - it.x) / it.w * (it.flip and -1 or 1) + 0.5, 0.5 - (y - it.y) / it.h
      if Advent.touches(u * 1000, v * 1000) then return it end
    end
  end
end

-- cozy.ts finishIn: the finish a slot shows, its placement's or the theme's default.
function M.finish_in(placements, zone)
  local slot = SPEC.finishes[zone]
  for _, p in ipairs(placements) do
    if p.kind == "finish" and p.zone == zone then
      for _, id in ipairs(slot.ids) do if id == p.ref then return id end end
    end
  end
  return slot.default
end

local DOORS = {
  ["wallpaper-coastal"] = "coastal-door",
  ["wallpaper-reading-floral"] = "reading-door",
  ["wallpaper-starter-cream"] = "reading-door",
  ["wallpaper-cottage"] = "cottage-door",
  ["wallpaper-space"] = "space-door",
}

function M.door_for(paper) return DOORS[paper] or "door" end

-- The arched maroon door (and its arch lights, same crop) the room draws where the wallpaper has no door of its own.
M.ARCH_DOOR, M.ARCH_LIGHTS, M.ARCH_SIZE = "room-door", "room-door-lights", { 515, 813 }
function M.arch_door(art) return art == "door" and M.ARCH_DOOR or art end
-- The lights glow only while the room is open to visitors; now is seconds. Gentle pulse, 0 when off.
function M.door_lights(open, now)
  if not open then return 0 end
  return 0.75 + 0.25 * math.sin((tonumber(now) or 0) * 2.2)
end

-- cozy.ts FINISH_TILES and tileSize: one tile's width in world units.
local TILE_W = {
  ["wallpaper-reading-floral"] = 3.7,
  ["wallpaper-cottage"] = 4.85, ["wallpaper-space"] = 16.2, ["baseboard-cottage"] = 11.8,
  ["floor-cottage"] = 6.6, ["floor-space"] = 6.6,
  ["wallpaper-coastal"] = 4.85, ["baseboard-coastal"] = 9.8, ["floor-coastal"] = 13,
  ["wallpaper-pink-stripes"] = 1.2, ["wallpaper-blue-floral"] = 5.4, ["wallpaper-ornate"] = 2.1,
  ["baseboard-tall"] = (PANELLING.top - PANELLING.bottom) * (627 / 180), ["baseboard-short"] = SKIRTING.tile,
  ["wallpaper-peach-stripes"] = 0.62, ["wallpaper-plaster"] = 1.7, ["wallpaper-cream"] = 1, ["wallpaper-starter-cream"] = 1,
}

-- These papers are the same at every height (stripes, or a flat colour), so one tall tile per column
-- is the same picture as a stack of squares: 30 sprites instead of 450 across the camera at the
-- report's peach stripes (0.62-unit columns, 9-unit wall).
local VERTICAL_WALLPAPER = {
  ["wallpaper-peach-stripes"] = true, ["wallpaper-pink-stripes"] = true, ["wallpaper-cream"] = true, ["wallpaper-starter-cream"] = true,
}

-- createCozyBackdrop: strips of repeating tiles, anchored at the room's left end. tile_h nil: one
-- tile fills the strip's height. `size` gives a finish's picture size, (w, h) in pixels.
function M.backdrop(placements, room_width, size)
  local left, right = -OVERHANG, room_width + OVERHANG
  local paper = M.finish_in(placements, "wallpaper")
  local pw, ph = size(paper)
  local paper_h = VERTICAL_WALLPAPER[paper] and WALL_HEIGHT or TILE_W[paper] * ph / pw
  local flooring = M.finish_in(placements, "flooring")
  local floor_image = (flooring == "floor-oak" or flooring == "") and "floor" or flooring
  local baseboard = M.finish_in(placements, "baseboard")
  local skirting = baseboard == "baseboard-tall" and "baseboard-short" or baseboard
  local strips = {
    { image = paper, bottom = 0, top = WALL_HEIGHT, tile_w = TILE_W[paper], tile_h = paper_h, z = -0.5 },
    { image = skirting, bottom = SKIRTING.bottom, top = SKIRTING.top, tile_w = TILE_W[skirting], z = -0.47 },
    { image = floor_image, bottom = -FLOOR_HEIGHT, top = 0, tile_w = TILE_W[floor_image] or FLOOR_TILE, z = -0.4, floor = true },
    -- In front of anything hung on the wall, so a bulb's cord vanishes into it.
    { image = "ceiling", bottom = M.CEILING, top = WALL_HEIGHT, tile_w = 2.2, z = 0.12 },
  }
  if baseboard == "baseboard-tall" then
    table.insert(strips, 2, { image = "baseboard-tall", bottom = PANELLING.bottom, top = PANELLING.top, tile_w = TILE_W["baseboard-tall"], z = -0.48 })
  end
  for _, s in ipairs(strips) do s.x0, s.x1 = left, right end
  return strips
end

-- The tiles of a strip that touch [from, to]: { x, y, w, h } centres, the columns anchored at x = 0.
function M.tiles(strip, from, to)
  local out = {}
  local th = strip.tile_h or (strip.top - strip.bottom)
  local first = math.floor((math.max(from, strip.x0)) / strip.tile_w)
  local last = math.floor((math.min(to, strip.x1) - 1e-9) / strip.tile_w)
  for col = first, last do
    for row = 0, math.ceil((strip.top - strip.bottom) / th - 1e-9) - 1 do
      out[#out + 1] = { col = col, row = row, x = (col + 0.5) * strip.tile_w, y = strip.bottom + (row + 0.5) * th, w = strip.tile_w, h = th }
    end
  end
  return out
end

-- personal/room.ts gloomFor: thicker the more dirt is left; wear only looks worn.
function M.gloom(placements)
  local dirt = 0
  for _, p in ipairs(placements) do if p.kind == "mess" and not M.WEAR[p.ref] then dirt = dirt + 1 end end
  return dirt == 0 and 0 or math.min(0.86, 0.4 + dirt * 0.07)
end

-- PersonalRoom.tsx: no mess left (wear included), the letters' room-clean.
function M.is_clean(placements)
  for _, p in ipairs(placements) do if p.kind == "mess" then return false end end
  return true
end

-- Letter 5's rule (owner's call, QA #11): the dust swept away and everything torn up fixed, however the
-- visitor got there. `dust` is the room's dust spots (a list, or nil for none).
function M.is_spotless(placements, dust)
  return M.is_clean(placements or {}) and #(dust or {}) == 0
end

-- personal/room.ts lightOf: the attic windows' sun and the bare bulbs.
-- Every window lets the room's light in. The owner's cloud window and arched window join the attic
-- window here, so the shade plane does not leave their new art in the dark.
local SUNS = { ["attic-window"] = true, window = true, ["arch-window"] = true, ["coastal-window"] = true, ["starter-window"] = true, ["space-window"] = true }
function M.light(placements)
  local suns, lamps = {}, {}
  for _, p in ipairs(placements) do
    local prop = p.kind == "prop" and SPEC.props[p.ref]
    if prop and SUNS[p.ref] then
      suns[#suns + 1] = { x = p.x, y = p.y or (2.3 - prop.height / 2), width = prop.width, height = prop.height }
    elseif p.kind == "prop" and p.ref == "bare-bulb" then
      lamps[#lamps + 1] = { x = p.x, y = (p.y or 2.3) + 0.2 }
    end
  end
  return { gloom = 0, suns = suns, lamps = lamps }
end

local function smooth(from, to, v)
  local t = clamp((v - from) / (to - from), 0, 1)
  return t * t * (3 - 2 * t)
end

local function pool(dx, dy, rx, ry) return math.exp(-((dx / rx) ^ 2 + (dy / ry) ^ 2)) end

-- room-light.ts darknessAt: how much the dark covers a point, 0 to 1.
function M.darkness(light, right, x, y)
  local dirty = clamp(light.gloom, 0, 1)
  local ambient = dirty * 0.8
  local inside = math.min(x, right - x)
  local corner = inside < 0 and 0.42 + math.min(0.3, -inside * 0.08) or 0.2 * (1 - smooth(0, 1.6, inside))
  local ceiling = y > M.CEILING and 0.5 + 0.25 * smooth(M.CEILING, M.CEILING + 1.5, y) or 0.3 * smooth(2.8, M.CEILING, y)
  local front = 0.22 * smooth(-0.4, -2.2, y)
  local skirting = 0.12 * math.exp(-(((y - 0.04) / 0.22) ^ 2))
  local occlusion = 1 - (1 - corner) * (1 - ceiling) * (1 - front) * (1 - skirting)
  local dark = 1 - (1 - ambient) * (1 - occlusion * (0.45 + 0.6 * dirty))
  local unlit = 1
  for _, sun in ipairs(light.suns) do unlit = unlit * (1 - 0.62 * pool(x - sun.x, y - sun.y - sun.height / 2, 3.2, 2.8)) end
  for _, lamp in ipairs(light.lamps) do unlit = unlit * (1 - 0.42 * pool(x - lamp.x, y - lamp.y + 0.4, 1.9, 1.9)) end
  return clamp(dark * unlit, 0, 1)
end

-- room.ts signFilter: brightness(1 - 0.7 dark) sepia(0.45 dark), as a tint. A tint can only multiply,
-- so the sepia is its warm cast on the signs' light paint (blue down most, green a little).
function M.sign_tint(dark)
  if dark <= 0.02 then return 1, 1, 1 end
  local b, s = 1 - dark * 0.7, dark * 0.45
  return b, b * (1 - 0.07 * s), b * (1 - 0.22 * s)
end

-- personal/room.ts shade(): const dark = shadeAt(traversal.x, 0.1);
-- ctx.character.setShade(1 - dark * 0.72, lit.gloom > 0 ? 0.12 + dark * 0.35 : dark * 0.3).
-- character.ts setShade writes the CSS filter `brightness(b) sepia(w)` on the visitor, which the web
-- draws over the room; here the visitor is drawn over the room too, so the same dark must be a tint.
-- A tint multiplies, so b is exact. The sepia matrix's gains on the visitor's light (cream) paint are
-- the row sums, clamped as the browser clamps them: r 1 + 0.351(1-w), g 1 + 0.203(1-w), b 1 - 0.063(1-w).
-- This returns the bright rim's tint (r, g, bl); the bunny is nearly white, so that carries its warmth.
function M.character_shade(light, right, x)
  local dark = M.darkness(light, right, x, 0.1)
  local b = 1 - dark * 0.72
  local w = light.gloom > 0 and 0.12 + dark * 0.35 or dark * 0.3
  local m = 1 - w
  return math.min(1, b * (1 + 0.351 * m)), math.min(1, b * (1 + 0.203 * m)), math.min(1, b * (1 - 0.063 * m)), dark
end

-- A CSS cubic-bezier(x1, y1, x2, y2) timing function: progress at time t (0..1).
function M.bezier(x1, y1, x2, y2, t)
  if t <= 0 then return 0 elseif t >= 1 then return 1 end
  local function at(a, b, u) return 3 * a * u * (1 - u) ^ 2 + 3 * b * u * u * (1 - u) + u ^ 3 end
  local lo, hi = 0, 1
  for _ = 1, 30 do
    local mid = (lo + hi) / 2
    if at(x1, x2, mid) < t then lo = mid else hi = mid end
  end
  return at(y1, y2, (lo + hi) / 2)
end

-- museum.css .room-open-sign-card: the sign turns about its upright, 0.55 s,
-- cubic-bezier(0.34, 1.4, 0.5, 1). Returns its width scale (the turned face is mirrored back to read)
-- and whether the new face shows yet.
M.FLIP_SECONDS = 0.55
function M.flip_at(t)
  local turn = M.bezier(0.34, 1.4, 0.5, 1, t / M.FLIP_SECONDS) * math.pi
  return math.abs(math.cos(turn)), turn >= math.pi / 2
end

-- personal/room.ts clearColor #f6e7cf, what shows where the scene draws nothing.
M.CLEAR = { 0xf6 / 255, 0xe7 / 255, 0xcf / 255, 1 }

-- cozy.ts paintShade: the dark as a grid of alphas (row 0 at the top), and where it lies.
-- R2-9: while Decorate's lowered view eases back, main/room/decor.lua extends the floor by two tiles
-- below the room (-2.6 - 5.2 = -7.8) so the frame under the floor stays floor, not clear cream. The
-- web's shade stops at -3 because its camera never shows below the floor; here it must cover that
-- floor too or the last frame of the ease shows a lit strip along the bottom. Keep the web's texel
-- height (10 units / 112 rows) over the taller 15-unit plane.
M.SHADE = { columns = 320, rows = 168, margin = 12, bottom = -8, top = 7, z = 3 }
-- The web's character and NPCs are HTML over the canvas shade; the room's signs and lamplight are not.
-- Keep the shade above the scene but under the room's canvas atmosphere, its NPCs and its visitor.
M.SIGN_Z = M.SHADE.z + 0.05
M.GLOW_Z = M.SHADE.z + 0.004 -- additive lamp/mess halos: canvas, under NPCs and the visitor
M.MOTE_Z = M.SHADE.z + 0.005 -- air motes: canvas, under NPCs and the visitor
M.NPC_LAYERS = { shadow = M.SHADE.z + 0.01, body = M.SHADE.z + 0.02, badge = M.SHADE.z + 0.04 }
-- The web draws the local visitor in its own layer over the canvas, so no furniture can cover it. The
-- deepest floor placements reach z 3.09, plus their drawn rider/order offsets (under 0.03); 3.20 clears
-- even the visitor's floor shadow (0.02 below the body) while the GUI, a separate layer, stays above.
M.CHARACTER_Z = M.SHADE.z + 0.2
function M.shade(light, right)
  local S = M.SHADE
  local min_x, max_x = -S.margin, right + S.margin
  local alpha = {}
  for row = 0, S.rows - 1 do
    local y = S.top - ((row + 0.5) / S.rows) * (S.top - S.bottom)
    for col = 0, S.columns - 1 do
      local x = min_x + ((col + 0.5) / S.columns) * (max_x - min_x)
      alpha[row * S.columns + col + 1] = math.floor(M.darkness(light, right, x, y) * 255 + 0.5)
    end
  end
  return alpha, { x = (min_x + max_x) / 2, y = (S.top + S.bottom) / 2, w = max_x - min_x, h = S.top - S.bottom }
end

-- personal/room.ts nameScale: long names shrink so they stay on the board.
function M.name_scale(text)
  return math.max(0.4, math.min(1, 7.5 / math.max(1, #text)))
end

-- cozy.ts placeGlows/update: an old bulb breathes and occasionally stutters. now is milliseconds.
M.BULB = { color = { 1, 0xd5 / 255, 0x8a / 255 }, halo = 2.2, core_w = 0.42, core_h = 0.46 }
M.AIR_MOTES = 70
M.MOTE_COLOR = { 1, 0xe6 / 255, 0xb0 / 255 }
function M.bulb_opacity(base, phase, now)
  local stutter = math.sin(now * 0.013 + phase) > 0.985 and 0.6 or 1
  return base * (0.9 + 0.1 * math.sin(now * 0.002 + phase)) * stutter
end

-- The same seeded Park-Miller sequence and drift fields as cozy.ts. Returns the next seed too.
function M.drift(seed, count)
  local out = {}
  local function random()
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  end
  for i = 1, count or M.AIR_MOTES do
    out[i] = { along = random(), across = random(), speed = 0.4 + random(), phase = random() * 6.28 }
  end
  return out, seed
end

function M.mote_at(m, right, now)
  local x = 0.2 + (right - 0.4) * ((m.across + math.sin(now * 0.00005 * m.speed + m.phase) * 0.04 + 1) % 1)
  local y = -0.6 + 4.4 * ((m.along - now * 0.000006 * m.speed + 10) % 1)
  return x + math.sin(now * 0.0005 * m.speed + m.phase) * 0.12,
    y + math.cos(now * 0.0004 + m.phase) * 0.08
end

-- cozy.ts highlight/update: the landing band breathes; a surface's thin line is stronger. now is milliseconds.
function M.band_opacity(surface, now) return (surface and 0.42 or 0.14) + math.sin(now / 260) * 0.06 end

-- createPlacementLayer.update: the tidy halo and the drawing's warm tint share one breath.
function M.tidy_breath(now) return 0.5 + 0.5 * math.sin(now / 420) end

return M

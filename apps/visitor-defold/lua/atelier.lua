-- The atelier's entrance and its two close-ups, as numbers. The entrance is scene/atelier.ts laid out in
-- the mock's pixels (config.ts atelier) and mapped to world units; the closet (ClosetView.tsx) and the
-- mirror (MirrorView.tsx) are laid out in CSS pixels, y down, from styles/museum.css .closet-* and
-- .mirror-view-*, and held to the web's measured boxes at 390x844 (test/atelier_test.lua). No Defold calls.
local M = {}

local UNIT, ORIGIN_X, FLOOR_Y = 198, 297, 628
local function wx(px) return (px - ORIGIN_X) / UNIT end
local function wy(py) return (FLOOR_Y - py) / UNIT end
local function units(px) return px / UNIT end
local function clamp(lo, v, hi) return math.max(lo, math.min(v, hi)) end

M.CEILING = 4.97
M.DOOR = { x = -3.1, foot = -0.26, h = 2.8, aspect = 1112 / 1590, clear = 0.85 } -- gallery-door.ts, doors.ts
M.END = wx(1497)                                -- atelier-layout.ts ENTRANCE.endX: the first collection room
M.FLOOR = { min = M.DOOR.x, max = M.END - 0.45 }
M.START_X = M.DOOR.x + M.DOOR.clear             -- in through the door, clear of it
M.CARPET = { 0x89 / 255, 0x0f / 255, 0x06 / 255 } -- config.ts atelier.carpet.color
M.BAND = { 0x95 / 255, 0x18 / 255, 0x06 / 255 }   -- the curtain band over the swags

-- Camera bounds (rooms/atelier/room.ts cameraBounds): the door or the hall sign, whichever is wider.
function M.camera_bounds()
  local door_w = M.DOOR.h * M.DOOR.aspect
  return M.DOOR.x - math.max(door_w, 1.977) / 2 - 0.15, M.END + 0.15
end

-- Image aspects (the art's width / height).
M.ASPECT = { wallpaper = 721 / 718, carpet = 978 / 201, curtains = 874 / 1512, ["curtain-swag"] = 1160 / 426,
  ["curtain-drape"] = 428 / 756, shelf = 422 / 61, cabinet = 557 / 388, ["jewelry-box"] = 1651 / 1036,
  perfume = 1043 / 1036, mirror = 190 / 474, wardrobe = 1493 / 1528, spotlight = 717 / 692, ["platform-blue"] = 219 / 55 }

-- The entrance's pictures and taps: { name, x, y (centre), w, h, z, tap?, flip? }. half: half the view's
-- width, which places the drape closing the far end (atelier.ts sync).
function M.entrance(half)
  local A, items = M.ASPECT, {}
  local function add(it) items[#items + 1] = it; return it end
  local function picture(name, x, y, width, z) -- atelier.ts picture(): centred at mock x, y
    local w = units(width)
    return add({ name = name, x = wx(x), y = wy(y), w = w, h = w / A[name], z = z })
  end
  local function standing(name, x, foot, height, z) -- atelier.ts standing(): foot on mock y
    local h = units(height)
    return add({ name = name, x = wx(x), y = wy(foot) + h / 2, w = h * A[name], h = h, z = z })
  end
  local d = M.DOOR
  add({ name = "door", x = d.x, y = d.foot + d.h / 2, w = d.h * d.aspect, h = d.h, z = 0.2, tap = "door" })
  picture("shelf", 330, 207, 424, 0.2)
  picture("cabinet", 330, 566, 463, 0.25)
  picture("jewelry-box", 285, 403, 172, 0.27)
  picture("perfume", 430, 398, 129, 0.27)
  local mirror = standing("mirror", 676, 655, 500, 0.3)
  -- The glass only (config.ts mirror.glass): a tap there looks in.
  local g = { left = 0.142, right = 0.874, top = 0.186, bottom = 0.897 }
  add({ name = false, tap = "mirror", z = 0.3,
    x = mirror.x - mirror.w / 2 + (g.left + g.right) / 2 * mirror.w, w = (g.right - g.left) * mirror.w,
    y = mirror.y + mirror.h / 2 - (g.top + g.bottom) / 2 * mirror.h, h = (g.bottom - g.top) * mirror.h })
  local ww = units(619)
  local wh = ww / A.wardrobe
  add({ name = "wardrobe-closed", x = wx(1100), y = wy(667) + wh / 2, w = ww, h = wh, z = 0.3 })
  add({ name = false, tap = "wardrobe", x = wx(1100), y = wy(667) + wh / 2, w = ww * 0.92, h = wh, z = 0.3 })
  local cw = units(455)
  local ch = cw / A.curtains
  add({ name = "curtains", x = wx(-40) + cw / 2, y = M.CEILING - ch / 2, w = cw, h = ch, z = 0.5 })
  -- Swags from the one anchored 195 px into the first collection room, back past the curtain.
  local sw = units(574)
  local sh = sw / A["curtain-swag"]
  local step = sw - units(14)
  local from = wx(-40) + cw - units(14)
  local anchor = wx(1497 + 195)
  local first = anchor - math.ceil((anchor - from) / step) * step
  local left = first
  while left < M.END do
    add({ name = "curtain-swag", x = left + sw / 2, y = wy(-349) - sh / 2, w = sw, h = sh, z = 0.49 })
    left = left + step
  end
  local dw = units(455)
  local dh = dw / A["curtain-drape"]
  local drape = add({ name = "curtain-drape", x = wx(1497) + math.min(half, 6.5) - dw / 2, y = M.CEILING - dh / 2, w = dw, h = dh, z = 0.5, flip = true })
  -- The band above the swags, and the lintel left of them from the ceiling up.
  local band_bottom, band_top = wy(-349) - 0.025, M.CEILING + 2
  local band_right = drape.x + dw / 2
  add({ name = "white", color = M.BAND, x = (first + band_right) / 2, y = (band_top + band_bottom) / 2, w = band_right - first, h = band_top - band_bottom, z = 0.491 })
  add({ name = "white", color = M.BAND, x = (-10 + first) / 2, y = (band_top + M.CEILING) / 2, w = first + 10, h = band_top - M.CEILING, z = 0.491 })
  -- Words over the shelf (overlay nodes on the web): mark centre, width, font size, all in world units.
  M.TITLE = { text = "The Costume Atelier", x = wx(330), y = wy(147), w = units(390), font = units(390) * 0.088 }
  M.PLAQUE = { text = "Costumes that inspired the works of Tiny Museum's permanent collection, presented here to be worn.",
    x = wx(320), y = wy(317), w = units(380), font = units(380) * 0.058 }
  return items
end

-- The repeating wall and carpet, tiled over [x0, x1]: { name, x, y, w, h, z } plus the carpet's fill below.
function M.backdrop(x0, x1, top)
  local out = {}
  local tw = 2.2
  local th = tw / M.ASPECT.wallpaper
  local c0 = math.floor((x0 + 10) / tw)
  for c = c0, math.ceil((x1 + 10) / tw) do
    for r = 0, math.ceil(top / th) do
      out[#out + 1] = { name = "wallpaper", x = -10 + (c + 0.5) * tw, y = (r + 0.5) * th, w = tw, h = th, z = -0.5 }
    end
  end
  local ch = 1.25
  local cw = ch * M.ASPECT.carpet
  for c = math.floor((x0 + 10) / cw), math.ceil((x1 + 10) / cw) do
    out[#out + 1] = { name = "carpet", x = -10 + (c + 0.5) * cw, y = -ch / 2, w = cw, h = ch, z = 0.15 }
  end
  out[#out + 1] = { name = "white", color = M.CARPET, x = (x0 + x1) / 2, y = -ch - (3 - ch) / 2 + 0.01, w = x1 - x0 + 2, h = 3 - ch, z = 0.14 }
  return out
end

-- The item under a world point that answers a tap, if any.
function M.tap(items, x, y)
  for _, it in ipairs(items) do
    if it.tap and math.abs(x - it.x) <= it.w / 2 and math.abs(y - it.y) <= it.h / 2 then return it.tap end
  end
  return nil
end

-- The closet (.closet-view). W, H: the screen; safe: { top, bottom }. Rects { x, y, w, h }.
M.SPACING = 92
function M.closet(W, H, safe)
  safe = safe or {}
  local L = {}
  local top, bottom = 14 + (safe.top or 0), 16 + (safe.bottom or 0)
  local gap = clamp(6, 0.016 * H, 14)
  local inner = W - 24
  local stage_h = math.max(0, math.min(H - top - bottom - (42 + 128 + 24 + 60) - 4 * gap, 0.54 * H))
  local stage_w = math.min(inner, 420)
  L.stage = { x = (W - stage_w) / 2, y = top, w = stage_w, h = stage_h }
  local pw = math.min(0.62 * W, 250, 0.3 * H)
  local ph = pw * 55 / 219
  local stage_bottom = top + stage_h
  L.podium = { x = (W - pw) / 2, y = stage_bottom - 0.04 * stage_h - ph, w = pw, h = ph }
  L.feet_y = stage_bottom - (0.04 * stage_h + ph * 0.6)
  local sw = stage_h * M.ASPECT.spotlight
  L.spotlight = { x = (W - sw) / 2, y = top, w = sw, h = stage_h }
  -- The figure stands most of the stage tall (0.74 of it, as drawn on the web).
  L.figure_h = stage_h * 0.724
  local y = stage_bottom + gap
  L.tabs = { { x = W / 2 - 70, y = y, w = 64, h = 42 }, { x = W / 2 + 6, y = y, w = 64, h = 42 } }
  y = y + 42 + gap
  local wheel_w = math.min(inner, 440)
  L.wheel = { x = (W - wheel_w) / 2, y = y, w = wheel_w, h = 128 }
  y = y + 128 + gap
  L.price = { x = W / 2, y = y, w = 0, h = 24 }
  y = y + 24 + gap
  local aw = math.min(inner, 420)
  local ax = (W - aw) / 2
  L.shuffle = { x = ax, y = y + 6, w = 48, h = 48 }
  L.done = { x = ax + aw - 60, y = y, w = 60, h = 60 }
  L.close = { x = W - 12 - 44, y = 12 + (safe.top or 0), w = 44, h = 44 }
  return L
end

-- A wheel bubble at `t` places from the middle (offset plus the drag in places): rect, scale, opacity.
function M.bubble(wheel, t)
  local angle = t * 0.5
  local scale = math.max(0.45, 1 - math.abs(t) * 0.24)
  local size = 84 * scale
  local cx = wheel.x + wheel.w / 2 + math.sin(angle) * M.SPACING * 2
  local cy = wheel.y + 52 + (1 - math.cos(angle)) * 70
  return { x = cx - size / 2, y = cy - size / 2, w = size, h = size }, scale,
    math.max(0, 1 - math.max(0, math.abs(t) - 1.4) * 0.6)
end

-- The mirror (.mirror-view).
function M.mirror(W, H, safe)
  safe = safe or {}
  local L = {}
  local gap = clamp(6, 0.02 * W, 24)
  local fh = math.min(0.86 * H, 680, (W - 116) * 474 / 190)
  local fw = fh * 190 / 474
  local top = 12 + (safe.top or 0)
  local avail = H - top - 12 - (safe.bottom or 0)
  L.frame = { x = (W - fw) / 2, y = top + (avail - fh) / 2, w = fw, h = fh }
  local f = L.frame
  L.prev = { x = f.x - gap - 44, y = f.y + fh / 2 - 22, w = 44, h = 44 }
  L.next = { x = f.x + fw + gap, y = L.prev.y, w = 44, h = 44 }
  L.glass = { x = f.x + 0.142 * fw, y = f.y + 0.186 * fh, w = 0.732 * fw, h = 0.711 * fh }
  local g = L.glass
  L.reflection = { x = g.x + 0.15 * g.w, y = g.y + 0.08 * g.h, w = 0.7 * g.w, h = 0.87 * g.h }
  L.step = 0.66 * g.w -- how far apart the reflections stand
  -- The figure stands on the reflection's foot, as tall as the web's snapshot draws it.
  L.feet_y = L.reflection.y + L.reflection.h
  L.figure_h = L.reflection.w * 1.446
  local gw = 0.5 * fw
  local d = 0.17 * gw
  L.gems = {}
  for i = 0, 3 do
    L.gems[i + 1] = { x = f.x + (fw - gw) / 2 + i * (gw - d) / 3, y = f.y + 0.158 * fh - d / 2, w = d, h = d }
  end
  L.close = { x = W - 12 - 44, y = 12 + (safe.top or 0), w = 44, h = 44 }
  return L
end

return M

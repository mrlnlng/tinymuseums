-- The atelier's entrance and its two close-ups, as numbers. The entrance is laid out in the owner's
-- Costume Atelier mock (feedback_mock_scenes_costume, 2026-12-14: two 1366x768 frames, the second 655 px
-- further along, so one panorama 2021 px wide). Its pixels ("pano px", x right, y down) map to world units
-- by PS: at 1366x768 the game shows 6.4 units over 768 px, so one mock pixel is one screen pixel. Pano x 158
-- is the gallery door's centre (world -3.1) and pano y 680 is the carpet's top edge (world 0). The first
-- collection room (Bruce's booth) is laid out in the older mock's pixels (UNIT 198, ORIGIN_X 297,
-- FLOOR_Y 628) and now begins where the entrance ends. The closet (ClosetView.tsx) and the mirror
-- (MirrorView.tsx) are laid out in CSS pixels, y down, from styles/museum.css .closet-* and
-- .mirror-view-*, and held to the web's measured boxes at 390x844 (test/atelier_test.lua). No Defold calls.
local C = require "lua.config"
local M = {}

local UNIT, ORIGIN_X, FLOOR_Y = 198, 297, 628
local function wx(px) return (px - ORIGIN_X) / UNIT end
local function wy(py) return (FLOOR_Y - py) / UNIT end
local function units(px) return px / UNIT end
local function clamp(lo, v, hi) return math.max(lo, math.min(v, hi)) end

-- Panorama pixels to world units.
local PS = 6.4 / 768
local DOOR_PX, FLOOR_PY = 158, 680
local function X(p) return -3.1 + (p - DOOR_PX) * PS end
local function Y(py) return (FLOOR_PY - py) * PS end
local function ox(p) return ORIGIN_X + X(p) * UNIT end -- the older mock's pixels, for the booth
M.PS = PS
M.pano_x, M.pano_y = X, Y

-- A wide, tall window (desktop, tablet) draws the floor line this far down, as the owner's mock does; every
-- other screen keeps the hall's 0.7766 so the controls below the floor stay clear.
function M.floor_ratio(w, h)
  if h >= 600 and w / h >= 1.2 then return FLOOR_PY / 768 end
  return C.world.floorTopRatio
end

-- The owner's mock has its carpet's bright edge at pano y 651 in the second frame (679 in the first), and the
-- art's top margin hides another 10 px: raise the carpet so its edge sits there and the things on it stand on it.
M.CARPET_RISE = (690 - 651) * PS

M.CEILING = 4.97
M.DOOR = { x = -3.1, foot = -0.056, h = 2.8, aspect = 716 / 1024, clear = 0.4 } -- gallery-door.ts, doors.ts; foot and clear from the mock
M.END = X(2330)                                 -- the entrance ends past the wardrobe: the first collection room
M.ENTRANCE_PX = ox(2330)                        -- the same, in the older mock's pixels (the booth's origin)
-- atelier-layout.ts: one collection room (Bruce's booth) two swags wide.
M.ROOM_W = 2 * 560
-- Cheese's Corner, by @vensroom, joins the booth's far wall. It is laid out in the artist's mock (cheese_mock_scene.png,
-- 1366x768, the panorama's own scale): CORNER_PX is the pano x of that mock's left edge, set so its first painting
-- hangs 34 px into the room. The camera stops 120 older-mock px short of its end, as it did at the booth's.
M.CORNER = wx(M.ENTRANCE_PX + M.ROOM_W)
M.CORNER_END = M.CORNER + 720 * PS
M.CORNER_PX = DOOR_PX + (M.CORNER + 3.1) / PS + 34 - 198
M.MAX = M.CORNER_END - units(120)
M.FLOOR = { min = M.DOOR.x, max = M.MAX - 0.45 }
M.START_X = M.DOOR.x + M.DOOR.clear             -- in through the door, in its arch as in the mock
M.CARPET = { 0x89 / 255, 0x0f / 255, 0x06 / 255 } -- config.ts atelier.carpet.color
M.BAND = { 0x95 / 255, 0x18 / 255, 0x06 / 255 }   -- the curtain band over the swags

-- Camera bounds: the mock's left edge (pano x 0) to Cheese's Corner's end.
function M.camera_bounds()
  return X(0), M.MAX + 0.15
end

-- Image aspects (the art's width / height).
M.ASPECT = { wallpaper = 721 / 718, carpet = 978 / 201, curtains = 874 / 1512, ["curtain-swag"] = 1160 / 426,
  ["curtain-drape"] = 428 / 756, shelf = 422 / 61, cabinet = 557 / 388, ["jewelry-box"] = 1651 / 1036,
  perfume = 1043 / 1036, mirror = 420 / 540, ["mirror-rug"] = 472 / 188, wardrobe = 1493 / 1528, spotlight = 717 / 692, ["platform-blue"] = 219 / 55,
  ["bruce-tag"] = 815 / 706, ["bruce-frame-blue"] = 709 / 946, ["bruce-frame-cream"] = 409 / 531,
  ["bruce-painting-garden"] = 508 / 728, ["bruce-painting-pond"] = 281 / 401, ["mannequin-bare"] = 891 / 1710,
  ["mannequin-tutu"] = 891 / 1710, ["flower-bush"] = 548 / 198, column = 549 / 629, ["pillow-red"] = 225 / 118,
  ["head-hibiscus-blue"] = 286 / 298, ["head-hibiscus-yellow"] = 286 / 298, ["head-hibiscus-pink"] = 286 / 298,
  ["ribbon-blue"] = 63 / 35, ["portrait-bruce"] = 74 / 69,
  ["portrait-cheese"] = 391 / 384, ["cheese-tag"] = 815 / 706, ["cheese-card"] = 426 / 160, ["cheese-shark-framed"] = 709 / 946,
  ["cheese-pigeons-framed"] = 744 / 557, ["mannequin-cheese-trimmed"] = 1003 / 1943, ["cheese-cap"] = 573 / 378,
  chandelier = 291 / 296, ["brioche-text"] = 896 / 592, ["brioche-frame"] = 269 / 320, ["sign-atelier"] = 227 / 50, ["sign-beauty"] = 210 / 60,
  ["kiki-frame"] = 280 / 368, ["kiki-sign"] = 260 / 180, ["kiki-card"] = 113 / 47, tiara = 320 / 124,
  ["bunny-portrait"] = 65 / 87, ["hat-blue"] = 320 / 210, boots = 300 / 303, ["mannequin-kiki"] = 248 / 525,
  ["portrait-jiji"] = 100 / 98, ["head-kiki"] = 182 / 164, ["atelier-door"] = 716 / 1024 }

-- Where an art's painted part sits in its image, as fractions { left, top, right, bottom } (transparent margins).
local FR = {
  cabinet = { 8 / 557, 56 / 388, 549 / 557, 339 / 388 }, ["jewelry-box"] = { 26 / 275, 2 / 173, 271 / 275, 164 / 173 },
  perfume = { 13 / 206, 32 / 205, 187 / 206, 196 / 205 }, ["pillow-red"] = { 1 / 225, 2 / 118, 216 / 225, 114 / 118 },
  ["portrait-jiji"] = { 4 / 100, 2 / 98, 97 / 100, 96 / 98 }, ["head-kiki"] = { 22 / 182, 42 / 164, 160 / 182, 118 / 164 },
  ["portrait-cheese"] = { 20 / 391, 16 / 384, 365 / 391, 376 / 384 }, ["cheese-shark-framed"] = { 5 / 709, 18 / 946, 702 / 709, 928 / 946 },
  ["cheese-pigeons-framed"] = { 14 / 744, 3 / 557, 730 / 744, 554 / 557 }, ["mannequin-bare"] = { 186 / 891, 135 / 1710, 705 / 891, 1 },
  ["atelier-door"] = { 46 / 716, 163 / 1024, 669 / 716, 1000 / 1024 }, spotlight = { 171 / 717, 0, 540 / 717, 426 / 692 },
}
local FULL = { 0, 0, 1, 1 }

-- The oval mirror (the owner's own art), hung on the wall as in the mock: x, y (its centre) and width, in
-- pano px. glass: the oval glass's box, as fractions of the art in from each side; the reflection is clipped
-- to the ellipse in that box. gems: the character gems (one per Wardrobe.MIRROR_KINDS) set round the frame's top arc, at angles
-- (degrees from straight up) on an ellipse of radii rx, ry (fractions of the art) about the glass's centre;
-- room: a room gem's 192 px cell as a fraction of the art's width (the gem is the middle 55% of it),
-- closeup: the close-up's gem.
M.MIRROR = {
  x = 1604.5, y = 441, width = 261,
  glass = { left = 0.105, right = 0.900, top = 0.141, bottom = 0.922 },
  gems = { angles = { -44, -22, 0, 22, 44 }, rx = 0.4295, ry = 0.4155, room = 0.13, closeup = 0.08 },
}

-- The owner's rug (mock 16), laid on the carpet in front of the mirror: pano x, y of its centre, width.
-- z: over the carpet (0.15) and under the cabinet, the wardrobe and everyone who walks over it.
M.RUG = { x = 1607, y = 696, width = 280, z = 0.16 }

-- The wardrobe's painted box in the mock (it runs past the mock's right edge), pano px.
M.WARDROBE = { left = 1875, top = 268, right = 2290, bottom = 692 }
M.WARDROBE_X = (M.WARDROBE.left + M.WARDROBE.right) / 2 -- pano x of its centre

-- The gems' centres as fractions of the art, y down from its top.
function M.gem_spots()
  local G, g = M.MIRROR.gems, M.MIRROR.glass
  local cx, cy = (g.left + g.right) / 2, (g.top + g.bottom) / 2
  local out = {}
  for i, a in ipairs(G.angles) do
    local t = math.rad(a)
    out[i] = { u = cx + G.rx * math.sin(t), v = cy - G.ry * math.cos(t) }
  end
  return out
end

-- The entrance's pictures and taps: { name, x, y (centre), w, h, z, tap?, flip?, dock? } in world units.
-- half: half the view's width, which places the drape closing the far end. dock = d hangs the item from the
-- top of the view, its top d units below it (the script sets its y each frame).
function M.entrance(half)
  local A, items = M.ASPECT, {}
  local function add(it) items[#items + 1] = it; return it end
  local function picture(name, x, y, width, z) -- the booth's: centred at older-mock x, y
    local w = units(width)
    return add({ name = name, x = wx(x), y = wy(y), w = w, h = w / A[name], z = z })
  end
  local function standing(name, x, foot, height, z) -- the booth's: foot on older-mock y
    local h = units(height)
    return add({ name = name, x = wx(x), y = wy(foot) + h / 2, w = h * A[name], h = h, z = z })
  end
  -- The mock's: the painted part of `name` spans pano x l..r with its top at t.
  local function fit(name, l, t, r, z)
    local fr = FR[name] or FULL
    local aw = (r - l) / (fr[3] - fr[1])
    local ah = aw / A[name]
    local left, top = l - fr[1] * aw, t - fr[2] * ah
    return add({ name = name, x = X(left + aw / 2), y = Y(top + ah / 2), w = aw * PS, h = ah * PS, z = z })
  end
  local d = M.DOOR
  add({ name = "atelier-door", x = d.x, y = d.foot + d.h / 2, w = d.h * d.aspect, h = d.h, z = 0.2, tap = "door" })
  fit("sign-atelier", 45, 296, 272, 0.2)
  fit("brioche-frame", 292, 272, 497, 0.2)
  -- The Brioche title and its plaque, baked sharp from the mock's own type (assets/atelier/brioche-text.png).
  add({ name = "brioche-text", x = X(620), y = Y(404), w = 224 * PS, h = 224 / A["brioche-text"] * PS, z = 0.21 })
  -- A tap on a painting, its plaque or its card opens the viewer (the hall's way): a box in pano px.
  local function tap_box(tap, l, t, r, b)
    add({ name = false, tap = tap, x = X((l + r) / 2), y = Y((t + b) / 2), w = (r - l) * PS, h = (b - t) * PS, z = 0.4 })
  end
  tap_box("painting:brioche", 292, 272, 497, 515) -- the frame
  tap_box("painting:brioche", 508, 335, 732, 475) -- the title and plaque
  tap_box("painting:kiki", 788, 181, 1068, 578)   -- the frame
  tap_box("painting:kiki", 867, 588, 980, 635)    -- the card
  fit("chandelier", 372, 0, 663, 0.52).dock = 0
  fit("cabinet", 315, 566, 585, 0.25)
  fit("jewelry-box", 332, 523, 410, 0.27)
  fit("perfume", 497, 520, 560, 0.27)
  fit("hat-blue", 354, 616.5, 434, 0.27).tap = "head:lure-hat" -- worn things answer a tap: it puts them on
  fit("boots", 474, 596.3, 546, 0.27).tap = "piece:cowboy-boots"
  fit("column", 651, 553, 771, 0.3)
  fit("pillow-red", 645, 505, 777, 0.34)
  fit("tiara", 664, 505.6, 740, 0.36).tap = "head:flower-crown"
  fit("kiki-frame", 788, 195, 1068, 0.2)
  fit("kiki-card", 867, 588, 980, 0.2)
  fit("spotlight", 1085, 120, 1250, 0.1)
  fit("kiki-sign", 1048, 144, 1308, 0.3)
  fit("platform-blue", 1048, 646, 1265, 0.32)
  fit("mannequin-kiki", 1093, 360, 1240, 0.35).tap = "piece:kiki"
  fit("portrait-jiji", 1328, 330, 1393, 0.2)
  fit("column", 1303, 535, 1425, 0.3)
  fit("pillow-red", 1295, 486, 1427, 0.34)
  fit("head-kiki", 1298, 455, 1418, 0.36).tap = "head:kiki"
  fit("sign-beauty", 1494, 195, 1704, 0.2)
  local rg = M.RUG
  add({ name = "mirror-rug", x = X(rg.x), y = Y(rg.y), w = rg.width * PS, h = rg.width / A["mirror-rug"] * PS, z = rg.z })
  local mw = M.MIRROR.width
  local mirror = add({ name = "mirror", x = X(M.MIRROR.x), y = Y(M.MIRROR.y), w = mw * PS, h = mw / A.mirror * PS, z = 0.3 })
  -- The glass only: a tap there looks in.
  local g = M.MIRROR.glass
  add({ name = false, tap = "mirror", z = 0.3,
    x = mirror.x - mirror.w / 2 + (g.left + g.right) / 2 * mirror.w, w = (g.right - g.left) * mirror.w,
    y = mirror.y + mirror.h / 2 - (g.top + g.bottom) / 2 * mirror.h, h = (g.bottom - g.top) * mirror.h })
  fit("bunny-portrait", 1775, 400, 1840, 0.2)
  local W = M.WARDROBE
  local ww, wh = (W.right - W.left) * PS, (W.bottom - W.top) * PS
  add({ name = "wardrobe-closed", x = X(M.WARDROBE_X), y = Y((W.top + W.bottom) / 2), w = ww, h = wh, z = 0.3 })
  add({ name = false, tap = "wardrobe", x = X(M.WARDROBE_X), y = Y((W.top + W.bottom) / 2), w = ww * 0.92, h = wh, z = 0.3 })
  -- Swags hang from the top of the view across the entrance and on over the booth, continuing the one anchored 195 px into
  -- the booth, back past the camera's left edge.
  local sw = units(574)
  local sh = sw / A["curtain-swag"]
  local step = sw - units(14)
  local from = X(0) - 1
  local anchor = wx(M.ENTRANCE_PX + 195)
  local first = anchor - math.ceil((anchor - from) / step) * step
  local dw = units(455)
  local dh = dw / A["curtain-drape"]
  -- The entrance hangs its swags to its own end; the booth and Cheese's Corner from a swag before the booth's wall on behind the drape.
  local swags_to = M.MAX + 6.5 - dw + units(14)
  local left = first
  while left < M.END do
    add({ name = "curtain-swag", x = left + sw / 2, y = 0, w = sw, h = sh, z = 0.49, dock = 0 })
    left = left + step
  end
  left = wx(M.ENTRANCE_PX + 195 - 560)
  while left < swags_to do
    add({ name = "curtain-swag", x = left + sw / 2, y = 0, w = sw, h = sh, z = 0.486, dock = 0 })
    left = left + step
  end
  add({ name = "curtain-drape", x = M.MAX + math.min(half, 6.5) - dw / 2, y = M.CEILING - dh / 2, w = dw, h = dh, z = 0.5, flip = true })
  -- The band over the swags, up past the top of the view.
  add({ name = "white", color = M.BAND, x = (first + swags_to) / 2, y = 0, w = swags_to - first, h = 2, z = 0.491, dock = -1.975 })
  M.collection(add, picture, standing)
  M.corner(function(name, l, t, r, z)
    local it = fit(name, M.CORNER_PX + l, t, M.CORNER_PX + r, z)
    if name == "cheese-tag" then M.strings(add, it) end
    return it
  end)
  -- A price tag answers a tap as its costume does, before whatever it hangs over.
  for i, t in ipairs(M.TAGS) do
    table.insert(items, i, { name = false, tag = true, tap = t.tap, x = t.x, y = t.y, w = 76 * PS, h = 38 * PS, z = 0.5 })
  end
  return items
end

-- The price tags (Costume Atelier mock, 2026-12-24): where each hangs (its middle, world units) and what it prices. The
-- cushion of three flowers shares one.
do
  local C = M.ENTRANCE_PX + M.ROOM_W / 2
  local K = M.CORNER_PX
  M.TAGS = {
    { x = X(392), y = Y(697), ids = { "bow:lure-hat" }, tap = "head:lure-hat" },
    { x = X(511), y = Y(697), ids = { "costume:cowboy-boots" }, tap = "piece:cowboy-boots" },
    { x = X(709), y = Y(582), ids = { "bow:flower-crown" }, tap = "head:flower-crown" },
    { x = X(1162), y = Y(546), ids = { "costume:kiki" }, tap = "piece:kiki" },
    { x = X(1361), y = Y(563), ids = { "bow:kiki" }, tap = "head:kiki" },
    { x = wx(C), y = wy(424), ids = { "costume:tutu" }, tap = "piece:tutu" },
    { x = wx(C + 324), y = wy(556), ids = { "bow:hibiscus-blue", "bow:hibiscus-yellow", "bow:hibiscus-pink" }, tap = "head:hibiscus-yellow" },
    { x = X(K + 466), y = Y(560), ids = { "costume:cheese-outfit" }, tap = "piece:cheese-outfit" },
    { x = X(K + 648), y = Y(586), ids = { "bow:fish-cap" }, tap = "head:fish-cap" },
  }
end

-- The room mirror's gems round the frame's top arc (M.MIRROR.gems), over the art.
function M.room_gems(mirror)
  local d = mirror.w * M.MIRROR.gems.room
  local out = {}
  for i, s in ipairs(M.gem_spots()) do
    out[i] = { x = mirror.x + (s.u - 0.5) * mirror.w, y = mirror.y + (0.5 - s.v) * mirror.h, w = d, h = d, z = mirror.z + 0.003 }
  end
  return out
end

-- museum.css .atelier-door-glow with @keyframes door-breathe (brightness 1 -> 1.5 -> 1, 3.2 s; 1.6 s and
-- opacity 0.85 within 1.4 units, atelier.ts update): brightness, target opacity. Reduced motion holds brightness 1.
M.DOOR_NEAR = 1.4
function M.door_glow(t, near, still)
  local brightness = 1
  if not still then brightness = 1.25 - 0.25 * math.cos(2 * math.pi * t / (near and 1.6 or 3.2)) end
  return brightness, near and 0.85 or 0.35
end

-- Each form's glint and, once its costume is owned, its kept seal: the booth's, then Cheese's Corner's.
M.GLINTS, M.SEALS = {}, {}

-- A booth sign's painted strings stop short on a tall screen: these carry them on up behind the curtain.
function M.strings(add, tag)
  local from, to = tag.y + tag.h * 0.47, M.CEILING + 8
  for _, at in ipairs({ 80 / 650, 568.5 / 650 }) do
    add({ name = "white", color = { 209 / 255, 168 / 255, 126 / 255 }, x = tag.x + (at - 0.5) * tag.w, y = (from + to) / 2,
      w = tag.w * 5 / 650, h = to - from, z = 0.199 })
  end
end

-- Bruce's booth (atelier.ts buildCollection): the tag under the curtain, its spotlight, two paintings,
-- the tutu on its form over the flowers, the column with its cushion of hibiscus, Bruce's portrait.
-- The tutu (piece = "tutu") fades off the form while worn; a tap there tries it on or gives it back.
function M.collection(add, picture, standing)
  local C = M.ENTRANCE_PX + M.ROOM_W / 2
  M.strings(add, picture("bruce-tag", C - 27, -46, 406, 0.2))
  local sh = units(692)
  add({ name = "spotlight", x = wx(C - 27), y = wy(-165) - sh / 2, w = sh * M.ASPECT.spotlight, h = sh, z = 0.05 })
  picture("bruce-painting-garden", C - 371, 209, 350 * 0.74, 0.19)
  picture("bruce-frame-blue", C - 371, 209, 350, 0.2).tap = "painting:left"
  picture("bruce-painting-pond", C + 336, 148, 201 * 0.72, 0.19)
  picture("bruce-frame-cream", C + 336, 148, 201, 0.2).tap = "painting:right"
  local unit = units(450) / 525
  local cw, ch = (173 + 124) * unit, (525 + 45) * unit
  local form = { x = wx(C), y = wy(610) + ch / 2, w = cw, h = ch }
  add({ name = "mannequin-bare", x = form.x, y = form.y, w = cw, h = ch, z = 0.35 })
  picture("platform-blue", C, 632, 276, 0.32)
  add({ name = "mannequin-tutu", x = form.x, y = form.y, w = cw, h = ch, z = 0.36, piece = "tutu" })
  -- The web picks the form's painted pixels; its body is about the middle 0.7 of the canvas.
  add({ name = false, tap = "piece:tutu", x = form.x, y = form.y, w = cw * 0.7, h = ch, z = 0.36 })
  -- The bush's flowers: a tap puts the flower crown on (after the form's box, so the form wins where they overlap).
  local bush = picture("flower-bush", C - 11, 627, 371, 0.4)
  bush.tap = "head:flower-crown"
  M.GLINTS[1] = { x = wx(C), y = wy(300), w = units(210), piece = "tutu" }
  M.SEALS[1] = { x = wx(C + 70), y = wy(200), w = units(30), piece = "tutu" }
  local px = C + 324
  standing("column", px, 680, 225, 0.3)
  picture("pillow-red", px, 433, 210, 0.34)
  for _, h in ipairs({ { "blue", -62, 398, 0.2 }, { "yellow", 0, 386, 0 }, { "pink", 62, 398, -0.2 } }) do
    local flower = picture("head-hibiscus-" .. h[1], px + h[2], h[3], 78, 0.36)
    flower.rot, flower.tap = h[4], "head:hibiscus-" .. h[1]
  end
  picture("ribbon-blue", C + 151, 282, 60, 0.21)
  picture("portrait-bruce", C + 148, 211, 116, 0.2)
end

-- Cheese's Corner, by @vensroom: the tag under the curtain and its spotlight, two framed paintings (the pigeons' card
-- under theirs), Cheese's portrait, the outfit on its form over the flowers, the column with the cap on its
-- cushion. put(name, l, t, r, z) spans the painted part of `name` over the artist's mock's x l..r, its top at y t.
function M.corner(put)
  put("cheese-tag", 351, 55, 612, 0.2)
  put("spotlight", 415, 122, 570, 0.05)
  put("cheese-shark-framed", 198, 302, 368, 0.2).tap = "painting:shark"
  put("cheese-pigeons-framed", 577, 279, 809, 0.2).tap = "painting:pigeons"
  put("cheese-card", 657, 473, 728, 0.2).tap = "painting:pigeons"
  put("portrait-cheese", 490, 320, 550, 0.2)
  put("platform-blue", 370, 648, 566, 0.32)
  put("mannequin-bare", 420, 376, 516, 0.35)
  local form = put("mannequin-cheese-trimmed", 383, 376, 534, 0.36)
  form.piece, form.tap = "cheese-outfit", "piece:cheese-outfit"
  put("flower-bush", 343, 637, 600, 0.4)
  put("column", 590, 553, 711, 0.3)
  put("pillow-red", 581, 508, 714, 0.34)
  put("cheese-cap", 609, 486, 692, 0.36).tap = "head:fish-cap"
  M.GLINTS[2] = { x = form.x, y = form.y + 0.12 * form.h, w = 0.8 * form.w, piece = "cheese-outfit" }
  M.SEALS[2] = { x = form.x + 0.42 * form.w, y = form.y + 0.45 * form.h, w = units(30), piece = "cheese-outfit" }
end

-- Glints and beacons (atelier.ts glint, beacon; museum.css .atelier-glint, .atelier-beacon) as world boxes:
-- { x, y, w, h, key (what makes it rest: "closet", "mirror" or a costume's id), seed (mock x) }.
function M.glints()
  local W = M.WARDROBE
  local wcy, wcx = Y((W.top + W.bottom) / 2), X(M.WARDROBE_X)
  local mw = M.MIRROR.width * PS
  local mh = mw / M.ASPECT.mirror
  local mx, my = X(M.MIRROR.x), Y(M.MIRROR.y)
  local g = M.MIRROR.glass
  local glass_y = my + (0.5 - (g.top + g.bottom) / 2) * mh
  local function box(x, y, w, aspect, key, seed) return { x = x, y = y, w = w, h = w / aspect, key = key, seed = seed } end
  local ww = (W.right - W.left) * PS
  local out = {
    glints = {
      box(wcx, wcy, ww * 0.24, 1.4, "closet", 1100),
      box(mx, glass_y, 0.7 * (g.right - g.left) * mw, 0.8, "mirror", M.MIRROR.x),
    },
    beacons = { box(wcx, wcy, ww * 1.16, 0.9, "closet"), box(mx, my, mw * 1.18, M.ASPECT.mirror, "mirror") },
  }
  for _, g in ipairs(M.GLINTS) do out.glints[#out.glints + 1] = box(g.x, g.y, g.w, 0.95, g.piece, ox(DOOR_PX + (g.x + 3.1) / PS)) end
  return out
end

-- A glint's three stars: { u, v (fractions of its box, y down), size } and each one's delay into the 2.6 s loop.
M.STARS = { { 0.16, 0.2, 1 }, { 0.84, 0.38, 0.75 }, { 0.3, 0.82, 0.6 } }
function M.star_delay(seed, u) return ((seed * 0.013) % 2.6 + u * 100 * 0.031) % 2.6 end

local function ease(a, b, f) f = f * f * (3 - 2 * f); return a + (b - a) * f end
-- globals.css @keyframes atelier-glint at t seconds into the loop: opacity, scale, turn (radians).
function M.star(t)
  local p = (t % 2.6) / 2.6
  if p < 0.45 then return 0, 0.3, 0 end
  if p < 0.65 then local f = (p - 0.45) / 0.2; return ease(0, 0.95, f), ease(0.3, 1, f), ease(0, math.pi / 4, f) end
  if p < 0.85 then local f = (p - 0.65) / 0.2; return ease(0.95, 0, f), ease(1, 0.4, f), ease(math.pi / 4, math.pi / 2, f) end
  local f = (p - 0.85) / 0.15
  return 0, ease(0.4, 0.3, f), ease(math.pi / 2, 0, f)
end

-- @keyframes atelier-beacon: opacity, scale, t seconds in.
function M.beacon(t)
  local f = (1 - math.cos(t / 3.4 * 2 * math.pi)) / 2
  return 0.22 + 0.4 * f, 0.94 + 0.1 * f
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
    out[#out + 1] = { name = "carpet", x = -10 + (c + 0.5) * cw, y = -ch / 2 + M.CARPET_RISE, w = cw + 0.04, h = ch, z = 0.15, flip = c % 2 == 1 } -- every other tile mirrored: the art is not seamless
  end
  out[#out + 1] = { name = "white", color = M.CARPET, x = (x0 + x1) / 2, y = (-ch + M.CARPET_RISE + 0.05 - 3) / 2, w = x1 - x0 + 2, h = 3 - ch + M.CARPET_RISE + 0.05, z = 0.14 }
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
function M.closet(W, H, safe, o)
  safe = safe or {}
  o = o or {}
  local L = {}
  -- o.tap: the close-up's controls' real CSS size in layout units (a sideways phone's scene is drawn
  -- at 65%, so 44 CSS px is 68 layout px). Without it the 390x844 design's own sizes are kept.
  local tap = o.tap
  local tab_h = tap and math.max(42, tap) or 42
  local done_w = tap and math.max(60, tap) or 60
  local shuffle_w = tap and math.max(48, tap) or 48
  local top, bottom = 14 + (safe.top or 0), 16 + (safe.bottom or 0)
  local gap = clamp(6, 0.016 * H, 14)
  local inner = W - 24
  local stage_h = math.max(0, math.min(H - top - bottom - (tab_h + 128 + 24 + done_w) - 4 * gap, 0.54 * H))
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
  local tab_w = tap and math.max(64, tap) or 64
  local tabs_x = tap and (W / 2 - tab_w - 6) or (W / 2 - 70)
  L.tabs = { { x = tabs_x, y = y, w = tab_w, h = tab_h }, { x = tabs_x + tab_w + 12, y = y, w = tab_w, h = tab_h } }
  y = y + tab_h + gap
  local wheel_w = math.min(inner, 440)
  L.wheel = { x = (W - wheel_w) / 2, y = y, w = wheel_w, h = 128 }
  y = y + 128 + gap
  L.price = { x = W / 2, y = y, w = 0, h = 24 }
  y = y + 24 + gap
  local aw = math.min(inner, 420)
  local ax = (W - aw) / 2
  L.shuffle = { x = ax, y = y + (done_w - shuffle_w) / 2, w = shuffle_w, h = shuffle_w }
  L.done = { x = ax + aw - done_w, y = y, w = done_w, h = done_w }
  local close = tap and math.max(44, tap) or 44
  -- Clear of the notch/rounded corner as well as the edge.
  L.close = { x = W - 12 - (safe.right or 0) - close, y = 12 + (safe.top or 0), w = close, h = close }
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
function M.mirror(W, H, safe, o)
  safe = safe or {}
  o = o or {}
  local L = {}
  -- o.tap: the close-up's controls' real CSS size in layout units (see M.closet).
  local tap = o.tap
  local arrow = tap and math.max(44, tap) or 44
  local gap = clamp(6, 0.02 * W, 24)
  local aspect = M.ASPECT.mirror
  local fh = math.min(0.86 * H, 680, (W - 116) / aspect)
  local fw = fh * aspect
  local top = 12 + (safe.top or 0)
  local avail = H - top - 12 - (safe.bottom or 0)
  L.frame = { x = (W - fw) / 2, y = top + (avail - fh) / 2, w = fw, h = fh }
  local f = L.frame
  L.prev = { x = f.x - gap - arrow, y = f.y + fh / 2 - arrow / 2, w = arrow, h = arrow }
  L.next = { x = f.x + fw + gap, y = L.prev.y, w = arrow, h = arrow }
  local G = M.MIRROR.glass
  -- The oval glass's box: the reflections are clipped to the ellipse in it.
  L.glass = { x = f.x + G.left * fw, y = f.y + G.top * fh, w = (G.right - G.left) * fw, h = (G.bottom - G.top) * fh }
  local g = L.glass
  L.reflection = { x = g.x + 0.15 * g.w, y = g.y + 0.1 * g.h, w = 0.7 * g.w, h = 0.78 * g.h }
  L.step = 0.66 * g.w -- how far apart the reflections stand
  -- The figure stands on the reflection's foot, clear of the oval's narrowing bottom, most of the glass tall.
  L.feet_y = L.reflection.y + L.reflection.h
  L.figure_h = 0.74 * g.h
  local d = M.MIRROR.gems.closeup * fw
  L.gems = {}
  for i, s in ipairs(M.gem_spots()) do
    L.gems[i] = { x = f.x + s.u * fw - d / 2, y = f.y + s.v * fh - d / 2, w = d, h = d }
  end
  L.close = { x = W - 12 - (safe.right or 0) - arrow, y = 12 + (safe.top or 0), w = arrow, h = arrow }
  return L
end

-- AtelierLoading.tsx -------------------------------------------------------------------------------

-- The dress form's seam (viewBox units): the needle's path, as lines, cubics (C) and quadratics (Q).
local SEAM = {
  { "C", 96, 74, 84, 96, 82, 122, 96, 150 }, { "C", 96, 150, 101, 160, 101, 168, 94, 178 }, { "L", 94, 178, 70, 238 },
  { "Q", 70, 238, 120, 252, 170, 238 }, { "L", 170, 238, 146, 178 }, { "C", 146, 178, 139, 168, 139, 160, 144, 150 },
  { "C", 144, 150, 158, 122, 156, 96, 144, 74 }, { "Q", 144, 74, 120, 66, 96, 74 },
}
local function seg_at(g, t)
  local u = 1 - t
  if g[1] == "L" then return g[2] + (g[4] - g[2]) * t, g[3] + (g[5] - g[3]) * t end
  if g[1] == "Q" then
    return u * u * g[2] + 2 * u * t * g[4] + t * t * g[6], u * u * g[3] + 2 * u * t * g[5] + t * t * g[7]
  end
  return u * u * u * g[2] + 3 * u * u * t * g[4] + 3 * u * t * t * g[6] + t * t * t * g[8],
    u * u * u * g[3] + 3 * u * u * t * g[5] + 3 * u * t * t * g[7] + t * t * t * g[9]
end
local table_ -- { {length so far, segment, t, x, y}, ... }, built once
local function arc_table()
  if table_ then return table_ end
  table_ = {}
  local total, px, py = 0, 96, 74
  for _, g in ipairs(SEAM) do
    for k = 1, 64 do
      local x, y = seg_at(g, k / 64)
      total = total + math.sqrt((x - px) ^ 2 + (y - py) ^ 2)
      table_[#table_ + 1] = { total, x, y }
      px, py = x, y
    end
  end
  return table_
end

-- The needle at offset-distance u (0..1) along the seam: x, y (viewBox units) and its heading
-- (offset-rotate: auto, radians, y down), and the seam's length.
function M.seam_at(u)
  local list = arc_table()
  local total = list[#list][1]
  local want = (u % 1) * total
  local lo, hi = 1, #list
  while lo < hi do
    local mid = math.floor((lo + hi) / 2)
    if list[mid][1] < want then lo = mid + 1 else hi = mid end
  end
  local b = list[lo]
  local a = list[lo - 1] or { 0, 96, 74 }
  local f = b[1] > a[1] and (want - a[1]) / (b[1] - a[1]) or 0
  return a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f, math.atan2(b[3] - a[3], b[2] - a[2]), total
end

-- The curtain's boxes in CSS px at W x H, measured from the web's DOM at 390 x 844 (flex column, centred,
-- gap 0.4em): the art (52% wide up to 220 px, 240 x 300), the title (Beth Ellen 29.28 px, a 65 px line)
-- and the note (13.18 px capitals, a 12 px line).
function M.loading(W, H, o)
  o = o or {}
  -- A sideways phone draws this 600-tall screen at 0.5-0.65: the web's 220 px art and 13 px note would
  -- arrive tiny, so the phone gets a larger art block and type (still the same centred column).
  local phone = o.phone == true
  local ts = phone and 1.6 or 1
  local aw = math.min((phone and 0.62 or 0.52) * W, phone and 300 or 220)
  local ah = aw * 300 / 240
  local title_h, note_h = 65 * ts, 12 * ts
  local block = ah + 6.4 + 5.856 + title_h + 6.4 + note_h -- art, gap, title's top margin, title, gap, note
  local top = (H - block) / 2
  local art = { x = (W - aw) / 2, y = top, w = aw, h = ah }
  local title = { x = 0, y = top + ah + 6.4 + 5.856, w = W, h = title_h }
  return { art = art, title = title, note = { x = 0, y = title.y + title_h + 6.4, w = W, h = note_h },
    unit = aw / 240, type_scale = ts }
end

return M

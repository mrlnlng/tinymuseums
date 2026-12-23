-- The web's boxes at 390x844 (getBoundingClientRect of .closet-* and .mirror-view-*), measured from the
-- dev server; lua/atelier.lua must lay out the same.
local A = require "lua.atelier"

local function box(r, x, y, w, h, what)
  near(r.x, x, 0.6, what .. " x"); near(r.y, y, 0.6, what .. " y"); near(r.w, w, 0.6, what .. " w"); near(r.h, h, 0.6, what .. " h")
end

test("atelier: the closet lays out as the web's at 390x844", function()
  local L = A.closet(390, 844)
  box(L.stage, 12, 14, 366, 455.8, "stage")
  box(L.spotlight, -41.1, 14, 472.2, 455.8, "spotlight")
  box(L.podium, 74.1, 390.8, 241.8, 60.7, "podium")
  box(L.tabs[1], 125, 483.3, 64, 42, "outfits tab")
  box(L.tabs[2], 201, 483.3, 64, 42, "headpieces tab")
  box(L.wheel, 12, 538.8, 366, 128, "wheel")
  box(L.shuffle, 12, 723.8, 48, 48, "surprise me")
  box(L.done, 318, 717.8, 60, 60, "wear this")
  box(L.close, 334, 12, 44, 44, "close")
  box(A.bubble(L.wheel, 0), 153, 548.8, 84, 84, "middle bubble")
  box(A.bubble(L.wheel, 1), 251.3, 567.4, 63.8, 63.8, "next bubble")
  box(A.bubble(L.wheel, -2), 18.4, 601.1, 43.7, 43.7, "second bubble back")
  box(A.bubble(L.wheel, 3), 359.6, 636.8, 37.8, 37.8, "third bubble on")
end)

-- The oval mirror (2026-12-10) has its own art, so its close-up no longer follows the web's tall mirror.
test("atelier: the oval mirror's close-up lays out at 390x844", function()
  local L = A.mirror(390, 844)
  box(L.frame, 58, 245.9, 274, 352.3, "frame")
  near(L.frame.w / L.frame.h, 420 / 540, 1e-9, "the art's own shape")
  box(L.glass, 86.8, 295.5, 217.8, 275.1, "glass")
  box(L.prev, 6.2, 400, 44, 44, "previous")
  box(L.next, 339.8, 400, 44, 44, "next")
  box(L.reflection, 119.4, 323, 152.5, 214.6, "reflection")
  near(L.step, 143.8, 0.6, "reflection step")
  -- The figure stands inside the oval: its feet where the glass is still wide enough, its head below the top.
  local g = L.glass
  local function across(y) local v = (y - g.y - g.h / 2) / (g.h / 2); return g.w * math.sqrt(math.max(0, 1 - v * v)) end
  ok(L.feet_y < g.y + g.h and across(L.feet_y) > 0.55 * g.w, "feet clear of the oval's bottom")
  ok(L.feet_y - L.figure_h > g.y + 0.1 * g.h, "head below the top of the glass")
  -- The gems sit round the frame's top arc, left to right and mirror-symmetric.
  eq(#L.gems, 5)
  for i = 2, 5 do ok(L.gems[i].x > L.gems[i - 1].x, "gems run left to right") end
  local cx = L.frame.x + L.frame.w / 2
  near(cx - (L.gems[1].x + L.gems[1].w / 2), (L.gems[5].x + L.gems[5].w / 2) - cx, 2, "symmetric about the glass")
  ok(L.gems[3].y + L.gems[3].h / 2 < g.y + 0.06 * g.h, "on the frame, at the top of the glass")
end)

test("atelier: the room's oval mirror has a gem per character round its frame", function()
  local mirror
  for _, it in ipairs(A.entrance(1.8)) do if it.name == "mirror" then mirror = it end end
  near(mirror.w / mirror.h, 420 / 540, 1e-9, "the art's own shape")
  local gems = A.room_gems(mirror)
  eq(#gems, #require("lua.wardrobe").MIRROR_KINDS)
  near(gems[1].w, mirror.w * 0.13, 1e-9, "gem cell")
  for i, s in ipairs(A.gem_spots()) do
    near(gems[i].x, mirror.x + (s.u - 0.5) * mirror.w, 1e-9, "gem x")
    near(gems[i].y, mirror.y + (0.5 - s.v) * mirror.h, 1e-9, "gem y")
  end
  ok(gems[3].y > mirror.y + mirror.h * (0.5 - 0.141 - 0.02), "the top gems at the glass's top edge")
  ok(gems[1].y < gems[2].y, "the outer gems lower on the arc")
  ok(gems[1].z > mirror.z, "over the mirror art")
end)

test("atelier: the owner's rug lies on the carpet in front of the mirror, under whoever walks over it", function()
  local L = require "lua.layers"
  local rug, mirror
  for _, it in ipairs(A.entrance(1.8)) do
    if it.name == "mirror-rug" then rug = it elseif it.name == "mirror" then mirror = it end
  end
  ok(rug, "the rug is laid")
  near(rug.w / rug.h, 472 / 188, 1e-9, "the art's own shape")
  ok(math.abs(rug.x - mirror.x) < 0.1 * mirror.w, "under the mirror")
  ok(rug.w > 0.95 * mirror.w and rug.w < 1.2 * mirror.w, "about as wide as the frame, as in the mock")
  local feet = require("main.fixture").bunny.centerY - require("main.fixture").bunny.height / 2
  ok(rug.y < 0, "on the carpet, its middle below the floor line")
  ok(math.abs(rug.y - rug.h / 2 - feet) < 0.1, "its front edge at the visitor's feet")
  ok(rug.y + rug.h / 2 < mirror.y - mirror.h / 2, "below the mirror")
  ok(rug.z > 0.15 and rug.z < 0.25, "over the carpet, under the cabinet and wardrobe")
  ok(rug.z < L.PLAYER and rug.z < L.NPC.shadow, "under the visitor and the NPCs")
  eq(rug.tap, nil, "takes no taps")
end)

test("atelier: the larger mirror and its rug fit between the cabinet and the wardrobe", function()
  local cabinet, mirror, wardrobe, rug
  for _, it in ipairs(A.entrance(1.8)) do
    if it.name == "cabinet" then cabinet = it elseif it.name == "mirror" then mirror = it
    elseif it.name == "wardrobe-closed" then wardrobe = it elseif it.name == "mirror-rug" then rug = it end
  end
  local cabinet_right = cabinet.x - cabinet.w / 2 + 549 / 557 * cabinet.w -- the art's painted right edge
  ok(mirror.x - mirror.w / 2 >= cabinet_right, "clear of the cabinet")
  ok(mirror.x + mirror.w / 2 <= wardrobe.x - wardrobe.w / 2, "clear of the wardrobe")
  near(mirror.w, 261 * A.PS, 1e-9, "261 mock pixels, as in the owner's mock")
  ok(wardrobe.x + wardrobe.w / 2 <= A.END, "the wardrobe stays in the entrance")
  ok(mirror.y - mirror.h / 2 > 0, "the mirror hangs on the wall, above the floor")
  near(rug.w / mirror.w, 280 / 261, 0.01, "the rug keeps its size against the mirror")
end)

test("atelier: the door glow breathes, brightens near and holds still", function()
  local b, o = A.door_glow(0, false, false)
  near(b, 1, 1e-9, "breath starts at brightness 1"); near(o, 0.35, 1e-9, "far opacity")
  near((A.door_glow(1.6, false, false)), 1.5, 1e-9, "far breath peaks at 1.6 s")
  near((A.door_glow(0.8, true, false)), 1.5, 1e-9, "near breath peaks at 0.8 s")
  near(select(2, A.door_glow(0, true, false)), 0.85, 1e-9, "near opacity")
  near((A.door_glow(0.8, true, true)), 1, 1e-9, "reduced motion holds brightness")
end)

test("atelier: the door, the mirror's glass and the wardrobe answer taps", function()
  local items = A.entrance(1.8)
  -- The web's view at 390x844: camera x -2.26, 108.35 CSS px per unit, the floor 0.7766 of the way down.
  local function at(px, py) return -2.26 + (px - 195) / 108.35, (844 * 0.7766 - py) / 108.35 end
  eq(A.tap(items, at(104, 500)), "door") -- inside the web's "To the hall" button
  eq(A.tap(items, at(300, 200)), nil)
  local mx, my = A.pano_x(A.MIRROR.x), A.pano_y(A.MIRROR.y)
  eq(A.tap(items, mx, my), "mirror")
  eq(A.tap(items, mx, my + 0.5 * A.MIRROR.width * A.PS / (420 / 540) - 0.05), nil) -- the frame's crown, above the glass
  eq(A.tap(items, A.pano_x(A.WARDROBE_X), A.pano_y(480)), "wardrobe")
  eq(A.tap(items, A.pano_x(400), A.pano_y(400)), "painting:brioche", "the Brioche frame opens the viewer")
  eq(A.tap(items, A.pano_x(620), A.pano_y(420)), "painting:brioche", "so does its plaque")
  eq(A.tap(items, A.pano_x(900), A.pano_y(380)), "painting:kiki", "Kiki's frame")
  eq(A.tap(items, A.pano_x(920), A.pano_y(610)), "painting:kiki", "and its card")
  near(A.WARDROBE_X, 2082.5, 1e-9, "the mock's wardrobe, past the mock's right edge")
  local lo, hi = A.camera_bounds()
  ok(lo < A.FLOOR.min and hi > A.FLOOR.max)
  ok(#A.backdrop(-6, 8, 6) > 10)
end)

test("atelier: Bruce's booth joins the entrance, its tutu tried on by a tap", function()
  local items = A.entrance(1.8)
  -- atelier-layout.ts: the booth's form 560 older-mock px into its room, its end 1120 px on; the room begins where the entrance ends.
  local E = A.ENTRANCE_PX
  eq(A.tap(items, (E + 560 - 297) / 198, (628 - 400) / 198), "piece:tutu")
  eq(A.tap(items, (E + 560 - 371 - 297) / 198, (628 - 209) / 198), "painting:left")
  eq(A.tap(items, (E + 560 + 336 - 297) / 198, (628 - 148) / 198), "painting:right")
  local tutu
  for _, it in ipairs(items) do if it.piece == "tutu" then tutu = it end end
  near(tutu.h, 450 * 570 / 525 / 198, 1e-9, "the form's canvas height")
  eq(#A.glints().glints, 4)
end)

test("atelier: Cheese's Corner follows Bruce's booth as in the artist's mock, the camera stopping near its end", function()
  local items = A.entrance(1.8)
  local function at(px, py) return A.tap(items, A.pano_x(A.CORNER_PX + px), A.pano_y(py)) end
  near(A.CORNER, (A.ENTRANCE_PX + 1120 - 297) / 198, 1e-9, "where the booth ends")
  near(A.MAX, A.CORNER_END - 120 / 198, 1e-9, "the end")
  local _, hi = A.camera_bounds()
  near(hi, A.MAX + 0.15, 1e-9, "camera stop")
  eq(at(283, 414), "painting:shark"); eq(at(693, 370), "painting:pigeons"); eq(at(715, 486), "painting:pigeons")
  eq(at(468, 500), "piece:cheese-outfit"); eq(at(650, 512), "head:fish-cap")
  local by = {}
  for _, it in ipairs(items) do if it.name and it.x > A.CORNER then by[it.name] = it end end
  ok(by["cheese-shark-framed"].x - by["cheese-shark-framed"].w / 2 > A.CORNER, "clear of the booth")
  ok(by["cheese-pigeons-framed"].x + by["cheese-pigeons-framed"].w / 2 < A.CORNER_END, "inside its own room")
  eq(by["mannequin-cheese-trimmed"].piece, "cheese-outfit")
  near(by["mannequin-bare"].x, A.pano_x(A.CORNER_PX + 468), 0.02, "the bare form stands under the dressed one")
end)

test("atelier: glint stars and beacons follow the web's keyframes", function()
  local o, k = A.star(0)
  eq(o, 0); near(k, 0.3, 1e-9, "rest")
  o, k = A.star(0.65 * 2.6)
  near(o, 0.95, 1e-9, "peak"); near(k, 1, 1e-9, "peak scale")
  near(A.star_delay(1100, 0.16), (1100 * 0.013 % 2.6 + 16 * 0.031) % 2.6, 1e-9, "delay")
  near(A.beacon(1.7), 0.62, 1e-9, "beacon at its brightest")
end)

test("atelier: the loading curtain lays out as the web's at 390x844, the needle follows the seam", function()
  local L = A.loading(390, 844)
  near(L.art.x, 93.59, 0.01); near(L.art.y, 247.44, 0.05); near(L.art.w, 202.8, 0.01); near(L.art.h, 253.48, 0.05)
  near(L.title.y, 513.16, 0.05); near(L.note.y, 584.55, 0.05)
  local x, y, heading = A.seam_at(0)
  near(x, 96, 1e-9); near(y, 74, 1e-9); ok(heading > math.pi / 2) -- down and to the left
  local x2, y2 = A.seam_at(1); near(x2, 96, 1e-6); near(y2, 74, 1e-6)
  local bx, by = A.seam_at(0.5); ok(by > 230 and bx > 120) -- halfway round, along the hem
end)

test("atelier: a phone's safe-area inset keeps the close-up's close button clear", function()
  -- 44 real CSS px on a 828x309 phone is 85.4 layout px (the close-up is drawn at 309/600).
  local safe = { top = 0, right = 44 * 600 / 309, bottom = 0, left = 44 * 600 / 309 }
  local tap = 44 * 600 / 309
  local closet = A.closet(1608, 600, safe, { tap = tap })
  near(closet.close.x + closet.close.w, 1608 - 12 - safe.right, 0.6, "closet close clears the notch")
  local mirror = A.mirror(1608, 600, safe, { tap = tap })
  near(mirror.close.x + mirror.close.w, 1608 - 12 - safe.right, 0.6, "mirror close clears the notch")
  ok(mirror.close.x + mirror.close.w <= 1608 - safe.right, "mirror close inside the safe area")
end)

test("atelier: a sideways phone's loading curtain gets readable type and a larger dress form", function()
  local L = A.loading(1608, 600, { phone = true })
  ok(L.type_scale and L.type_scale > 1.4, "the phone lifts the type above the web's 13 px")
  ok(L.art.w >= 290, "a larger dress form")
  ok(L.art.y >= 0 and L.note.y + L.note.h <= 600, "the whole block still fits the 600-tall layout")
  local W = A.loading(390, 844)
  eq(W.type_scale, 1)
  near(W.art.w, 202.8, 0.01)
end)

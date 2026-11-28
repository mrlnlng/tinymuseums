-- The hall's entrance bay in the web hall's world units (1 unit = 1 three.js unit; y up, y = 0 the
-- floor line; x/y of a sprite are its centre; larger z is nearer the camera and draws on top).
-- Paths are under apps/web/src/features/hall/scene/. Widths are height * the @2x art's aspect,
-- as the web hall sizes planes (lobby.ts:133,145,184,198); the art is assets/hall/<image>.png.
-- The first gallery bay (layout.ts gallery-1): hall slots 0-3 of epoch 33 from the local data
-- (tools/export-fixture.mjs PIECES), laid out with layout.ts computeLayout's arithmetic, in its order,
-- so the numbers match it exactly (tools/parity.mjs checks them against computeLayout).
local GAP, SCALE, PX_PER_UNIT = 1.2, 1.28, 400  -- config.ts:62 piece.gap/scale; core media/collage.ts:14,25 (frame v6)
local BOTTOM = 0.47                             -- config.ts:59 displayBottomY
-- The pond door hangs under slot 2 (local museum_doors.published: x 17.3, forest, scale 0.3, under),
-- so that painting hangs higher: door top + UNDER_ROOM - displayBottomY (layout.ts:84,90,146-148).
local DOOR_TOP = -0.26 + 2.8 * 0.3              -- layout.ts:81 HALL_DOOR_FOOT; core rooms/doors.ts:69 DOOR_HEIGHT
local LIFT = { [3] = math.max(0, DOOR_TOP + 0.08 - BOTTOM) }
local PLAQUE_W = 0.86                           -- config.ts:64
local PLAQUE_H = PLAQUE_W / (811 / 400)         -- scene.ts:323, @2x plaque aspect
local PLAQUE_Y = math.max(BOTTOM - 0.05 - PLAQUE_H / 2, 0.17 + 0.03 + PLAQUE_H / 2) -- scene.ts:324-327; config.ts:12,64

local paintings, plaques = {}, {}
local cursor = 6.75                             -- layout.ts:121 cursor = lobby.length
local pedestal_x, last_end
for i, f in ipairs({
  { id = "piece-af5e9007", piece_id = "af5e9007-78f3-401e-bc52-78dc3e339f50", title = "Jiji Learns to Fish", px = { 821, 1160 } },
  { id = "piece-3a6206aa", piece_id = "3a6206aa-a476-442b-a4f4-815d2796bab9", title = "Totoro's Starry Night", px = { 821, 1160 } },
  { id = "piece-0df110f9", piece_id = "0df110f9-dd63-4d8c-80e3-c3c23e84df84", title = "Mononoke's Meadow", px = { 1160, 821 } },
  { id = "piece-d4e24f47", piece_id = "d4e24f47-9655-4390-a0aa-70cb1b8c6505", title = "Kiki on an Art Retreat", px = { 821, 1160 } },
}) do
  local w = f.px[1] / PX_PER_UNIT * SCALE       -- scene.ts:45-48 wallSize; core domain/epoch.ts canvas = px / framePxPerUnit
  local h = f.px[2] / PX_PER_UNIT * SCALE
  local x = cursor + w / 2                      -- layout.ts:125 (no door blocks this stretch: layout.ts:94-104)
  local lift = LIFT[i] or 0
  -- Painting: group at (x, lift, 0), plane centred at bottom + h/2 (scene.ts:308,316); taps hit its whole
  -- rectangle, nearest first (scene.ts:432-443 hitTest has no alpha test), hence mask = false.
  paintings[i] = { name = f.id, x = x, y = lift + (BOTTOM + h / 2), w = w, h = h, z = 0,
    interactive = true, mask = false, piece_id = f.piece_id, title = f.title, slot = i - 1,
    remote = "pieces/" .. f.id .. ".png" } -- streamed at runtime, like scene.ts beginLoad; not in hall.atlas
  -- Its plaque board under it (scene.ts:323-337); the title text is drawn at runtime, not here.
  plaques[i] = { name = "plaque", x = x, y = lift + PLAQUE_Y, w = PLAQUE_W, h = PLAQUE_H, z = 0.4, interactive = false }
  cursor = cursor + w
  last_end = cursor
  -- layout.ts:133-136: a pedestal stands in the gap after slot i when hasPedestal(i) (layout.ts:169-172);
  -- of slots 0-3 only slot 1 has one. The next one (after slot 3) sits on gallery-1's far edge and the
  -- hall only shows it once gallery-2 is built (scene.ts syncGalleries: x < room.endX), so it is left out.
  if i == 2 then pedestal_x = cursor + GAP / 2 end
  cursor = cursor + GAP
end
local gallery_max_x = (last_end + cursor) / 2 -- layout.ts:49 cutRooms: the join is mid-gap after slot 3

local world = {
  view_height = 6.4,          -- config.ts:5  frustum height = max(view_height, min_visible_width / aspect) (cameras.ts:18)
  min_visible_width = 3.6,    -- config.ts:6
  floor_top_ratio = 0.7766,   -- config.ts:7  camera y = frustum height * (floor_top_ratio - 0.5) (config.ts:288-289, cameras.ts:33)
  camera_z = 24,              -- cameras.ts:33 (orthographic, near 0.1, far 200: cameras.ts:10)
  floor_y = 0,                -- backdrop.ts:83 the floor plane's top edge sits at y = 0
  start_x = 0,                -- config.ts:115 lobby.startX, where the visitor starts
  minX = -3.6,                -- config.ts:114 lobby.minX; rooms/hall/room.ts:538 floor strip minX
  -- Legacy walks to hall.layout.totalLength (rooms/hall/room.ts:538), which grows as slices load; here
  -- the walk stops at the end of the first gallery (layout.ts gallery-1 endX, about 22.54).
  maxX = gallery_max_x,
  lobby_max_x = 6.75,         -- config.ts:113 lobby.length, the entrance room's end (layout.ts:109)
  bay_width = gallery_max_x - -3.6,
}

-- Repeating backdrop strips, drawn under everything (backdrop.ts). tile_w is one texture repeat.
local backdrop = {
  { image = "hall-wallpaper", y = 30 / 2, h = 30, z = -0.5, tile_w = 4.4, tile_h = 4.4 / (750 / 378) }, -- backdrop.ts:17,69-73; config.ts:11
  { image = "hall-baseboard", y = 0.17 / 2, h = 0.17, z = -0.45, tile_w = 0.17 * 987 / 35 },             -- backdrop.ts:89-94; config.ts:12
  { image = "floor", y = -2.6 / 2, h = 2.6, z = -0.4, tile_w = 2.6 * 1588 / 329 },                       -- backdrop.ts:16,79-83,139
  pattern_origin_x = -60,                                                                                 -- backdrop.ts:13 tiles are anchored here
}

-- Sprites in draw order (back to front). name is both the atlas image id and the mask name.
-- interactive: tappable. blocks: its painted pixels hide what is behind from taps. mask = false: the
-- whole rectangle hits (main/hit.lua documents the rules).
local items = {
  paintings[1], paintings[2], paintings[3], paintings[4],                                                            -- z 0
  { name = "door", x = -0.09, y = 1.165, h = 2.81, w = 2.81 * 633 / 858, z = 0.2, interactive = true, mask = false }, -- config.ts:117; lobby.ts:133-141,232
  { name = "hall-christmas-tree", x = 2.02, y = 0.93, h = 3.1, w = 3.1 * 641 / 879, z = 0.3, interactive = false },  -- config.ts:121; lobby.ts:145-155
  -- pedestal.ts:33-45: variant = its index in layout.pedestalX (0 here) picks pedestal-1 of the manifest's
  -- five; its sprite is alpha-tested (scene.ts:445-449 pickPainted). Tapping it plays the owl (pedestal.ts:8-11).
  { name = "pedestal-1", x = pedestal_x, y = 0.6, h = 1.55, w = 1.55 * 338 / 460, z = 0.3, interactive = true, voice = "owl" }, -- config.ts:68-71
  { name = "help-cat-1", x = 4.39 + 0, y = 1.165, h = 1.27, w = 1.27 * 419 / 460, z = 0.35, interactive = true },    -- config.ts:120,127 (booth.x + cat.dx); lobby.ts:197-204,236
  { name = "help-center", x = 4.39, y = 1.56, h = 3.467, w = 3.467 * 811 / 1039, z = 0.4, interactive = false, blocks = true }, -- config.ts:120; lobby.ts:184-192,236
  plaques[1], plaques[2], plaques[3], plaques[4],                                                                    -- z 0.4
}

-- The visitor at rest: the idle sprites (assets.ts loadCharacterSprites), CONFIG.character size.
local bunny = {
  anim = "bunny-right", left = "bunny-left",
  x = 0,                       -- config.ts:115 lobby.startX
  centerY = 0.12,              -- config.ts:78 character.centerY
  height = 1.36,               -- config.ts:77 character.height
  width = 1.36 * 380 / 552,    -- @2x idle sprite aspect
  z = 0.7,                     -- config.ts:79 character.z
}

return { world = world, backdrop = backdrop, items = items, bunny = bunny }

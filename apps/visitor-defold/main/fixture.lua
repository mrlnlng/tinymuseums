-- The hall's entrance bay in the web hall's world units (1 unit = 1 three.js unit; y up, y = 0 the
-- floor line; x/y of a sprite are its centre; larger z is nearer the camera and draws on top).
-- Paths are under apps/web/src/features/hall/scene/. Widths are height * the @2x art's aspect,
-- as the web hall sizes planes (lobby.ts:133,145,184,198); the art is assets/hall/<image>.png.
-- The gallery beyond the lobby is not here: lua/hall.lua lays it out from GET /api/hall pages (the first
-- one bundled under assets/hall-pages), as scene.ts does.

local world = {
  view_height = 6.4,          -- config.ts:5  frustum height = max(view_height, min_visible_width / aspect) (cameras.ts:18)
  min_visible_width = 3.6,    -- config.ts:6
  floor_top_ratio = 0.7766,   -- config.ts:7  camera y = frustum height * (floor_top_ratio - 0.5) (config.ts:288-289, cameras.ts:33)
  camera_z = 24,              -- cameras.ts:33 (orthographic, near 0.1, far 200: cameras.ts:10)
  floor_y = 0,                -- backdrop.ts:83 the floor plane's top edge sits at y = 0
  start_x = 0,                -- config.ts:115 lobby.startX, where the visitor starts
  minX = -11.55,              -- the member door's foot (lua/hall.lua MEMBER_DOOR); the web's lobby.minX was -3.6
  lobby_max_x = 6.75,         -- config.ts:113 lobby.length, the entrance room's end (layout.ts:109)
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
  { name = "door", x = -0.09, y = 1.165, h = 2.81, w = 2.81 * 633 / 858, z = 0.2, interactive = true, mask = false }, -- config.ts:117; lobby.ts:133-141,232
  { name = "hall-christmas-tree", x = 2.02, y = 0.93, h = 3.1, w = 3.1 * 641 / 879, z = 0.3, interactive = true },  -- config.ts:121; lobby.ts:145-155
  { name = "help-cat-1", x = 4.39 + 0, y = 1.165, h = 1.27, w = 1.27 * 419 / 460, z = 0.35, interactive = true },    -- config.ts:120,127 (booth.x + cat.dx); lobby.ts:197-204,236
  { name = "help-center", x = 4.39, y = 1.56, h = 3.467, w = 3.467 * 811 / 1039, z = 0.4, interactive = false, blocks = true }, -- config.ts:120; lobby.ts:184-192,236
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

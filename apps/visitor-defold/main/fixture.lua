-- The flat rooms' camera and floor, in the web's world units (y up, y = 0 the floor line), and the visitor at
-- rest. Paths are under apps/web/src/features/hall/scene/.

local world = {
  view_height = 6.4,          -- config.ts:5  frustum height = max(view_height, min_visible_width / aspect) (cameras.ts:18)
  min_visible_width = 3.6,    -- config.ts:6
  floor_top_ratio = 0.7766,   -- config.ts:7  camera y = frustum height * (floor_top_ratio - 0.5) (config.ts:288-289, cameras.ts:33)
  camera_z = 24,              -- cameras.ts:33 (orthographic, near 0.1, far 200: cameras.ts:10)
  floor_y = 0,                -- backdrop.ts:83 the floor plane's top edge sits at y = 0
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

return { world = world, bunny = bunny }

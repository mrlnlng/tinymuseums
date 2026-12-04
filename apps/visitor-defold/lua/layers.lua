-- The web's draw order, as Defold z values (larger is nearer the camera). The web paints the canvas
-- scene, then HTML overlays above it, then the character host (its NPC layer under the local visitor),
-- then the HUD. A sprite that should sit under the visitor has a z below PLAYER; only the HUD and a
-- modal (the guide talk card) may cover the visitor. Keep this table the one place the order is set.
local M = {}

-- Canvas effects the web draws over the scene but under every character: the hall's edge vignette and
-- the pond's step mark / ripple bobber (both HTML over the canvas on the web).
M.AMBIENCE = 0.52
-- A door's guide is an HTML button over the canvas, so below the character host (and below its NPC layer).
M.GUIDE = { shadow = 0.55, body = 0.56, badge = 0.57 }
-- Wandering residents/wanderers are in the character host's low npc-layer: above every HTML canvas
-- overlay, below the local visitor.
M.NPC = { shadow = 0.58, body = 0.60, badge = 0.66 }
-- The visitor, and the start of its painted rig's depth budget (Rig.depth orders add up to ~0.03).
M.PLAYER = 0.70

return M

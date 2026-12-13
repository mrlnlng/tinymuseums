-- The web's draw order, as Defold z values (larger is nearer the camera). The web paints the canvas
-- scene, then HTML overlays above it, then the character host (its NPC layer under the local visitor),
-- then the HUD. A sprite that should sit under the visitor has a z below PLAYER; only the HUD and a
-- modal (the guide talk card) may cover the visitor. Keep this table the one place the order is set.
local M = {}

-- Canvas effects the web draws over the scene but under every character: the hall's edge vignette and
-- the pond's step mark / ripple bobber (both HTML over the canvas on the web).
-- Fixed behind the hall Gift Shop counter (scenery z = 0.40).
M.COUNTER_KEEPER = 0.39
M.AMBIENCE = 0.52
-- The pond's ripple arcs are water scenery on the canvas, under the character host; keep them just under
-- the bobber so a visitor standing in the water is never hidden by their rings.
M.POND_RIPPLE = 0.51
-- A door's guide is an HTML button over the canvas, so below the character host (and below its NPC layer).
M.GUIDE = { shadow = 0.55, body = 0.56, badge = 0.57 }
-- Wandering residents/wanderers are in the character host's low npc-layer: above every HTML canvas
-- overlay, below the local visitor.
M.NPC = { shadow = 0.58, body = 0.60, badge = 0.66 }
-- The visitor, and the start of its painted rig's depth budget (Rig.depth orders add up to ~0.03).
M.PLAYER = 0.70
-- The one exception, owner's decision: a room with ground depth (the pond) sorts each NPC against the
-- visitor by distance. An NPC nearer the camera draws at these steps just over the visitor; a deeper one
-- stays at M.NPC under them. Every flat room keeps the visitor over every NPC.
M.NPC_FRONT = { shadow = M.PLAYER + 0.01, body = M.PLAYER + 0.02, badge = M.PLAYER + 0.03 }

return M

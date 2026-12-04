local L = require "lua.layers"

test("layers: canvas effects sit under a door's guide, NPCs, and the visitor", function()
  ok(L.AMBIENCE < L.GUIDE.shadow, "ambience under guide shadow")
  ok(L.GUIDE.shadow < L.GUIDE.body and L.GUIDE.body < L.GUIDE.badge, "guide shadow/body/badge")
  ok(L.GUIDE.badge < L.NPC.shadow, "guide under the npc layer")
  ok(L.NPC.shadow < L.NPC.body and L.NPC.body < L.NPC.badge, "npc shadow/body/badge")
  ok(L.NPC.badge < L.PLAYER, "npc badge under the visitor")
  -- Rig.depth(order) adds at most the headpiece's order (about 30 x 0.001) to the body's z.
  ok(L.PLAYER + 0.03 < L.AMBIENCE + 10, "the visitor's rig stays under a modal/HUD layer")
end)

test("layers: a personal room's shade, atmosphere and NPCs sit under the visitor", function()
  local Room = require "lua.room"
  ok(Room.SHADE.z < Room.GLOW_Z, "shade under the lamp halos")
  ok(Room.GLOW_Z < Room.MOTE_Z, "halos under the air motes")
  ok(Room.MOTE_Z < Room.NPC_LAYERS.shadow, "motes under the NPCs")
  ok(Room.NPC_LAYERS.shadow < Room.NPC_LAYERS.body, "npc shadow under its body")
  ok(Room.NPC_LAYERS.body < Room.NPC_LAYERS.badge, "npc body under its badge")
  ok(Room.NPC_LAYERS.badge < Room.SIGN_Z, "npc badge under the signs")
  ok(Room.SIGN_Z < Room.CHARACTER_Z, "signs under the visitor")
end)

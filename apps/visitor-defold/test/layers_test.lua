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

test("layers: only the pond's nearer NPCs draw over the visitor", function()
  ok(L.NPC.badge < L.PLAYER, "the normal NPC layer stays under the visitor")
  ok(L.PLAYER < L.NPC_FRONT.shadow and L.NPC_FRONT.shadow < L.NPC_FRONT.body and L.NPC_FRONT.body < L.NPC_FRONT.badge,
    "a nearer pond NPC's shadow/body/badge draw over the visitor in order")
  near(L.NPC_FRONT.body, L.PLAYER + 0.02, 1e-12)
end)

test("layers: the hall's sign labels and the pond's ripple rings stay under the visitor", function()
  local Signs = require "lua.signs"
  ok(Signs.LABEL_Z < L.PLAYER - 0.02, "the hall's sign labels are under the visitor and its floor shadow")
  ok(L.NPC.badge < Signs.LABEL_Z, "labels still sit over the NPC layer, as the web's overlay does")
  ok(L.POND_RIPPLE < L.AMBIENCE, "the pond's ripple rings stay under its bobber/step mark")
  ok(L.AMBIENCE < L.NPC.shadow, "and all pond canvas effects under the NPCs")
end)

test("layers: every flat room's visitor stands at Layers.PLAYER", function()
  local fixture = require "main.fixture"
  eq(fixture.bunny.z, L.PLAYER)
end)

test("layers: an atelier entrance's scenery stays under the visitor", function()
  local Atelier = require "lua.atelier"
  for _, it in ipairs(Atelier.entrance(3.6)) do
    if it.z then ok(it.z < L.PLAYER, ("%s z=%s under the visitor"):format(it.tap or it.name or "item", it.z)) end
  end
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
  ok(Room.CHARACTER_Z - 0.02 > Room.SIGN_Z, "the visitor's floor shadow clears the signs too")
end)

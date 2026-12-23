components {
  id: "room"
  component: "/main/room/room.script"
}
embedded_components {
  id: "things"
  type: "factory"
  data: "prototype: \"/main/room/thing.go\"\n"
  ""
}
embedded_components {
  id: "treats"
  type: "factory"
  data: "prototype: \"/main/advent/treat.go\"\n"
  ""
}
embedded_components {
  id: "glows"
  type: "factory"
  data: "prototype: \"/main/room/glow.go\"\n"
  ""
}
embedded_components {
  id: "clouds"
  type: "factory"
  data: "prototype: \"/main/room/cloud.go\"\n"
  ""
}
embedded_components {
  id: "bunny_rig"
  type: "collectionfactory"
  data: "prototype: \"/main/characters/bunny_rig.collection\"\n"
  "load_dynamically: true\n"
  ""
}
embedded_components {
  id: "cat_rig"
  type: "collectionfactory"
  data: "prototype: \"/main/characters/cat_rig.collection\"\n"
  "load_dynamically: true\n"
  ""
}
embedded_components {
  id: "otter_rig"
  type: "collectionfactory"
  data: "prototype: \"/main/characters/otter_rig.collection\"\n"
  "load_dynamically: true\n"
  ""
}
embedded_components {
  id: "bruce_rig"
  type: "collectionfactory"
  data: "prototype: \"/main/characters/bruce_rig.collection\"\n"
  "load_dynamically: true\n"
  ""
}
embedded_components {
  id: "cheese_rig"
  type: "collectionfactory"
  data: "prototype: \"/main/characters/cheese_rig.collection\"\n"
  "load_dynamically: true\n"
  ""
}

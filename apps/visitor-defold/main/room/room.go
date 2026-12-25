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
  id: "doll"
  type: "collectionfactory"
  data: "prototype: \"/main/characters/bunny_rig.collection\"\n"
  "load_dynamically: true\n"
  "dynamic_prototype: true\n"
  ""
}

components {
  id: "hall"
  component: "/main/hall.script"
}
embedded_components {
  id: "items"
  type: "factory"
  data: "prototype: \"/main/item.go\"\n"
  ""
}
embedded_components {
  id: "bunny_rig"
  type: "collectionfactory"
  data: "prototype: \"/main/characters/bunny_rig.collection\"\n"
  "load_dynamically: true\n"
  ""
}

components {
  id: "hall"
  component: "/main/hall.script"
}
embedded_components {
  id: "treats"
  type: "factory"
  data: "prototype: \"/main/advent/treat.go\"\n"
  ""
}
embedded_components {
  id: "items"
  type: "factory"
  data: "prototype: \"/main/item.go\"\n"
  ""
}
embedded_components {
  id: "garland"
  type: "factory"
  data: "prototype: \"/main/hall/garland.go\"\n"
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

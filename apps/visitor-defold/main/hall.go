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

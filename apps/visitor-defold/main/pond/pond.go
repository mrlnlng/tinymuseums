components {
  id: "pond"
  component: "/main/pond/pond.script"
}
embedded_components {
  id: "treats"
  type: "factory"
  data: "prototype: \"/main/advent/treat.go\"\n"
  ""
}
embedded_components {
  id: "ambient"
  type: "factory"
  data: "prototype: \"/main/pond/ambient.go\"\n"
  ""
}
embedded_components {
  id: "ambient_add"
  type: "factory"
  data: "prototype: \"/main/pond/ambient_add.go\"\n"
  ""
}
embedded_components {
  id: "ambient_water"
  type: "factory"
  data: "prototype: \"/main/pond/ambient_water.go\"\n"
  ""
}
embedded_components {
  id: "props"
  type: "factory"
  data: "prototype: \"/main/pond/prop.go\"\n"
  ""
}
embedded_components {
  id: "fish"
  type: "factory"
  data: "prototype: \"/main/pond/fish.go\"\n"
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

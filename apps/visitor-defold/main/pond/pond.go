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
  id: "doll"
  type: "collectionfactory"
  data: "prototype: \"/main/characters/bunny_rig.collection\"\n"
  "load_dynamically: true\n"
  "dynamic_prototype: true\n"
  ""
}

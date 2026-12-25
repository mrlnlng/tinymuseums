components {
  id: "atelier"
  component: "/main/atelier/atelier.script"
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
  data: "prototype: \"/main/atelier/item.go\"\n"
  ""
}
embedded_components {
  id: "tags"
  type: "factory"
  data: "prototype: \"/main/atelier/tag.go\"\n"
  ""
}
embedded_components {
  id: "tag_texts"
  type: "factory"
  data: "prototype: \"/main/atelier/tag_text.go\"\n"
  ""
}
embedded_components {
  id: "glows"
  type: "factory"
  data: "prototype: \"/main/atelier/glow.go\"\n"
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

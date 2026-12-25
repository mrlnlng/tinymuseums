components {
  id: "presence"
  component: "/main/presence/presence.script"
}
components {
  id: "interface"
  component: "/main/presence/presence.gui"
}
embedded_components {
  id: "doll"
  type: "collectionfactory"
  data: "prototype: \"/main/characters/bunny_rig.collection\"\n"
  "load_dynamically: true\n"
  "dynamic_prototype: true\n"
  ""
}

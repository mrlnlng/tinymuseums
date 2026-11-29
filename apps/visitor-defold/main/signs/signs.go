components {
  id: "signs"
  component: "/main/signs/signs.script"
}
embedded_components {
  id: "plaques"
  type: "factory"
  data: "prototype: \"/main/signs/plaque.go\"\n"
  ""
}
embedded_components {
  id: "labels"
  type: "factory"
  data: "prototype: \"/main/signs/label.go\"\n"
  ""
}
embedded_components {
  id: "plain_labels"
  type: "factory"
  data: "prototype: \"/main/signs/label-plain.go\"\n"
  ""
}
embedded_components {
  id: "marks"
  type: "factory"
  data: "prototype: \"/main/signs/mark.go\"\n"
  ""
}
embedded_components {
  id: "post"
  type: "sprite"
  data: "default_animation: \"post\"\n"
  "material: \"/builtins/materials/sprite.material\"\n"
  "size {\n"
  "  x: 1.2\n"
  "  y: 1.17\n"
  "}\n"
  "size_mode: SIZE_MODE_MANUAL\n"
  "textures {\n"
  "  sampler: \"texture_sampler\"\n"
  "  texture: \"/main/signs/signs.atlas\"\n"
  "}\n"
  ""
  position {
    x: 6.1
    y: 0.319
    z: 0.5
  }
}

components {
  id: "hall_placards"
  component: "/main/hall_placards.script"
}
embedded_components {
  id: "text"
  type: "factory"
  data: "prototype: \"/main/placard_text.go\"\n"
  ""
}
embedded_components {
  id: "line"
  type: "factory"
  data: "prototype: \"/main/placard_line.go\"\n"
  ""
}
embedded_components {
  id: "wrap"
  type: "factory"
  data: "prototype: \"/main/placard_wrap.go\"\n"
  ""
}

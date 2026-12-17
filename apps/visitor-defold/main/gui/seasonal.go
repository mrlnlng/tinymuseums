components {
  id: "seasonal"
  component: "/main/gui/seasonal.gui"
}
components {
  id: "world"
  component: "/main/gui/seasonal_world.script"
}
embedded_components {
  id: "items"
  type: "factory"
  data: "prototype: \"/main/gui/seasonal_item.go\"\n"
  ""
}

components {
  id: "rooms"
  component: "/main/rooms.script"
}
embedded_components {
  id: "hall"
  type: "collectionproxy"
  data: "collection: \"/main/hall.collection\"\n"
  ""
}

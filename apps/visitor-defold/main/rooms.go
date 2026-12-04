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
embedded_components {
  id: "atelier"
  type: "collectionproxy"
  data: "collection: \"/main/atelier/atelier.collection\"\n"
  ""
}
embedded_components {
  id: "personal"
  type: "collectionproxy"
  data: "collection: \"/main/room/room.collection\"\n"
  ""
}
embedded_components {
  id: "pond"
  type: "collectionproxy"
  data: "collection: \"/main/pond/pond.collection\"\n"
  ""
}
embedded_components {
  id: "studio"
  type: "collectionproxy"
  data: "collection: \"/main/studio/studio.collection\"\n"
  ""
}
embedded_components {
  id: "landing"
  type: "collectionproxy"
  data: "collection: \"/main/landing/landing.collection\"\n"
  ""
}

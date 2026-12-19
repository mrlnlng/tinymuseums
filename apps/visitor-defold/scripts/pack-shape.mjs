// The web build's pack shape (Line A), shared by the generated web input and the pack splitter.
//
// One base build excludes every optional room once, then Bob publishes a single live-update zip. The
// split assigns each deferred resource to a pack by walking game.graph.json from the excluded collection
// that first needs it. Three packs keep the cheap first slice cheap and share nothing:
//   pond    - the Moonlit Pond alone (the hall's first door, and by far the largest room)
//   atelier - the Costume Atelier alone (its closet art is about 6 MB: a visitor entering it does not
//             also wait for the member room's 15 MB)
//   rooms   - a member's room and the owner's Studio
// A resource reachable from more than one pack root, or reachable from a pack root and a base
// collection, is a build error: shared resources must be kept in the base by a logic collection instead
// of being duplicated into two zips or creating an inter-pack dependency.
export const PACKS = {
  pond: {
    pack: 'pond',
    collection: '/main/pond/pond.collection',
    logic: '/main/pond/pond_logic.collection',
    proxy: 'pond_logic',
  },
  atelier: {
    pack: 'atelier',
    collection: '/main/atelier/atelier.collection',
    logic: '/main/atelier/atelier_logic.collection',
    proxy: 'atelier_logic',
  },
  personal: {
    pack: 'rooms',
    collection: '/main/room/room.collection',
    logic: '/main/room/room_logic.collection',
    proxy: 'room_logic',
  },
  studio: {
    pack: 'rooms',
    collection: '/main/studio/studio.collection',
    logic: '/main/studio/studio_logic.collection',
    proxy: 'studio_logic',
  },
}

// The pack a room's proxy asks for. Keep in step with lua/pack.lua M.PACKED.
export const PACK_FOR_ROOM = {
  pond: 'pond',
  atelier: 'atelier',
  personal: 'rooms',
  studio: 'rooms',
}

// Room order for the idle prefetch: the pond is the hall's first door and the largest pack.
export const PACK_ORDER = ['pond', 'atelier', 'rooms']

// The compiled collection node that starts each pack's deferred subgraph.
export const PACK_ROOTS = {
  pond: ['/main/pond/pond.collectionc'],
  atelier: ['/main/atelier/atelier.collectionc'],
  rooms: ['/main/room/room.collectionc', '/main/studio/studio.collectionc'],
}

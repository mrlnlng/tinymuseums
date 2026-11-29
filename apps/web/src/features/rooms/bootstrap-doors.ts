import { DOOR_HEIGHT, doorWidth, type DoorRoom, type MuseumDoor } from '@tiny/core/rooms'

/** One room's published doors as GET /api/bootstrap gives them to the Defold player, sizes in world units. */
export function bootstrapDoors(doors: readonly MuseumDoor[], room: DoorRoom) {
  return doors
    .filter((door) => door.room === room)
    .map((door) => ({
      id: door.id,
      to: door.to,
      x: door.x,
      style: door.style,
      scale: door.scale,
      under: door.under,
      width: doorWidth(door),
      height: DOOR_HEIGHT * door.scale,
    }))
}

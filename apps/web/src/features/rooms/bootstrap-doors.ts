import { DOOR_HEIGHT, doorWidth, type DoorRoom, type MuseumDoor } from '@tiny/core/rooms'

/**
 * One room's published doors as GET /api/bootstrap gives them to the Defold player, sizes in world units.
 * Each door also carries its sign (label, empty for a door with none) and, when it has one, its guide:
 * the player used to download the whole /museum page only to read these two fields.
 */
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
      label: door.label ?? '',
      ...(door.anchorId ? { anchorId: door.anchorId } : {}),
      ...(door.guide ? { guide: door.guide } : {}),
    }))
}

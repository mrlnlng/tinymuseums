import { DEFAULT_DOORS, type DoorRoom, type MuseumDoor } from '@tiny/core/rooms'

// The doors the owner published from the studio. The museum layout sets them once per page load,
// before any room is built; until then (and in tests) they are the doors as the museum was built.

let current: readonly MuseumDoor[] = DEFAULT_DOORS

export function setMuseumDoors(doors: readonly MuseumDoor[]): void {
  current = doors
}

export function museumDoors(): readonly MuseumDoor[] {
  return current
}

export function doorsOf(room: DoorRoom): MuseumDoor[] {
  return current.filter((door) => door.room === room).sort((a, b) => a.x - b.x)
}

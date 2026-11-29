import { publishedDoors } from '@tiny/core'
import { DOOR_HEIGHT, doorWidth } from '@tiny/core/rooms'

/**
 * What the Defold player needs that the web player gets from its pages (plan 4.1), versioned so fields
 * are only ever added. v1: the hall's published doors, with their width and height in world units.
 * Public: the museum pages show the same doors to every visitor.
 */
export async function GET() {
  const doors = (await publishedDoors())
    .filter((door) => door.room === 'hall')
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
  return Response.json({ v: 1, doors }, { headers: { 'cache-control': 'public, max-age=60, stale-while-revalidate=300' } })
}

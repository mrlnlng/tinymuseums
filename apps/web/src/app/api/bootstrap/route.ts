import { publishedDoors, roomPageView, spotPaintings, type SpotPainting } from '@tiny/core'
import { DOOR_HEIGHT, doorWidth } from '@tiny/core/rooms'
import { currentMember, setMemberCookie } from '@/shared/lib/member-session'
import { json } from '@/shared/lib/member-route'
import { currentArtist, isHallOwner } from '@/shared/lib/session'

/**
 * What the Defold player needs that the web player gets from its pages (plan 4.1), versioned so fields
 * are only ever added. v1: the hall's published doors, with their width and height in world units;
 * `?atelier=1` adds the atelier's painted spots, `?room=<slug>` the room page's view of that room.
 * Public unless a room is asked for, since a room's answer depends on who is asking.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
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
  const body: Record<string, unknown> = { v: 1, doors }

  if (params.get('atelier') === '1') {
    // As on the atelier page: an unreachable database leaves the frames on their placeholders.
    let spots: Record<string, SpotPainting> = {}
    try {
      spots = await spotPaintings('atelier')
    } catch (error) {
      console.error('bootstrap atelier spots', error)
    }
    body.atelier = { spots }
  }

  const slug = params.get('room')
  if (slug === null) {
    return Response.json(body, { headers: { 'cache-control': 'public, max-age=60, stale-while-revalidate=300' } })
  }

  const session = await currentMember()
  if (session?.renewed) await setMemberCookie(session.token, session.expiresAt)
  const artist = await currentArtist()
  const view = await roomPageView(slug, {
    memberId: session?.member.id ?? null,
    isOwnerArtist: artist ? isHallOwner(artist) : false,
  })
  if (!view || !view.canView) return json({ error: 'not_found' }, 404)
  body.room = {
    slug: view.slug,
    theme: view.theme,
    placements: view.published,
    ownerName: view.ownerName,
    open: view.open,
    canEdit: view.canEdit,
    width: view.width,
  }
  return json(body)
}

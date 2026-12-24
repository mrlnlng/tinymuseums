import { getPaintState, getRoom, homeSlugOf, isArtRef, listPaintings } from '@tiny/core'
import { json } from '@/shared/lib/member-route'
import { readPaintMember } from './http'

const PIGMENTS_VERSION = 1

export async function GET() {
  const guard = await readPaintMember()
  if (!guard.ok) return guard.response
  const { memberId } = guard
  const [inventory, paintings, roomSlug] = await Promise.all([
    getPaintState(memberId), listPaintings(memberId), homeSlugOf(memberId),
  ])
  const room = roomSlug ? await getRoom(roomSlug) : null
  const hung = new Set(room?.draft.flatMap((placement) =>
    placement.kind === 'painting' && isArtRef(placement.ref) ? [placement.ref.slice(4)] : [],
  ))
  return json({
    ...inventory,
    active: paintings.active,
    portfolio: paintings.portfolio.filter((painting) => !hung.has(painting.id)),
    hung: paintings.portfolio.filter((painting) => hung.has(painting.id)),
    // For a game tab opened before My Studio, which only starts a painting on a free easel.
    slots: { total: paintings.active.length + 1, used: paintings.active.length },
    pigmentsVersion: PIGMENTS_VERSION,
  })
}

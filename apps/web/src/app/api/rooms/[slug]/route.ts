import { canEdit, canView, getRoom, roomPageView, withoutFreeMesses } from '@tiny/core'
import { currentMember, setMemberCookie } from '@/shared/lib/member-session'
import { json } from '@/shared/lib/member-route'
import { passRoom } from '@/shared/lib/visit-pass'
import { currentArtist, isHallOwner } from '@/shared/lib/session'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params
  const session = await currentMember()
  if (session?.renewed) await setMemberCookie(session.token, session.expiresAt)
  const artist = await currentArtist()

  const actor = {
    memberId: session?.member.id ?? null,
    isOwnerArtist: artist ? isHallOwner(artist) : false,
    passRoom: await passRoom(new URL(request.url).searchParams.get('pass')),
  }
  const room = await getRoom(slug)
  if (!room || !canView(room, actor)) {
    return json({ error: 'not_found' }, 404)
  }

  const edit = canEdit(room, actor)
  const page = edit ? null : await roomPageView(slug, actor)
  if (!edit && !page?.canView) return json({ error: 'not_found' }, 404)
  const owner = room.kind === 'personal' && room.ownerMemberId === actor.memberId
  return json({
    slug: room.slug,
    theme: room.theme,
    kind: room.kind,
    // Dust and cobwebs are drawn from the broom's own derived spots, not saved among the placements.
    published: page?.published ?? withoutFreeMesses(room.published),
    canEdit: edit,
    ...(edit ? { draft: withoutFreeMesses(room.draft), draftVersion: room.draftVersion } : {}),
    open: room.visibility === 'open',
    ...(owner ? { owner: true } : {}),
  })
}

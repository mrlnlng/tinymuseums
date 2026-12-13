import { artworkImageKey, getStorage } from '@tiny/core'
import { json } from '@/shared/lib/member-route'
import { currentMember, setMemberCookie } from '@/shared/lib/member-session'

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const member = await currentMember()
  if (member?.renewed) await setMemberCookie(member.token, member.expiresAt)
  const thumb = new URL(request.url).searchParams.has('thumb')
  const key = await artworkImageKey(id, member?.member.id ?? null, thumb)
  if (!key) return json({ error: 'not_found' }, 404)
  const image = await getStorage().get(key)
  return new Response(new Uint8Array(image), { headers: { 'content-type': 'image/png', 'cache-control': 'private, no-store' } })
}

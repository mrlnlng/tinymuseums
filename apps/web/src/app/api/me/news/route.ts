import { setNews } from '@tiny/core'
import { json, memberMutation, readMemberBody } from '@/shared/lib/member-route'

const MAX_BODY_BYTES = 1024

export async function PUT(request: Request) {
  const guard = await memberMutation(request)
  if (!guard.ok) return guard.response

  const body = await readMemberBody(request, MAX_BODY_BYTES)
  if (!body.ok) return body.response

  const input = (body.body ?? {}) as { on?: unknown }
  if (typeof input.on !== 'boolean') return json({ error: 'invalid' }, 400)

  const result = await setNews(guard.member.id, input.on)
  if (result === 'unverified') return json({ error: 'unverified' }, 409)
  if (result === 'invalid') return json({ error: 'invalid' }, 400)
  return json({ news: input.on })
}

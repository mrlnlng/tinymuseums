import { hit, tradePondJunk } from '@tiny/core'
import { json, limited, memberMutation, readMemberBody } from '@/shared/lib/member-route'
import { MAX_POND_BODY_BYTES, junkIdOf } from '../body.ts'

const PER_MEMBER = { limit: 20, windowSeconds: 60 }

export async function POST(request: Request) {
  const guard = await memberMutation(request)
  if (!guard.ok) return guard.response

  const rate = await hit(`pond-trade:${guard.member.id}`, PER_MEMBER)
  if (!rate.allowed) return limited(rate)

  const body = await readMemberBody(request, MAX_POND_BODY_BYTES)
  if (!body.ok) return body.response

  const junk = junkIdOf(body.body)
  if (junk === null) return json({ error: 'unknown_junk' }, 400)

  const result = await tradePondJunk(guard.member.id, junk)
  if ('error' in result) {
    return json({ error: result.error }, result.error === 'no_junk' ? 409 : 400)
  }
  return json(result)
}

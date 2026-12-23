import { hit, odysseyRunOf, saveOdysseyRun } from '@tiny/core'
import { json, limited, memberMutation, readMemberBody } from '@/shared/lib/member-route'

const PER_MEMBER = { limit: 30, windowSeconds: 60 }
const MAX_BODY_BYTES = 256

export async function POST(request: Request) {
  const guard = await memberMutation(request)
  if (!guard.ok) return guard.response

  const rate = await hit(`odyssey-score:${guard.member.id}`, PER_MEMBER)
  if (!rate.allowed) return limited(rate)

  const body = await readMemberBody(request, MAX_BODY_BYTES)
  if (!body.ok) return body.response

  const run = odysseyRunOf(body.body)
  if (!run) return json({ error: 'invalid_score' }, 400)
  return json(await saveOdysseyRun(guard.member.id, run))
}

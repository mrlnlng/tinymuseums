import { resendVerification } from '@tiny/core'
import { empty, json, limited, memberMutation } from '@/shared/lib/member-route'

export async function POST(request: Request) {
  const guard = await memberMutation(request, false)
  if (!guard.ok) return guard.response

  const result = await resendVerification(guard.member.id)
  if (result.status === 'verified') return json({ error: 'verified' }, 409)
  if (result.status === 'limited') return limited(result)
  if (result.status === 'invalid') return json({ error: 'invalid' }, 400)

  return empty(204)
}

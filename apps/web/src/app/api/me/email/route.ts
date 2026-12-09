import { canonicalEmail, requestEmailChange } from '@tiny/core'
import { checkPasswordRateLimit, empty, json, memberMutation, readMemberBody } from '@/shared/lib/member-route'

const MAX_BODY_BYTES = 56 * 1024

export async function POST(request: Request) {
  const guard = await memberMutation(request)
  if (!guard.ok) return guard.response

  const passwordLimited = await checkPasswordRateLimit(guard.member.email)
  if (passwordLimited) return passwordLimited

  const body = await readMemberBody(request, MAX_BODY_BYTES)
  if (!body.ok) return body.response

  const input = (body.body ?? {}) as { email?: unknown; password?: unknown }
  const email = canonicalEmail(typeof input.email === 'string' ? input.email : '')
  const password = typeof input.password === 'string' ? input.password : ''

  const result = await requestEmailChange(guard.member.id, email, password)
  if (result === 'email_taken') return json({ error: 'email_taken' }, 409)
  if (result === 'limited') return json({ error: 'rate_limited' }, 429)
  if (result !== 'ok') return json({ error: result }, 400)

  return empty(202)
}

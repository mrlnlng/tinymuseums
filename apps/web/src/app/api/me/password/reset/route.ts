import { hitForVisitor, resetPassword } from '@tiny/core'
import { clientIp } from '@/shared/lib/client-ip'
import { setMemberCookie } from '@/shared/lib/member-session'
import { checkMutation, empty, json, limited, readMemberBody } from '@/shared/lib/member-route'

const MAX_BODY_BYTES = 56 * 1024
const PER_IP = { limit: 10, windowSeconds: 15 * 60 }

export async function POST(request: Request) {
  const denied = checkMutation(request, true)
  if (denied) return denied

  const perIp = await hitForVisitor('member-password-reset', clientIp(request.headers), PER_IP)
  if (!perIp.allowed) return limited(perIp)

  const body = await readMemberBody(request, MAX_BODY_BYTES)
  if (!body.ok) return body.response

  const input = (body.body ?? {}) as { token?: unknown; password?: unknown }
  const password = typeof input.password === 'string' ? input.password : ''

  const result = await resetPassword(input.token, password)
  if ('error' in result) return json({ error: result.error }, 400)

  await setMemberCookie(result.token, result.expiresAt)
  return empty(204)
}

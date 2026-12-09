import { hitForVisitor, verifyEmail } from '@tiny/core'
import { clientIp } from '@/shared/lib/client-ip'
import { checkMutation, empty, json, limited, readMemberBody } from '@/shared/lib/member-route'

const MAX_BODY_BYTES = 1024
const PER_IP = { limit: 30, windowSeconds: 15 * 60 }

export async function POST(request: Request) {
  const denied = checkMutation(request, true)
  if (denied) return denied

  const perIp = await hitForVisitor('member-verify', clientIp(request.headers), PER_IP)
  if (!perIp.allowed) return limited(perIp)

  const body = await readMemberBody(request, MAX_BODY_BYTES)
  if (!body.ok) return body.response

  const input = (body.body ?? {}) as { token?: unknown }
  const result = await verifyEmail(input.token)
  if (result !== 'ok') return json({ error: result }, 400)

  return empty(204)
}

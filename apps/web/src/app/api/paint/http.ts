import { hit, hitForVisitor } from '@tiny/core'
import { json, limited, memberMutation, readMemberBody } from '@/shared/lib/member-route'
import { clientIp } from '@/shared/lib/client-ip'
import { currentMember, setMemberCookie } from '@/shared/lib/member-session'

const MINUTE = 60
export const PAINT_RATES = {
  buy: { limit: 20, windowSeconds: MINUTE },
  'buy-basket': { limit: 20, windowSeconds: MINUTE },
  'starter-kit': { limit: 10, windowSeconds: MINUTE },
  create: { limit: 20, windowSeconds: MINUTE },
  mix: { limit: 60, windowSeconds: MINUTE },
  'scrape-pot': { limit: 30, windowSeconds: MINUTE },
  strokes: { limit: 30, windowSeconds: MINUTE },
  hang: { limit: 20, windowSeconds: MINUTE },
  sign: { limit: 10, windowSeconds: 24 * 60 * MINUTE },
  'scrape-canvas': { limit: 20, windowSeconds: MINUTE },
  import: { limit: 5, windowSeconds: 24 * 60 * MINUTE },
} as const

export async function readPaintMember() {
  const session = await currentMember()
  if (!session) return { ok: false as const, response: json({ error: 'unauthorized' }, 401) }
  if (session.renewed) await setMemberCookie(session.token, session.expiresAt)
  const rate = await hit(`paint:read:${session.member.id}`, { limit: 120, windowSeconds: MINUTE })
  if (!rate.allowed) return { ok: false as const, response: limited(rate) }
  return { ok: true as const, memberId: session.member.id }
}

export async function paintMutation(request: Request, operation: keyof typeof PAINT_RATES, maxBytes = 0) {
  const guard = await memberMutation(request, maxBytes > 0)
  if (!guard.ok) return guard
  const memberId = guard.member.id
  const rate = await hit(`paint:${operation}:${memberId}`, PAINT_RATES[operation])
  if (!rate.allowed) return { ok: false as const, response: limited(rate) }
  const ipRate = await hitForVisitor(`paint:${operation}`, clientIp(request.headers), PAINT_RATES[operation])
  if (!ipRate.allowed) return { ok: false as const, response: limited(ipRate) }
  if (maxBytes === 0) return { ok: true as const, memberId, body: {} }
  const result = await readMemberBody(request, maxBytes)
  if (!result.ok) return result
  const body = result.body
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false as const, response: json({ error: 'invalid' }, 400) }
  }
  return { ok: true as const, memberId, body: body as Record<string, unknown> }
}

export function paintError(result: { error: string }, conflicts: readonly string[] = []) {
  const status = result.error === 'not_found' ? 404
    : result.error === 'insufficient' ? 402
    : conflicts.includes(result.error) ? 409 : 400
  return json(result, status)
}

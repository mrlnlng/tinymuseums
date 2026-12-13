import {
  canonicalEmail,
  hit,
  hitForVisitor,
  isValidEmail,
  requestDeleteCode,
  requestEmailCode,
} from '@tiny/core'
import { clientIp } from '@/shared/lib/client-ip'
import {
  checkSignInMutation,
  codeLimited,
  emailRateKey,
  json,
  memberMutation,
  readMemberBody,
} from '@/shared/lib/member-route'

const MAX_BODY_BYTES = 1024
const PER_IP = { limit: 20, windowSeconds: 15 * 60 }
const PER_EMAIL = { limit: 5, windowSeconds: 15 * 60 }
const RESEND = { limit: 1, windowSeconds: 30 }
const RESEND_AFTER_SECONDS = 30

/**
 * POST /api/me/code. Sign-in and sign-up requests need no session and always answer the same way;
 * delete requests are mutations of the signed-in member and the route only uses their own address.
 */
export async function POST(request: Request) {
  const body = await readMemberBody(request, MAX_BODY_BYTES)
  if (!body.ok) return body.response

  const input = (body.body ?? {}) as {
    purpose?: unknown
    email?: unknown
    adult?: unknown
    news?: unknown
  }
  const purpose = input.purpose
  if (purpose !== 'sign_in' && purpose !== 'sign_up' && purpose !== 'delete') {
    return json({ error: 'invalid' }, 400)
  }

  if (purpose === 'delete') {
    const guard = await memberMutation(request)
    if (!guard.ok) return guard.response

    const limited = await limitCode(guard.member.email, request)
    if (limited) return limited

    await requestDeleteCode(guard.member.id)
    return json({ sent: true, resendAfterSeconds: RESEND_AFTER_SECONDS })
  }

  const denied = checkSignInMutation(request)
  if (denied) return denied

  const email = canonicalEmail(typeof input.email === 'string' ? input.email : '')
  if (!isValidEmail(email)) return json({ error: 'invalid' }, 400)
  if (purpose === 'sign_up' && input.adult !== true) return json({ error: 'age' }, 400)

  const limited = await limitCode(email, request)
  if (limited) return limited

  const result = await requestEmailCode(email, purpose, {
    adult: input.adult === true,
    news: input.news === true,
  })
  if (result === 'age') return json({ error: 'age' }, 400)
  if (typeof result === 'object') return codeLimited({ retryAfterSeconds: result.limited })
  return json({ sent: true, resendAfterSeconds: RESEND_AFTER_SECONDS })
}

async function limitCode(email: string, request: Request): Promise<Response | null> {
  const perIp = await hitForVisitor('member-code', clientIp(request.headers), PER_IP)
  if (!perIp.allowed) return codeLimited(perIp)

  const resend = await hit(`member-code:resend:${emailRateKey(email)}`, RESEND)
  if (!resend.allowed) return codeLimited(resend)

  const perEmail = await hit(`member-code:email:${emailRateKey(email)}`, PER_EMAIL)
  if (!perEmail.allowed) return codeLimited(perEmail)
  return null
}

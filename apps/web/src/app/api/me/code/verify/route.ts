import {
  canonicalEmail,
  grantWelcome,
  hitForVisitor,
  isValidEmail,
  memberJson,
  verifyEmailCode,
} from '@tiny/core'
import { clientIp } from '@/shared/lib/client-ip'
import { isNativeGuest } from '@/shared/lib/mutation-guard'
import { setMemberCookie } from '@/shared/lib/member-session'
import {
  checkSignInMutation,
  codeLimited,
  json,
  readMemberBody,
} from '@/shared/lib/member-route'

const MAX_BODY_BYTES = 1024
const PER_IP = { limit: 20, windowSeconds: 15 * 60 }

/** POST /api/me/code/verify: spend a sign-in or sign-up code, then sign the browser in. */
export async function POST(request: Request) {
  const denied = checkSignInMutation(request)
  if (denied) return denied

  const perIp = await hitForVisitor('member-code-verify', clientIp(request.headers), PER_IP)
  if (!perIp.allowed) return codeLimited(perIp)

  const body = await readMemberBody(request, MAX_BODY_BYTES)
  if (!body.ok) return body.response

  const native = isNativeGuest(request)
  const input = (body.body ?? {}) as { email?: unknown; code?: unknown }
  const email = canonicalEmail(typeof input.email === 'string' ? input.email : '')
  // A malformed address can have no outstanding code, so it takes the same answer as an expired one.
  if (!isValidEmail(email)) return json({ error: 'expired' }, 400)
  const code = typeof input.code === 'string' ? input.code : ''

  const result = await verifyEmailCode(email, code, native ? 'native' : 'web')
  if ('error' in result) return result.error === 'limited' ? codeLimited(result) : json(result, 400)

  if (result.created) {
    try {
      await grantWelcome(result.started.member.id)
    } catch {}
  }

  // The installed app keeps its own session: a bearer token in the body, no cookie.
  if (native) {
    return json(
      { ...memberJson(result.started.member), created: result.created, token: result.started.token, expiresAt: result.started.expiresAt },
      200,
      { 'cache-control': 'no-store' },
    )
  }
  await setMemberCookie(result.started.token, result.started.expiresAt)
  return json({ ...memberJson(result.started.member), created: result.created })
}

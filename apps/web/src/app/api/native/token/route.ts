import { exchangeNativeCode, hitForVisitor } from '@tiny/core'
import { clientIp } from '@/shared/lib/client-ip'
import { json, limited, readMemberBody } from '@/shared/lib/member-route'

const MAX_BODY_BYTES = 1024
const PER_IP = { limit: 20, windowSeconds: 15 * 60 }

/**
 * The installed app exchanges a one-use code and its PKCE verifier for a native session token (plan
 * 4.2). It sends no browser Origin; the code, bound to the verifier's challenge, is the proof. The app
 * then sends `Authorization: Bearer <token>` and `X-TM-Member: <member.id>`.
 */
export async function POST(request: Request) {
  const perIp = await hitForVisitor('native-token', clientIp(request.headers), PER_IP)
  if (!perIp.allowed) return limited(perIp)
  const body = await readMemberBody(request, MAX_BODY_BYTES)
  if (!body.ok) return body.response
  const { code, verifier } = (body.body ?? {}) as { code?: unknown; verifier?: unknown }
  const started = typeof code === 'string' && typeof verifier === 'string' ? await exchangeNativeCode(code, verifier) : null
  if (!started) return json({ error: 'invalid_code' }, 400)
  return json(
    { token: started.token, expiresAt: started.expiresAt, member: { id: started.member.id, email: started.member.email } },
    200,
    { 'cache-control': 'no-store' },
  )
}

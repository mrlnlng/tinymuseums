import { canonicalEmail, grantWelcome, hit, hitForVisitor, memberJson, signUp } from '@tiny/core'
import { clientIp } from '@/shared/lib/client-ip'
import { setMemberCookie } from '@/shared/lib/member-session'
import { checkMutation, json, limited, readMemberBody } from '@/shared/lib/member-route'

const MAX_BODY_BYTES = 56 * 1024
const PER_IP = { limit: 10, windowSeconds: 60 * 60 }
const GLOBAL = { limit: 300, windowSeconds: 60 * 60 }

export async function POST(request: Request) {
  const denied = checkMutation(request, true)
  if (denied) return denied

  const all = await hit('member-sign-up:all', GLOBAL)
  const perIp = await hitForVisitor('member-sign-up', clientIp(request.headers), PER_IP)
  if (!all.allowed) return limited(all)
  if (!perIp.allowed) return limited(perIp)

  const body = await readMemberBody(request, MAX_BODY_BYTES)
  if (!body.ok) return body.response

  const input = (body.body ?? {}) as { email?: unknown; password?: unknown; adult?: unknown; news?: unknown }
  const email = canonicalEmail(typeof input.email === 'string' ? input.email : '')
  const password = typeof input.password === 'string' ? input.password : ''

  const started = await signUp(email, password, {
    adult: input.adult === true,
    news: input.news === true,
  })
  if ('error' in started) return json({ error: started.error }, 400)

  try {
    await grantWelcome(started.member.id)
  } catch {}

  await setMemberCookie(started.token, started.expiresAt)
  return json(memberJson(started.member))
}

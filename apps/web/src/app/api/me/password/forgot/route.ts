import { canonicalEmail, hit, hitForVisitor, requestPasswordReset } from '@tiny/core'
import { clientIp } from '@/shared/lib/client-ip'
import { checkMutation, emailRateKey, empty, readMemberBody } from '@/shared/lib/member-route'

const MAX_BODY_BYTES = 1024
const PER_IP = { limit: 5, windowSeconds: 15 * 60 }
const PER_EMAIL = { limit: 3, windowSeconds: 60 * 60 }

// Always 202: whether an address has an account is not something this route reveals.
export async function POST(request: Request) {
  const denied = checkMutation(request, true)
  if (denied) return denied

  const body = await readMemberBody(request, MAX_BODY_BYTES)
  if (!body.ok) return empty(202)

  const input = (body.body ?? {}) as { email?: unknown }
  const email = canonicalEmail(typeof input.email === 'string' ? input.email : '')

  try {
    const perIp = await hitForVisitor('member-password-forgot', clientIp(request.headers), PER_IP)
    const perEmail = await hit(`member-password-forgot:email:${emailRateKey(email)}`, PER_EMAIL)
    if (perIp.allowed && perEmail.allowed) await requestPasswordReset(email)
  } catch {
    // The answer is the same whether the address exists or the mail queue is briefly unavailable.
  }

  return empty(202)
}

import { createNativeCode, hit } from '@tiny/core'
import { json, limited, memberMutation, readMemberBody } from '@/shared/lib/member-route'

const MAX_BODY_BYTES = 1024
const PER_MEMBER = { limit: 10, windowSeconds: 60 }

/**
 * A one-use code for the installed app (plan 4.2), minted for the member signed in on this browser and
 * bound to the app's PKCE challenge. Only a web session may mint one: an app cannot mint its own.
 */
export async function POST(request: Request) {
  const guard = await memberMutation(request)
  if (!guard.ok) return guard.response
  if (guard.native) return json({ error: 'forbidden' }, 403)
  const rate = await hit(`member-native-code:${guard.member.id}`, PER_MEMBER)
  if (!rate.allowed) return limited(rate)
  const body = await readMemberBody(request, MAX_BODY_BYTES)
  if (!body.ok) return body.response
  const challenge = (body.body as { challenge?: unknown } | null)?.challenge
  const minted = typeof challenge === 'string' ? await createNativeCode(guard.member.id, challenge) : null
  if (!minted) return json({ error: 'invalid' }, 400)
  return json({ code: minted.code, expiresAt: minted.expiresAt })
}

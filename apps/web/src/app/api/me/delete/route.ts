import { deleteMember, deleteMemberByCode } from '@tiny/core'
import { clearMemberCookie } from '@/shared/lib/member-session'
import { checkPasswordRateLimit, empty, json, memberMutation, readMemberBody } from '@/shared/lib/member-route'

const MAX_BODY_BYTES = 56 * 1024

/** A member with a password may still use it; a member made by email code uses a `delete` code. */
export async function POST(request: Request) {
  const guard = await memberMutation(request)
  if (!guard.ok) return guard.response

  const body = await readMemberBody(request, MAX_BODY_BYTES)
  if (!body.ok) return body.response

  const input = (body.body ?? {}) as { code?: unknown; password?: unknown }
  const code = typeof input.code === 'string' ? input.code.trim() : ''
  const password = typeof input.password === 'string' ? input.password : ''

  let deleted: boolean
  if (code !== '') {
    deleted = await deleteMemberByCode(guard.member.id, code)
  } else {
    const passwordLimited = await checkPasswordRateLimit(guard.member.email)
    if (passwordLimited) return passwordLimited
    deleted = await deleteMember(guard.member.id, password)
  }
  if (!deleted) return json({ error: 'bad_credentials' }, 400)

  await clearMemberCookie()
  return empty(204)
}

import { signOut } from '@tiny/core'
import { clearMemberCookie } from '@/shared/lib/member-session'
import { empty, memberMutation } from '@/shared/lib/member-route'
import { endStudioSession } from '@/shared/lib/session'

export async function POST(request: Request) {
  const guard = await memberMutation(request, false)
  if (!guard.ok) return guard.response

  await signOut(guard.token)
  await clearMemberCookie()
  // The Studio has its own sign-in; left on, the next account in this browser could arrange the hall.
  await endStudioSession()
  return empty(204)
}

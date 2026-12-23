import { getOdysseyBoard, hitForVisitor } from '@tiny/core'
import { clientIp } from '@/shared/lib/client-ip'
import { json, limited } from '@/shared/lib/member-route'
import { currentMember, setMemberCookie } from '@/shared/lib/member-session'

const PER_VISITOR = { limit: 120, windowSeconds: 60 }

export async function GET(request: Request) {
  const session = await currentMember()
  if (session?.renewed) await setMemberCookie(session.token, session.expiresAt)

  const rate = await hitForVisitor('odyssey-leaderboard', clientIp(request.headers), PER_VISITOR)
  if (!rate.allowed) return limited(rate)

  const cache = session ? 'private, no-store' : 'public, s-maxage=15, stale-while-revalidate=30'
  return json(await getOdysseyBoard(session?.member.id ?? null), 200, { 'cache-control': cache })
}

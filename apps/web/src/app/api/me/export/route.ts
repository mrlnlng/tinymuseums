import { exportMember, hit } from '@tiny/core'
import { json, limited, memberFromRequest } from '@/shared/lib/member-route'

const PER_MEMBER = { limit: 5, windowSeconds: 60 * 60 }

export async function GET(request: Request) {
  const guard = await memberFromRequest(request)
  if (!guard.ok) return guard.response

  const perMember = await hit(`member-export:${guard.member.id}`, PER_MEMBER)
  if (!perMember.allowed) return limited(perMember)

  const member = await exportMember(guard.member.id)
  return json(member, 200, { 'content-disposition': 'attachment; filename="tiny-museum-export.json"' })
}

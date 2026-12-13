import { hit, withdrawLot } from '@tiny/core'
import { json, limited, memberMutation } from '@/shared/lib/member-route'
import { isUuid } from '../../body.ts'

const PER_MEMBER = { limit: 30, windowSeconds: 60 }

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await memberMutation(request, false)
  if (!guard.ok) return guard.response

  const rate = await hit(`auction-withdraw:${guard.member.id}`, PER_MEMBER)
  if (!rate.allowed) return limited(rate)

  const { id } = await params
  if (!isUuid(id)) return json({ error: 'not_found' }, 404)
  const result = await withdrawLot(guard.member.id, id)
  if (!result.ok) return json({ error: result.reason }, result.reason === 'not_found' ? 404 : 409)
  return json({ ok: true })
}

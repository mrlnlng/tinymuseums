import { buyPaint } from '@tiny/core'
import { json } from '@/shared/lib/member-route'
import { paintError, paintMutation } from '../http'

export async function POST(request: Request) {
  const guard = await paintMutation(request, 'buy', 512)
  if (!guard.ok) return guard.response
  const { item, qty } = guard.body
  if (typeof item !== 'string' || typeof qty !== 'number') return json({ error: 'invalid' }, 400)
  const result = await buyPaint(guard.memberId, item, qty)
  return 'error' in result ? paintError(result) : json(result.state)
}

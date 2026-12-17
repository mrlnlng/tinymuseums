import { buyBasket } from '@tiny/core'
import { json } from '@/shared/lib/member-route'
import { paintError, paintMutation } from '../http'

export async function POST(request: Request) {
  const guard = await paintMutation(request, 'buy-basket', 4096)
  if (!guard.ok) return guard.response
  const result = await buyBasket(guard.memberId, guard.body.items)
  return 'error' in result ? paintError(result) : json({ ...result.state, balance: result.balance })
}

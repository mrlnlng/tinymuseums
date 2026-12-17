import { buyItems, hit } from '@tiny/core'
import { json, limited, memberMutation, readMemberBody } from '@/shared/lib/member-route'
import { MAX_WALLET_BODY_BYTES, itemIdOf } from '../body.ts'

const PER_MEMBER = { limit: 20, windowSeconds: 60 }

export async function POST(request: Request) {
  const guard = await memberMutation(request)
  if (!guard.ok) return guard.response

  const rate = await hit(`wallet-buy:${guard.member.id}`, PER_MEMBER)
  if (!rate.allowed) return limited(rate)

  const body = await readMemberBody(request, MAX_WALLET_BODY_BYTES)
  if (!body.ok) return body.response

  const input = body.body as { itemIds?: unknown; maxPrice?: unknown } | null
  const single = itemIdOf(input)
  const itemIds = input?.itemIds
  const maxPrice = input?.maxPrice
  const order = single !== null ? { ids: [single] }
    : Array.isArray(itemIds) && itemIds.every((id) => typeof id === 'string')
      && typeof maxPrice === 'number' && Number.isSafeInteger(maxPrice) && maxPrice >= 0
      ? { ids: itemIds, maxPrice } : null
  if (!order) return json({ error: 'unknown_item' }, 400)
  const result = await buyItems(guard.member.id, order.ids, order.maxPrice)
  if ('error' in result) {
    return json({ error: result.error }, result.error === 'insufficient' ? 402
      : result.error === 'price_changed' || result.error === 'already_owned' ? 409 : 400)
  }
  return json(result)
}

import { buyCopy, buyItems, hit, type BuyResult } from '@tiny/core'
import { json, limited, memberMutation, readMemberBody } from '@/shared/lib/member-route'
import { MAX_WALLET_BODY_BYTES, itemIdOf } from '../body.ts'

const PER_MEMBER = { limit: 40, windowSeconds: 60 }

export async function POST(request: Request) {
  const guard = await memberMutation(request)
  if (!guard.ok) return guard.response

  const rate = await hit(`wallet-buy:${guard.member.id}`, PER_MEMBER)
  if (!rate.allowed) return limited(rate)

  const body = await readMemberBody(request, MAX_WALLET_BODY_BYTES)
  if (!body.ok) return body.response

  const input = body.body as { itemIds?: unknown; maxPrice?: unknown; have?: unknown } | null
  const single = itemIdOf(input)
  // One more of a piece: `have` says how many the buyer already owns, so a repeated request is charged once.
  if (single !== null && Number.isSafeInteger(input?.have) && (input?.have as number) >= 0) {
    return answer(await buyCopy(guard.member.id, single, input?.have as number))
  }
  const itemIds = input?.itemIds
  const maxPrice = input?.maxPrice
  const order = single !== null ? { ids: [single] }
    : Array.isArray(itemIds) && itemIds.every((id) => typeof id === 'string')
      && typeof maxPrice === 'number' && Number.isSafeInteger(maxPrice) && maxPrice >= 0
      ? { ids: itemIds, maxPrice } : null
  if (!order) return json({ error: 'unknown_item' }, 400)
  return answer(await buyItems(guard.member.id, order.ids, order.maxPrice))
}

function answer(result: BuyResult) {
  if ('error' in result) {
    return json({ error: result.error }, result.error === 'insufficient' ? 402
      : result.error === 'price_changed' || result.error === 'already_owned' || result.error === 'too_many'
        || result.error === 'room_order' ? 409 : 400)
  }
  return json(result)
}

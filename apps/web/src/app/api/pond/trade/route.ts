import { hit, tradePondItem } from '@tiny/core'
import { json, limited, memberMutation, readMemberBody } from '@/shared/lib/member-route'
import { MAX_POND_BODY_BYTES, tradeOf } from '../body.ts'

const PER_MEMBER = { limit: 20, windowSeconds: 60 }

export async function POST(request: Request) {
  const guard = await memberMutation(request)
  if (!guard.ok) return guard.response

  const rate = await hit(`pond-trade:${guard.member.id}`, PER_MEMBER)
  if (!rate.allowed) return limited(rate)

  const body = await readMemberBody(request, MAX_POND_BODY_BYTES)
  if (!body.ok) return body.response

  const trade = tradeOf(body.body)
  if (!trade.ok) return json({ error: trade.error }, 400)

  const result = await tradePondItem(guard.member.id, trade.item, trade.count, undefined, trade.variant)
  if ('error' in result) {
    const error = trade.legacy
      ? result.error === 'no_item'
        ? 'no_junk'
        : result.error === 'unknown_item'
          ? 'unknown_junk'
          : result.error
      : result.error
    return json({ error }, error === 'no_junk' || result.error === 'no_item' ? 409 : 400)
  }
  return json(result)
}

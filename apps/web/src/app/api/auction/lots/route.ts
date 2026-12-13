import { auctionStateFor, createLot, hit } from '@tiny/core'
import { json, limited, memberMutation, readMemberBody } from '@/shared/lib/member-route'
import { MAX_AUCTION_BODY_BYTES, parseListLot } from '../body.ts'

// Spec 7: list 6 per 7 days. hit() buckets are purged after one day (purgeRateLimits), so one day is the longest
// window it can hold; the domain's own weekly cap (MAX_LOTS_PER_WEEK) still enforces the 7 days.
const PER_MEMBER = { limit: 6, windowSeconds: 24 * 60 * 60 }

export async function POST(request: Request) {
  const guard = await memberMutation(request)
  if (!guard.ok) return guard.response

  const rate = await hit(`auction-list:${guard.member.id}`, PER_MEMBER)
  if (!rate.allowed) return limited(rate)

  const body = await readMemberBody(request, MAX_AUCTION_BODY_BYTES)
  if (!body.ok) return body.response

  const parsed = parseListLot(body.body)
  if ('error' in parsed) return json({ error: 'invalid' }, 400)

  const result = await createLot(guard.member.id, parsed.paintingId, parsed.reserve)
  if (!result.ok) {
    const status = result.reason === 'bad_reserve' ? 400 : result.reason === 'not_found' ? 404 : 409
    return json({ error: result.reason }, status)
  }

  // The new lot is open, and open lots come first in the member's state, so it is always there.
  const { lots } = await auctionStateFor(guard.member.id)
  return json(lots.find((l) => l.id === result.lotId) ?? { id: result.lotId })
}

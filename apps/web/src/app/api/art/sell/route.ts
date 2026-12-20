import { hit, paintingsForSothebys, sellPaintingToSothebys, SOTHEBYS_SALE_PRICE } from '@tiny/core'
import { json, limited, memberFromRequest, memberMutation, readMemberBody } from '@/shared/lib/member-route'

const PER_MEMBER = { limit: 120, windowSeconds: 60 }

export async function GET(request: Request) {
  const guard = await memberFromRequest(request)
  if (!guard.ok) return guard.response
  const rate = await hit(`sothebys-list:${guard.member.id}`, PER_MEMBER)
  if (!rate.allowed) return limited(rate)
  return json({ price: SOTHEBYS_SALE_PRICE, paintings: await paintingsForSothebys(guard.member.id) })
}

export async function POST(request: Request) {
  const guard = await memberMutation(request)
  if (!guard.ok) return guard.response
  const rate = await hit(`sothebys-sell:${guard.member.id}`, PER_MEMBER)
  if (!rate.allowed) return limited(rate)
  const body = await readMemberBody(request, 256)
  if (!body.ok) return body.response
  const { paintingId, price } = (body.body ?? {}) as { paintingId?: unknown; price?: unknown }
  if (typeof paintingId !== 'string' || !Number.isSafeInteger(price)) return json({ error: 'invalid' }, 400)

  const result = await sellPaintingToSothebys(guard.member.id, paintingId, price)
  if ('error' in result) return json(result, result.error === 'not_found' ? 404 : 409)
  return json(result)
}

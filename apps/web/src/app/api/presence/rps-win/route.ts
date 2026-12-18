import { env, grantRpsWin, hit } from '@tiny/core'
import { verifyWin } from '@tiny/core/presence'
import { json, limited, memberMutation, readMemberBody } from '@/shared/lib/member-route'

const MAX_BODY_BYTES = 1024
const PER_MEMBER = { limit: 30, windowSeconds: 60 }

/**
 * A rock, paper, scissors win. The presence room decided the round and signed a receipt into the
 * winner's result (ticket.ts signWin); the winner's page hands it here. The wallet pays three stamps
 * once per round, for the first five wins of the member's day (`capped` after that: "Great game!").
 */
export async function POST(request: Request) {
  if (!env.presenceSecret) return json({ error: 'off' }, 404)
  const guard = await memberMutation(request)
  if (!guard.ok) return guard.response

  const rate = await hit(`rps-win:${guard.member.id}`, PER_MEMBER)
  if (!rate.allowed) return limited(rate)

  const body = await readMemberBody(request, MAX_BODY_BYTES)
  if (!body.ok) return body.response
  const { win, tzOffset } = (body.body ?? {}) as { win?: unknown; tzOffset?: unknown }
  const round = await verifyWin(win, env.presenceSecret)
  if (!round) return json({ error: 'invalid' }, 400)

  const result = await grantRpsWin(guard.member.id, round, new Date(), typeof tzOffset === 'number' ? tzOffset : 0)
  if ('error' in result) return json({ error: 'invalid' }, 400)
  return json(result)
}

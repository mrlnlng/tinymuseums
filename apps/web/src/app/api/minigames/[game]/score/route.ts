import { hit, isScoredGame, minigameRunOf, saveMinigameRun } from '@tiny/core'
import { json, limited, memberMutation, readMemberBody } from '@/shared/lib/member-route'

const PER_MEMBER = { limit: 30, windowSeconds: 60 }
const MAX_BODY_BYTES = 256

export async function POST(request: Request, { params }: { params: Promise<{ game: string }> }) {
  const { game } = await params
  if (!isScoredGame(game)) return json({ error: 'not_found' }, 404)
  const guard = await memberMutation(request)
  if (!guard.ok) return guard.response

  const rate = await hit(`minigame-score:${guard.member.id}`, PER_MEMBER)
  if (!rate.allowed) return limited(rate)

  const body = await readMemberBody(request, MAX_BODY_BYTES)
  if (!body.ok) return body.response

  const points = minigameRunOf(game, body.body)
  if (points === null) return json({ error: 'invalid_score' }, 400)
  return json(await saveMinigameRun(guard.member.id, game, points))
}

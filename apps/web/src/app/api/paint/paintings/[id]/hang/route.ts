import { placeSignedPainting } from '@tiny/core'
import { json } from '@/shared/lib/member-route'
import { paintError, paintMutation } from '../../../http'

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await paintMutation(request, 'hang', 512)
  if (!guard.ok) return guard.response
  const { x, y, takeDown } = guard.body
  if (takeDown !== true && (typeof x !== 'number' || typeof y !== 'number')) {
    return json({ error: 'bad_wall_spot' }, 400)
  }
  const wall = typeof x === 'number' && typeof y === 'number' && takeDown !== true ? { x, y } : null
  const { id } = await context.params
  const result = await placeSignedPainting(guard.memberId, id, wall)
  return result.error ? paintError({ error: result.error }, ['no_slot', 'portfolio_full', 'wall_busy', 'hidden']) : json(result)
}

import { signPainting } from '@tiny/core'
import { json } from '@/shared/lib/member-route'
import { paintError, paintMutation } from '../../../http'

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await paintMutation(request, 'sign', 1024)
  if (!guard.ok) return guard.response
  const { title, wall } = guard.body
  if (title !== undefined && typeof title !== 'string') return json({ error: 'bad_title' }, 400)
  let spot: { x: number; y: number } | undefined
  if (wall !== undefined) {
    if (wall === null || typeof wall !== 'object' || !('x' in wall) || !('y' in wall)
      || typeof wall.x !== 'number' || typeof wall.y !== 'number') return json({ error: 'bad_wall_spot' }, 400)
    spot = { x: wall.x, y: wall.y }
  }
  const { id } = await context.params
  const result = await signPainting(guard.memberId, id, title, spot)
  return 'error' in result ? paintError(result, ['not_active', 'choose_wall_spot', 'wall_busy', 'no_paint']) : json({ ok: true, status: 'appraising' })
}

import { createPainting } from '@tiny/core'
import { json } from '@/shared/lib/member-route'
import { paintError, paintMutation } from '../http'

export async function POST(request: Request) {
  const guard = await paintMutation(request, 'create', 512)
  if (!guard.ok) return guard.response
  const { canvasId } = guard.body
  if (typeof canvasId !== 'string') return json({ error: 'bad_canvas' }, 400)
  const result = await createPainting(guard.memberId, canvasId)
  return 'error' in result ? paintError(result, ['no_slot', 'no_canvas', 'portfolio_full']) : json(result, 201)
}

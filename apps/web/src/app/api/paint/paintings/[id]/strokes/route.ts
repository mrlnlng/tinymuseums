import { appendStrokes, MAX_BATCH_BYTES, undoStrokes } from '@tiny/core'
import { json } from '@/shared/lib/member-route'
import { paintError, paintMutation } from '../../../http'

const MAX_BODY_BYTES = Math.ceil(MAX_BATCH_BYTES / 3) * 4 + 512
const conflicts = ['not_active', 'seq_conflict', 'no_paint', 'below_undo_floor', 'too_many_strokes', 'too_large']

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await paintMutation(request, 'strokes', MAX_BODY_BYTES)
  if (!guard.ok) return guard.response
  const { id } = await context.params
  const { fromSeq, data, truncateTo } = guard.body
  if (truncateTo !== undefined) {
    if (data !== undefined || typeof truncateTo !== 'number') return json({ error: 'bad_truncate' }, 400)
    const result = await undoStrokes(guard.memberId, id, truncateTo)
    return 'error' in result ? paintError(result, conflicts) : json(result)
  }
  if (typeof fromSeq !== 'number' || typeof data !== 'string' || data.length === 0) {
    return json({ error: 'bad_strokes' }, 400)
  }
  const bytes = Buffer.from(data, 'base64')
  if (bytes.toString('base64') !== data) return json({ error: 'bad_strokes' }, 400)
  const result = await appendStrokes(guard.memberId, id, fromSeq, bytes)
  return 'error' in result ? paintError(result, conflicts) : json(result)
}

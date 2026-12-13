import { importPracticePainting, type PracticeBatch } from '@tiny/core'
import { json } from '@/shared/lib/member-route'
import { paintError, paintMutation } from '../http'

// { canvasId, batches: [{ data: base64, recipes: { "<well>": recipe } }] } from the guest's device.
export async function POST(request: Request) {
  const guard = await paintMutation(request, 'import', 512 * 1024)
  if (!guard.ok) return guard.response
  const { canvasId, batches } = guard.body
  if (typeof canvasId !== 'string' || !Array.isArray(batches)) return json({ error: 'invalid' }, 400)
  const decoded: PracticeBatch[] = []
  for (const b of batches) {
    const { data, recipes } = (b ?? {}) as { data?: unknown; recipes?: unknown }
    if (typeof data !== 'string' || recipes === null || typeof recipes !== 'object') return json({ error: 'bad_strokes' }, 400)
    const bytes = Buffer.from(data, 'base64')
    if (bytes.toString('base64') !== data) return json({ error: 'bad_strokes' }, 400)
    decoded.push({ data: new Uint8Array(bytes), recipes: recipes as PracticeBatch['recipes'] })
  }
  const result = await importPracticePainting(guard.memberId, canvasId, decoded)
  return 'error' in result ? paintError(result, ['already_imported']) : json(result, 201)
}

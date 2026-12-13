import { getPaintingStrokes } from '@tiny/core'
import { json } from '@/shared/lib/member-route'
import { paintError, readPaintMember } from '../../http'

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await readPaintMember()
  if (!guard.ok) return guard.response
  const { id } = await context.params
  const result = await getPaintingStrokes(guard.memberId, id)
  if ('error' in result) return paintError(result)
  return json({
    painting: result.painting,
    batches: result.batches.map((batch) => ({ ...batch, data: Buffer.from(batch.data).toString('base64') })),
  })
}

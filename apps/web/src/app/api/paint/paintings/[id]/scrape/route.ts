import { scrapePainting } from '@tiny/core'
import { json } from '@/shared/lib/member-route'
import { paintError, paintMutation } from '../../../http'

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await paintMutation(request, 'scrape-canvas')
  if (!guard.ok) return guard.response
  const { id } = await context.params
  const result = await scrapePainting(guard.memberId, id)
  return 'error' in result ? paintError(result, ['not_active']) : json(result)
}

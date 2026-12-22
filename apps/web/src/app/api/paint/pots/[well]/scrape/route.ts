import { scrapePot } from '@tiny/core'
import { json } from '@/shared/lib/member-route'
import { paintError, paintMutation } from '../../../http'

export async function POST(request: Request, context: { params: Promise<{ well: string }> }) {
  const guard = await paintMutation(request, 'scrape-pot', 512)
  if (!guard.ok) return guard.response
  const { well } = await context.params
  if (!/^\d{1,3}$/.test(well)) return json({ error: 'bad_well' }, 400)
  const result = await scrapePot(guard.memberId, Number(well))
  return 'error' in result ? paintError(result, ['empty']) : json({ pots: result.state.pots })
}

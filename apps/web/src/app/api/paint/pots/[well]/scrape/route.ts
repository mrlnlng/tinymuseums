import { scrapePot } from '@tiny/core'
import { json } from '@/shared/lib/member-route'
import { paintError, paintMutation } from '../../../http'

export async function POST(request: Request, context: { params: Promise<{ well: string }> }) {
  const guard = await paintMutation(request, 'scrape-pot', 512)
  if (!guard.ok) return guard.response
  const { well } = await context.params
  if (!/^(?:[0-9]|1[01])$/.test(well)) return json({ error: 'bad_well' }, 400)
  const { lostCu } = guard.body
  if (typeof lostCu !== 'number') return json({ error: 'invalid' }, 400)
  const result = await scrapePot(guard.memberId, Number(well), lostCu)
  return 'error' in result ? paintError(result, ['stale', 'empty']) : json({ pots: result.state.pots })
}

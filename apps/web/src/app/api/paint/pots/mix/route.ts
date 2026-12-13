import { mixPot } from '@tiny/core'
import { json } from '@/shared/lib/member-route'
import { paintError, paintMutation } from '../../http'

export async function POST(request: Request) {
  const guard = await paintMutation(request, 'mix', 1024)
  if (!guard.ok) return guard.response
  const { well, recipe, units } = guard.body
  if (typeof well !== 'number') return json({ error: 'bad_well' }, 400)
  if (typeof units !== 'number') return json({ error: 'bad_units' }, 400)
  if (!Array.isArray(recipe)) return json({ error: 'bad_recipe' }, 400)
  const result = await mixPot(guard.memberId, well, recipe, units)
  if ('error' in result) return paintError(result, ['no_paint', 'well_busy', 'pot_full'])
  const { tubes, pots } = result.state
  return json({ tubes, pots })
}

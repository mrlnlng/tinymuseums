import { signPainting } from '@tiny/core'
import { json } from '@/shared/lib/member-route'
import { paintError, paintMutation } from '../../../http'

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await paintMutation(request, 'sign', 1024)
  if (!guard.ok) return guard.response
  const { title } = guard.body
  if (title !== undefined && typeof title !== 'string') return json({ error: 'bad_title' }, 400)
  const { id } = await context.params
  const result = await signPainting(guard.memberId, id, title)
  return 'error' in result ? paintError(result, ['not_active']) : json({ ok: true, status: 'appraising' })
}

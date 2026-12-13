import { claimStarterKit } from '@tiny/core'
import { json } from '@/shared/lib/member-route'
import { paintError, paintMutation } from '../http'

export async function POST(request: Request) {
  const guard = await paintMutation(request, 'starter-kit')
  if (!guard.ok) return guard.response
  const result = await claimStarterKit(guard.memberId)
  return 'error' in result ? paintError(result, ['already_claimed']) : json(result.state)
}

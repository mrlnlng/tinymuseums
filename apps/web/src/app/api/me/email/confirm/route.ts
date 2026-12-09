import { confirmEmailChange } from '@tiny/core'
import { checkMutation, empty, json, readMemberBody } from '@/shared/lib/member-route'

const MAX_BODY_BYTES = 1024

export async function POST(request: Request) {
  const denied = checkMutation(request, true)
  if (denied) return denied

  const body = await readMemberBody(request, MAX_BODY_BYTES)
  if (!body.ok) return body.response

  const input = (body.body ?? {}) as { token?: unknown }
  const result = await confirmEmailChange(input.token)
  if (result !== 'ok') return json({ error: result }, 400)

  return empty(204)
}

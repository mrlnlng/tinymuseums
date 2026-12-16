import { chooseName, hit, memberName, memberNameSuggestions, rerollName } from '@tiny/core'
import { validSeed } from '@tiny/core/presence'
import { json, limited, memberMutation, readMemberBody } from '@/shared/lib/member-route'

const MAX_BODY_BYTES = 1024
const PER_MEMBER = { limit: 30, windowSeconds: 60 * 60 }

// { device } reads or assigns the public name. { suggest } previews three available names.
// { name } saves a choice. { seed } rerolls for older clients.
export async function PUT(request: Request) {
  const guard = await memberMutation(request)
  if (!guard.ok) return guard.response

  const body = await readMemberBody(request, MAX_BODY_BYTES)
  if (!body.ok) return body.response
  if (typeof body.body !== 'object' || body.body === null) return json({ error: 'invalid' }, 400)
  const input = body.body as { device?: unknown; name?: unknown; seed?: unknown; suggest?: unknown }

  if ('device' in input) {
    if (input.device !== null && !validSeed(input.device)) return json({ error: 'invalid' }, 400)
    const result = await memberName(guard.member.id)
    return result ? json(result) : json({ error: 'invalid' }, 400)
  }

  const perMember = await hit(`member-name:${guard.member.id}`, PER_MEMBER)
  if (!perMember.allowed) return limited(perMember)

  if (input.suggest === true) return json({ suggestions: await memberNameSuggestions() })
  if (typeof input.name === 'string') {
    const result = await chooseName(guard.member.id, input.name)
    if (!result) return json({ error: 'invalid' }, 400)
    return 'ok' in result ? json({ error: result.reason }, result.reason === 'taken' ? 409 : 400) : json(result)
  }
  if (validSeed(input.seed)) {
    const result = await rerollName(guard.member.id)
    return result ? json(result) : json({ error: 'invalid' }, 400)
  }
  return json({ error: 'invalid' }, 400)
}

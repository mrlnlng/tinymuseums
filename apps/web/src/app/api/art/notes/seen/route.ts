import { hit, markNotesSeen } from '@tiny/core'
import { json, limited, memberMutation, readMemberBody } from '@/shared/lib/member-route'
import { MAX_NOTES_BODY_BYTES, parseSeenIds } from '../body.ts'

const PER_MEMBER = { limit: 60, windowSeconds: 60 }

export async function POST(request: Request) {
  const guard = await memberMutation(request)
  if (!guard.ok) return guard.response

  const rate = await hit(`art-notes-seen:${guard.member.id}`, PER_MEMBER)
  if (!rate.allowed) return limited(rate)

  const body = await readMemberBody(request, MAX_NOTES_BODY_BYTES)
  if (!body.ok) return body.response

  const parsed = parseSeenIds(body.body)
  if ('error' in parsed) return json({ error: 'invalid' }, 400)

  return json({ marked: await markNotesSeen(guard.member.id, parsed.ids) })
}

import { grantSweep, hit, sweepRoom } from '@tiny/core'
import { json, limited } from '@/shared/lib/member-route'
import { readJsonBody } from '@/shared/lib/read-json-body'
import { roomEditor } from '../../editor'

const MAX_BODY_BYTES = 8 * 1024
const PER_EDITOR = { limit: 30, windowSeconds: 60 }

/**
 * The broom's finishing write. The client only sends this once the last spot is gone; the server
 * removes the free junk from the draft and the published room, records the sweep, and grants the
 * daily five-stamp reward through the economy's claim rules (so it is one reward per local day).
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params
  const guard = await roomEditor(request, slug, true)
  if (!guard.ok) return guard.response

  if (guard.editorId) {
    const rate = await hit(`rooms-sweep:${guard.editorId}`, PER_EDITOR)
    if (!rate.allowed) return limited(rate)
  }

  const parsed = await readJsonBody(request, MAX_BODY_BYTES)
  if (!parsed.ok) {
    return parsed.error === 'too_large'
      ? json({ error: 'too_large' }, 413)
      : json({ error: 'invalid' }, 400)
  }
  const body = (typeof parsed.body === 'object' && parsed.body !== null ? parsed.body : {}) as {
    ids?: unknown
    tzOffset?: unknown
  }
  const ids = Array.isArray(body.ids)
    ? body.ids.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 40).slice(0, 24)
    : []
  const tzOffset = typeof body.tzOffset === 'number' && Number.isFinite(body.tzOffset) ? body.tzOffset : 0

  const now = new Date()
  const result = await sweepRoom(slug, ids, guard.actor, now)
  if (!result.ok) {
    return json({ error: result.reason }, result.reason === 'not_found' ? 404 : 400)
  }

  // A shared room has no wallet; a personal room's owner is the editor.
  const reward = guard.actor.memberId
    ? await grantSweep(guard.actor.memberId, now, tzOffset)
    : null
  return json({ ok: true, swept: result.swept, version: result.version, reward })
}

import { hit, repairRoom } from '@tiny/core'
import { json, limited } from '@/shared/lib/member-route'
import { readJsonBody } from '@/shared/lib/read-json-body'
import { roomEditor } from '../../editor'

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const guard = await roomEditor(request, slug, true)
  if (!guard.ok) return guard.response
  if (guard.room.kind !== 'personal') return json({ error: 'not_found' }, 404)

  if (guard.editorId) {
    const rate = await hit(`rooms-repair:${guard.editorId}`, { limit: 30, windowSeconds: 60 })
    if (!rate.allowed) return limited(rate)
  }

  const parsed = await readJsonBody(request, 1024)
  if (!parsed.ok) {
    return parsed.error === 'too_large' ? json({ error: 'too_large' }, 413) : json({ error: 'invalid' }, 400)
  }
  const body = parsed.body as { id?: unknown } | null
  if (typeof body?.id !== 'string' || body.id.length === 0 || body.id.length > 80) {
    return json({ error: 'invalid' }, 400)
  }

  const result = await repairRoom(slug, body.id, guard.actor)
  return result.ok ? json({ ok: true, version: result.version }) : json({ error: 'not_found' }, 404)
}

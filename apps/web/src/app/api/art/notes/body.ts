import { isRecord } from '../../../../shared/lib/validate.ts'

export const MAX_NOTES_BODY_BYTES = 4 * 1024
/** Notes one `seen` call may mark. */
export const MAX_SEEN_IDS = 50

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** `POST /api/art/notes/seen`: `{ ids: uuid[] }`, at most MAX_SEEN_IDS, every entry a uuid. */
export function parseSeenIds(body: unknown): { ids: string[] } | { error: 'invalid' } {
  if (!isRecord(body)) return { error: 'invalid' }
  const { ids } = body
  if (!Array.isArray(ids) || ids.length > MAX_SEEN_IDS) return { error: 'invalid' }
  if (!ids.every((id) => typeof id === 'string' && UUID.test(id))) return { error: 'invalid' }
  return { ids: [...new Set(ids as string[])] }
}

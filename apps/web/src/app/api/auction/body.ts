export const MAX_AUCTION_BODY_BYTES = 1024

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** The reserve presets (spec 9.3); the domain turns one into the lot's reserve price. */
export type Reserve = 'none' | 'fair' | 'firm' | 'proud'
const RESERVES: readonly Reserve[] = ['none', 'fair', 'firm', 'proud']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value)
}

/** `POST /api/auction/lots`: `{ paintingId: uuid, reserve: 'none' | 'fair' | 'firm' | 'proud' }`. */
export function parseListLot(body: unknown): { paintingId: string; reserve: Reserve } | { error: 'invalid' } {
  if (!isRecord(body)) return { error: 'invalid' }
  const { paintingId, reserve } = body
  if (!isUuid(paintingId)) return { error: 'invalid' }
  if (typeof reserve !== 'string' || !(RESERVES as readonly string[]).includes(reserve)) return { error: 'invalid' }
  return { paintingId, reserve: reserve as Reserve }
}

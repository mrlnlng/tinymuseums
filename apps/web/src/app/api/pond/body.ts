import { isPondJunk, POND_TRADE_MAX, type PondJunkId } from '@tiny/core'

export const MAX_POND_BODY_BYTES = 8 * 1024

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function catchIdOf(body: unknown): string | null {
  if (!isRecord(body)) return null
  return typeof body.catchId === 'string' && body.catchId.length > 0 ? body.catchId : null
}

export function junkIdOf(body: unknown): PondJunkId | null {
  if (!isRecord(body) || typeof body.junk !== 'string') return null
  return isPondJunk(body.junk) ? body.junk : null
}

export type PondTradeRequest =
  | { ok: true; item: string; count: number; legacy: boolean; variant?: string }
  | { ok: false; error: 'invalid' | 'invalid_count' }

/** `{item, count?}` is the current trade body; `{junk}` is the one-junk body older clients send. */
export function tradeOf(body: unknown): PondTradeRequest {
  if (!isRecord(body)) return { ok: false, error: 'invalid' }
  const legacy = typeof body.junk === 'string'
  const item = legacy ? body.junk : body.item
  if (typeof item !== 'string') return { ok: false, error: 'invalid' }
  const count = body.count === undefined ? 1 : body.count
  if (!Number.isSafeInteger(count) || (count as number) < 1 || (count as number) > POND_TRADE_MAX) {
    return { ok: false, error: 'invalid_count' }
  }
  if (body.variant !== undefined && typeof body.variant !== 'string') return { ok: false, error: 'invalid' }
  return { ok: true, item, count: count as number, legacy, ...(body.variant !== undefined ? { variant: body.variant } : {}) }
}

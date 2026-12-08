import { isPondJunk, type PondJunkId } from '@tiny/core'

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

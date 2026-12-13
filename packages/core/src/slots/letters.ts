import { defineSlot } from './define.ts'

/**
 * Letters and story progress (apps/web/src/features/letters/progress.ts), synced for members so a member's
 * letters follow them from the browser to the installed apps (plan 4.4). Guests keep theirs on the device.
 * Progress only grows, so the merge is unions and maxima: a letter delivered, opened or completed on any
 * device stays so, counters keep the higher value, and repeating an upload changes nothing.
 */
export interface LetterSlot {
  delivered: number[]
  opened: number[]
  completed: number[]
  /** Events seen per quest kind. */
  counters: Record<string, number>
  /** Distinct details seen, for counted quests (artwork ids, seasonal item ids). */
  seen: Record<string, string[]>
}

const MAX_LETTERS = 64
const MAX_KINDS = 16
const MAX_SEEN_KINDS = 4
// The largest counted quest needs 3 distinct details; the cap keeps the slot small and never decides one.
export const SEEN_CAP = 16
const KIND = /^[a-z][a-z-]{0,31}$/

const isLetterId = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 255
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= 1_000_000
const isDetail = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 48
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const distinct = (a: unknown[]) => new Set(a).size === a.length

function idList(v: unknown): v is number[] {
  return Array.isArray(v) && v.length <= MAX_LETTERS && v.every(isLetterId) && distinct(v)
}

function parseLetters(raw: unknown): LetterSlot | null {
  if (!isRecord(raw) || Object.keys(raw).length !== 5) return null
  const { delivered, opened, completed, counters, seen } = raw
  if (!idList(delivered) || !idList(opened) || !idList(completed)) return null
  if (!isRecord(counters) || Object.keys(counters).length > MAX_KINDS) return null
  if (!Object.entries(counters).every(([k, n]) => KIND.test(k) && isCount(n))) return null
  if (!isRecord(seen) || Object.keys(seen).length > MAX_SEEN_KINDS) return null
  const seenOk = Object.entries(seen).every(
    ([k, list]) => KIND.test(k) && Array.isArray(list) && list.length <= SEEN_CAP && list.every(isDetail) && distinct(list),
  )
  return seenOk ? (raw as unknown as LetterSlot) : null
}

const ids = (a: number[], b: number[]) => [...new Set([...a, ...b])].sort((x, y) => x - y).slice(0, MAX_LETTERS)

// Keys come from parsed docs (KIND-checked), so building objects by assignment is safe here.
function maxima(a: Record<string, number>, b: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort().slice(0, MAX_KINDS)) {
    out[k] = Math.max(Object.hasOwn(a, k) ? a[k] : 0, Object.hasOwn(b, k) ? b[k] : 0)
  }
  return out
}

function unions(a: Record<string, string[]>, b: Record<string, string[]>): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort().slice(0, MAX_SEEN_KINDS)) {
    const both = [...(Object.hasOwn(a, k) ? a[k] : []), ...(Object.hasOwn(b, k) ? b[k] : [])]
    out[k] = [...new Set(both)].sort().slice(0, SEEN_CAP)
  }
  return out
}

export const letters = defineSlot<LetterSlot>({
  name: 'letters',
  version: 1,
  maxBytes: 8192,
  sync: true,
  empty: () => ({ delivered: [], opened: [], completed: [], counters: {}, seen: {} }),
  parse: parseLetters,
  migrations: {},
  merge: (a, b) => ({
    delivered: ids(a.delivered, b.delivered),
    opened: ids(a.opened, b.opened),
    completed: ids(a.completed, b.completed),
    counters: maxima(a.counters, b.counters),
    seen: unions(a.seen, b.seen),
  }),
  samples: [
    { delivered: [], opened: [], completed: [], counters: {}, seen: {} },
    { delivered: [0], opened: [], completed: [], counters: { 'room-clean': 1 }, seen: {} },
    { delivered: [0, 1], opened: [0], completed: [0], counters: { 'room-clean': 2, 'view-artwork': 2 }, seen: { 'view-artwork': ['a1', 'b2'] } },
    { delivered: [0, 1, 2], opened: [0, 1], completed: [0, 1], counters: { 'view-artwork': 3, 'change-outfit': 1 }, seen: { 'view-artwork': ['a1', 'c3', 'd4'] } },
    { delivered: [0, 1, 2, 3], opened: [0, 1, 2, 3], completed: [0, 1, 2], counters: { 'seasonal-items': 1 }, seen: { 'seasonal-items': ['tree'] } },
    { delivered: [0, 1, 2, 3, 4, 5, 9], opened: [0, 1, 2, 3, 4, 9], completed: [0, 1, 2, 3, 4, 9], counters: { 'paint-signed': 1 }, seen: {} },
  ],
})

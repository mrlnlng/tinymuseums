import { defineSlot } from './define.ts'
import { latest, mapOf, type Latest } from './merge.ts'

/**
 * The Advent Hunt (apps/visitor-defold/lua/advent.lua): when the member started it, which treats they have
 * found, and where each hangs on their tree. Members only. Finding only grows; a treat's place is the
 * latest choice, and a treat taken back down keeps a null place so an older device cannot hang it again.
 */
export interface AdventSlot {
  /** When the member pressed START (ms), 0 before that. */
  started: number
  /** Treat numbers, 1..ADVENT_COUNT. */
  found: number[]
  /** Treat number -> its centre in thousandths of the box around the tree and carpet, or null when taken down. */
  hung: Record<string, Latest<{ x: number; y: number } | null>>
}

export const ADVENT_COUNT = 22

const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
const isTreat = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= ADVENT_COUNT
const isPlace = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 1000
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const hasOnly = (v: Record<string, unknown>, keys: string[]) =>
  Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k))

function isHung(key: string, v: unknown): boolean {
  if (!/^[1-9]\d?$/.test(key) || !isTreat(Number(key))) return false
  if (!isRecord(v) || !hasOnly(v, ['v', 'at']) || !isTime(v.at)) return false
  return v.v === null || (isRecord(v.v) && hasOnly(v.v, ['x', 'y']) && isPlace(v.v.x) && isPlace(v.v.y))
}

// Rebuilt with its keys in one order, so the tie-break in `latest` compares like with like on every device.
function parseAdvent(raw: unknown): AdventSlot | null {
  if (!isRecord(raw) || !hasOnly(raw, ['started', 'found', 'hung'])) return null
  const { started, found, hung } = raw
  if (!isTime(started)) return null
  if (!Array.isArray(found) || !found.every(isTreat) || new Set(found).size !== found.length) return null
  if (!isRecord(hung) || !Object.entries(hung).every(([k, v]) => isHung(k, v))) return null
  const places: AdventSlot['hung'] = {}
  for (const [k, e] of Object.entries(hung as AdventSlot['hung'])) {
    places[k] = { v: e.v && { x: e.v.x, y: e.v.y }, at: e.at }
  }
  return { started, found: [...found].sort((a, b) => a - b), hung: places }
}

/** Where a member's treats hang, oldest first, so a later one draws over an earlier one. */
export function hungTreats(doc: AdventSlot): { day: number; x: number; y: number }[] {
  return Object.entries(doc.hung)
    .flatMap(([day, e]) => (e.v ? [{ day: Number(day), x: e.v.x, y: e.v.y, at: e.at }] : []))
    .sort((a, b) => a.at - b.at || a.day - b.day)
    .map(({ day, x, y }) => ({ day, x, y }))
}

const earliest = (a: number, b: number) => (a && b ? Math.min(a, b) : a || b)

export const advent = defineSlot<AdventSlot>({
  name: 'advent',
  version: 1,
  maxBytes: 4096,
  sync: true,
  empty: () => ({ started: 0, found: [], hung: {} }),
  parse: parseAdvent,
  migrations: {},
  merge: (a, b) => ({
    started: earliest(a.started, b.started),
    found: [...new Set([...a.found, ...b.found])].sort((x, y) => x - y),
    hung: mapOf(latest<{ x: number; y: number } | null>)(a.hung, b.hung),
  }),
  samples: [
    { started: 0, found: [], hung: {} },
    { started: 200, found: [], hung: {} },
    { started: 100, found: [1, 5], hung: { '1': { v: { x: 400, y: 300 }, at: 110 } } },
    { started: 200, found: [1, 22], hung: { '1': { v: { x: 600, y: 500 }, at: 210 }, '22': { v: { x: 0, y: 1000 }, at: 5 } } },
    { started: 200, found: [1, 5], hung: { '1': { v: null, at: 300 }, '5': { v: { x: 90, y: 7 }, at: 8 } } },
    { started: 200, found: [1], hung: { '1': { v: { x: 90, y: 500 }, at: 210 } } },
  ],
})

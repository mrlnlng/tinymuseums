import { mulberry32 } from '../infra/random.ts'
import type { Placement } from './placements.ts'
import { THEMES } from './themes.ts'

/**
 * The original closet’s damage and junk, still present in older rooms. Big damage keeps its catalog item
 * (`clean:<placement id>`); everyday junk is swept up free with the broom (see `isFreeMess`).
 */
export const CLOSET_MESSES: readonly Placement[] = [
  { id: 'mess-peeling', kind: 'mess', ref: 'peeling-paper', zone: 'wall', x: 6.6, y: 1.3 },
  { id: 'mess-stain', kind: 'mess', ref: 'stain', zone: 'wall', x: 4.4, y: 2.25 },
  { id: 'mess-canvases', kind: 'mess', ref: 'old-canvases', zone: 'floor', x: 9.6 },
  { id: 'mess-paint', kind: 'mess', ref: 'old-paint', zone: 'floor', x: 7.8 },
  { id: 'mess-wall-wear', kind: 'mess', ref: 'wall-wear', zone: 'wall', x: 6, y: 1 },
  { id: 'mess-floor-wear', kind: 'mess', ref: 'floor-wear', zone: 'floor', x: 6 },
]

/** The new room's free-to-sweep spots, arranged around the cupboard and window. */
export const STARTER_DUST: readonly Placement[] = [
  { id: 'starter-dust-left-web', kind: 'mess', ref: 'cobweb', zone: 'wall', x: 2.94, y: 1.87 },
  { id: 'starter-dust-shelf', kind: 'mess', ref: 'dust-shelf', zone: 'wall', x: 4.29, y: 1.58 },
  { id: 'starter-dust-window', kind: 'mess', ref: 'dust', zone: 'wall', x: 6.27, y: 0.79 },
  { id: 'starter-dust-right-web', kind: 'mess', ref: 'cobweb', zone: 'wall', x: 7.36, y: 1.24 },
  { id: 'starter-dust-floor', kind: 'mess', ref: 'dust', zone: 'floor', x: 2.43 },
]

/** Wear spread over a whole surface: tapping anywhere on it offers to fix all of it at once. */
export const WEAR: Record<string, 'wall' | 'floor'> = { 'wall-wear': 'wall', 'floor-wear': 'floor' }

/** Big starting damage is repaired; everyday junk is swept up free with the broom. */
const DAMAGE = new Set(['stain', 'peeling-paper', 'wall-wear', 'floor-wear'])
/** Everyday junk: free to clear, and the broom's dust and cobwebs come back while the owner is away. */
const FREE_REFS = new Set(['cobweb', 'dust', 'old-canvases', 'old-paint'])

export function isRepair(ref: string): boolean {
  return DAMAGE.has(ref)
}

/** Dust, cobwebs and the loose junk the broom takes away for nothing. */
export function isFreeMess(ref: string): boolean {
  return FREE_REFS.has(ref) || (THEMES.cozy.messes?.[ref] !== undefined && !isRepair(ref))
}

/** The junk that still has a price: the big starting damage. */
export const CLEANABLE_MESSES: readonly Placement[] = CLOSET_MESSES.filter((mess) => isRepair(mess.ref))

/** Work whose price and time aren't simply its size. */
const SET_WORK: Record<string, { price: number; seconds: number }> = {
  'wall-wear': { price: 30, seconds: 15 },
  'floor-wear': { price: 30, seconds: 15 },
}

export function cleanItemId(placementId: string): string {
  return `clean:${placementId}`
}

function areaOf(spec: { width: number; height: number } | undefined): number {
  return spec ? spec.width * spec.height : 1
}

/**
 * What repairing a piece of damage costs, and how long it takes: both grow with its size. Everyday
 * junk is free, so its price is zero (the broom removes it).
 */
export function cleanupFor(ref: string): { price: number; seconds: number } {
  const set = SET_WORK[ref]
  const area = areaOf(THEMES.cozy.messes?.[ref])
  const seconds = set ? set.seconds : Math.round(3 + area * 6)
  if (!isRepair(ref)) return { price: 0, seconds }
  if (set) return { price: set.price, seconds }
  return { price: 5 * Math.max(1, Math.round(area * 4)), seconds }
}

/** How long a new thing takes to put together where it was set down, from 2 to 8 seconds. */
export function buildSecondsFor(ref: string): number {
  return Math.max(2, Math.min(8, Math.round(2 + areaOf(THEMES.cozy.props[ref]) * 1.5)))
}

/** A dust or cobweb spot the server draws for a room; it is decoration, never a placement, so it blocks nothing. */
export interface DustSpot {
  id: string
  /** The mess picture: dust, cobweb, or an old saved room's free junk. */
  ref: string
  zone: 'floor' | 'wall'
  x: number
  /** Bottom edge on the wall; absent on the floor. */
  y?: number
  flip?: boolean
}

/** At most this many spots, however long the owner is away. */
export const DUST_MAX = 6
/** One new spot for each hour away from the room. */
export const DUST_INTERVAL_MS = 60 * 60 * 1000

/** A stable seed from the room and the last sweep, so the same dust keeps the same spots. */
function seedOf(seed: string): number {
  let hash = 2166136261
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

/** How many spots have grown since the last sweep, ignoring old saved junk. */
export function grownDustCount(lastSweptAt: Date | null, now: Date, limit: number = DUST_MAX): number {
  const since = (lastSweptAt ?? now).getTime()
  const count = Math.floor(Math.max(0, now.getTime() - since) / DUST_INTERVAL_MS)
  return Math.max(0, Math.min(limit, count))
}

/** Everyday junk an old room still has in its placements: it is swept free, not paid for. */
export function legacyDust(placements: readonly Placement[], width: number): DustSpot[] {
  const out: DustSpot[] = []
  for (const placement of placements) {
    if (placement.kind !== 'mess' || !isFreeMess(placement.ref)) continue
    const spot: DustSpot = {
      id: `legacy-${placement.id}`,
      ref: placement.ref,
      zone: placement.zone === 'wall' ? 'wall' : 'floor',
      x: Math.max(0.1, Math.min(width - 0.1, placement.x)),
    }
    if (spot.zone === 'wall' && placement.y !== undefined) spot.y = placement.y
    if (placement.flip) spot.flip = true
    out.push(spot)
  }
  return out
}

/** Placements the room draws: every repair and prop, but not the broom's free junk. */
export function withoutFreeMesses(placements: readonly Placement[]): Placement[] {
  return placements.filter((placement) => placement.kind !== 'mess' || !isFreeMess(placement.ref))
}

/**
 * The dust and cobwebs a room shows now: everyday junk an old room already had, plus spots grown from
 * the time since the last sweep. It is derived, never saved with the room, so it can block nothing.
 */
export function dustSpotsFor(
  slug: string,
  placements: readonly Placement[],
  lastSweptAt: Date | null,
  now: Date,
  width: number,
): DustSpot[] {
  const spots = legacyDust(placements, width)
  const room = Math.max(0, DUST_MAX - spots.length)
  const count = grownDustCount(lastSweptAt, now, room)
  const random = mulberry32(seedOf(`${slug}:${(lastSweptAt ?? now).getTime()}`))
  const right = Math.max(1.6, width - 1.6)
  for (let index = 0; index < count; index++) {
    const cobweb = random() < 0.3
    const sample = 1.6 + random() * (right - 1.6)
    if (cobweb) {
      // Cobwebs keep to a corner, as they always have; the art is pinned to the wall's top edge.
      const left = sample < width / 2
      spots.push({
        id: `dust-${index + 1}`,
        ref: 'cobweb',
        zone: 'wall',
        x: left ? 0.55 : width - 0.55,
        flip: !left,
      })
    } else {
      spots.push({ id: `dust-${index + 1}`, ref: 'dust', zone: 'floor', x: sample })
    }
  }
  return spots
}

/** The ids the server accepts for a sweep: grown spots and an old room's free junk. */
export function isSweepId(id: string): boolean {
  return /^dust-[1-9]\d*$/.test(id) || id.startsWith('legacy-')
}

/** Removes the swept free junk from a draft or published list. */
export function sweptPlacements(placements: readonly Placement[], ids: ReadonlySet<string>): Placement[] {
  return placements.filter((placement) => {
    if (placement.kind !== 'mess' || !isFreeMess(placement.ref)) return true
    return !ids.has(`legacy-${placement.id}`)
  })
}

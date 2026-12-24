import { collides, footprintOf, surfacesOf, GEOMETRY_SLACK } from './layout.ts'
import type { PlacementKind, ThemeSpec } from './themes.ts'

export interface Placement {
  id: string
  kind: PlacementKind
  ref: string
  zone: string
  x: number
  /** World y of the thing's bottom edge. Wall and top placements; absent elsewhere. */
  y?: number
  /** The placement this one rests on (zone 'top'). */
  on?: string
  /** Drawn mirrored; absent means as painted. */
  flip?: boolean
  /** Floor things: distance forward from the back wall, 0 ≤ d ≤ layout.depthMax. */
  d?: number
  /** Size step, one of layout.sizes; absent means 1. */
  size?: number
  /** Riders (zone 'top'): index into the parent's surfaces. */
  s?: number
  /** Riders (zone 'top'): position along that edge, 0 ≤ o ≤ 1. */
  o?: number
  /** Painting placements in a room page's view only: the painting's title and its painter's public name. */
  title?: string
  painterName?: string
}

export interface PlacementOwnership {
  ownsProp(propId: string): boolean
  /** How many of it the member has; one when not given. */
  propCopies?(propId: string): number
  hasPainting(pieceId: string): boolean
  /** Optional for older callers; a finish is not owned without it. */
  ownsFinish?(finishId: string): boolean
  /** The member's own signed painting, by painting id. Optional for older callers; not owned without it. */
  ownsArtwork?(paintingId: string): boolean
}

/** A member-painted work on the wall: `art:<painting uuid>`. */
export const ART_REF_PREFIX = 'art:'

export function isArtRef(ref: string): boolean {
  return ref.startsWith(ART_REF_PREFIX)
}

/**
 * THE SWITCH: whether visitors see `art:` placements in someone else's room. On since T14b + T15 (report and review) shipped; the room page
 * view is the only reader. Flip this one line to turn it on.
 */
export const SHOW_ART_TO_VISITORS = true

const ID = /^[A-Za-z0-9_-]{4,40}$/
/** Room for floating-point noise when a prop sits flush against a zone's edge. */
const EDGE_SLACK = GEOMETRY_SLACK
const MAX_REF = 80
const GAMES = new Set(['sketch', 'color', 'pond'])
const SIZES = new Set([0.75, 1, 1.25])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function placementOf(value: unknown): Placement | null {
  if (!isRecord(value)) return null
  const { id, kind, ref, zone, x, y, on, flip, d, size, s, o } = value
  if (typeof id !== 'string' || !ID.test(id)) return null
  if (typeof kind !== 'string' || !['prop', 'painting', 'game', 'finish', 'mess'].includes(kind)) return null
  if (typeof ref !== 'string' || ref.length > MAX_REF) return null
  if (typeof zone !== 'string' || zone.length === 0) return null
  if (typeof x !== 'number' || !Number.isFinite(x)) return null
  if (y !== undefined && (typeof y !== 'number' || !Number.isFinite(y))) return null
  if (on !== undefined && (typeof on !== 'string' || !ID.test(on))) return null
  if (flip !== undefined && typeof flip !== 'boolean') return null
  if (d !== undefined && (typeof d !== 'number' || !Number.isFinite(d))) return null
  if (size !== undefined && (typeof size !== 'number' || !SIZES.has(size))) return null
  if (s !== undefined && (typeof s !== 'number' || !Number.isInteger(s) || s < 0)) return null
  if (o !== undefined && (typeof o !== 'number' || !Number.isFinite(o) || o < 0 || o > 1)) return null
  return {
    id,
    kind: kind as PlacementKind,
    ref,
    zone,
    x,
    ...(y !== undefined ? { y } : {}),
    ...(on !== undefined ? { on } : {}),
    ...(flip ? { flip: true } : {}),
    ...(d !== undefined ? { d } : {}),
    // 1 is the default step; encoders leave it out.
    ...(size !== undefined && size !== 1 ? { size } : {}),
    ...(s !== undefined ? { s } : {}),
    ...(o !== undefined ? { o } : {}),
  }
}

export function parsePlacements(raw: unknown): Placement[] | null {
  if (!Array.isArray(raw)) return null
  const placements: Placement[] = []
  const ids = new Set<string>()
  for (const entry of raw) {
    const placement = placementOf(entry)
    if (!placement || ids.has(placement.id)) return null
    ids.add(placement.id)
    placements.push(placement)
  }
  return placements
}

function samePlacement(before: Placement | undefined, after: Placement): boolean {
  if (!before) return false
  return (
    before.kind === after.kind &&
    before.ref === after.ref &&
    before.zone === after.zone &&
    before.x === after.x &&
    before.y === after.y &&
    before.on === after.on &&
    before.flip === after.flip &&
    before.d === after.d &&
    before.size === after.size &&
    before.s === after.s &&
    before.o === after.o
  )
}

export function validatePlacements(
  theme: ThemeSpec,
  placements: Placement[],
  can: PlacementOwnership,
  previous?: Placement[],
): { ok: true } | { ok: false; reason: string; id?: string } {
  if (placements.length > theme.maxPlacements) return { ok: false, reason: 'too_many' }

  const paintings = new Set<string>()
  const props = new Map<string, number>()
  const filled = new Map<string, number>()
  const byId = new Map(placements.map((placement) => [placement.id, placement]))
  const previousById = new Map((previous ?? []).map((placement) => [placement.id, placement]))
  // Collisions and flips only fire for a pair with something new or moved: old rooms keep saving.
  const changed = placements.map(
    (placement) => previous === undefined || !samePlacement(previousById.get(placement.id), placement),
  )

  for (const placement of placements) {
    const fail = (reason: string) => ({ ok: false as const, reason, id: placement.id })
    const zone = theme.zones[placement.zone]
    if (!zone) return fail('unknown_zone')
    // Art hangs on the wall of a room that takes props; the theme need not list 'painting' there.
    const artOnWall =
      placement.kind === 'painting' && isArtRef(placement.ref) && placement.zone === 'wall' && zone.accepts.includes('prop')
    if (!zone.accepts.includes(placement.kind) && !artOnWall) return fail('zone_rejects_kind')
    const count = (filled.get(placement.zone) ?? 0) + 1
    if (zone.capacity !== undefined && count > zone.capacity) return fail('zone_full')
    filled.set(placement.zone, count)

    if (placement.kind === 'prop') {
      const prop = theme.props[placement.ref]
      if (!prop) return fail('unknown_prop')
      if (!prop.zones.includes(placement.zone)) return fail('wrong_zone')
      if (placement.size !== undefined) {
        const sizes = theme.layout?.sizes
        if (!sizes || !sizes.includes(placement.size)) return fail('bad_size')
      }
      if (placement.zone === 'floor' && placement.d !== undefined) {
        const depthMax = theme.layout?.depthMax
        if (
          depthMax === undefined ||
          !Number.isFinite(placement.d) ||
          placement.d < 0 ||
          placement.d > depthMax + EDGE_SLACK
        ) {
          return fail('out_of_bounds')
        }
      }

      if (placement.zone === 'top') {
        if (placement.s !== undefined || placement.o !== undefined) {
          if (
            placement.on === undefined ||
            placement.s === undefined ||
            !Number.isInteger(placement.s) ||
            placement.s < 0 ||
            (placement.o !== undefined &&
              (!Number.isFinite(placement.o) || placement.o < 0 || placement.o > 1))
          ) {
            return fail('invalid_rest')
          }
          const parent = byId.get(placement.on)
          if (!parent || parent.id === placement.id) return fail('invalid_rest')
          const parentProp = parent.kind === 'prop' ? theme.props[parent.ref] : undefined
          if (!parentProp?.surfaces?.length || placement.s >= parentProp.surfaces.length) {
            return fail('invalid_rest')
          }
          const surface = surfacesOf(theme, placements).find(
            (edge) => edge.parentId === placement.on && edge.s === placement.s,
          )
          if (!surface) return fail('invalid_rest')
          const footprint = footprintOf(theme, placements, placement)
          if (!footprint || footprint.minY === undefined || footprint.maxY === undefined) {
            return fail('invalid_rest')
          }
          if (
            surface.clearance !== undefined &&
            footprint.maxY - footprint.minY > surface.clearance + EDGE_SLACK
          ) {
            return fail('invalid_rest')
          }
          if (
            footprint.minX < zone.minX - EDGE_SLACK ||
            footprint.maxX > zone.maxX + EDGE_SLACK
          ) {
            return fail('out_of_bounds')
          }
        } else {
          if (placement.y === undefined || placement.on === undefined) return fail('invalid_rest')
          const parent = byId.get(placement.on)
          if (!parent || parent.id === placement.id) return fail('invalid_rest')
          const parentProp = parent.kind === 'prop' ? theme.props[parent.ref] : undefined
          if (!parentProp?.surfaces?.length) return fail('invalid_rest')
          const wall = theme.zones.wall
          const wallTop = wall?.maxY ?? theme.floorY
          if (placement.y < theme.floorY - EDGE_SLACK || placement.y > wallTop + EDGE_SLACK) {
            return fail('out_of_bounds')
          }
          const footprint = footprintOf(theme, placements, placement)
          if (
            !footprint ||
            footprint.minX < zone.minX - EDGE_SLACK ||
            footprint.maxX > zone.maxX + EDGE_SLACK
          ) {
            return fail('out_of_bounds')
          }
        }
      } else {
        const footprint = footprintOf(theme, placements, placement)
        if (
          !footprint ||
          footprint.minX < zone.minX - EDGE_SLACK ||
          footprint.maxX > zone.maxX + EDGE_SLACK
        ) {
          return fail('out_of_bounds')
        }
        if (
          placement.zone === 'wall' &&
          placement.y !== undefined &&
          zone.minY !== undefined &&
          zone.maxY !== undefined &&
          (footprint.minY === undefined ||
            footprint.maxY === undefined ||
            footprint.minY < zone.minY - EDGE_SLACK ||
            footprint.maxY > zone.maxY + EDGE_SLACK)
        ) {
          return fail('out_of_bounds')
        }
      }

      if (!can.ownsProp(placement.ref)) return fail('not_owned')
      // Each copy owned can stand in only one spot.
      const out = (props.get(placement.ref) ?? 0) + 1
      if (out > (can.propCopies?.(placement.ref) ?? 1)) return fail('duplicate_prop')
      props.set(placement.ref, out)
    } else if (placement.kind === 'painting') {
      if (isArtRef(placement.ref)) {
        if (!can.ownsArtwork?.(placement.ref.slice(ART_REF_PREFIX.length))) return fail('unknown_painting')
        if (placement.x < zone.minX - EDGE_SLACK || placement.x > zone.maxX + EDGE_SLACK) return fail('out_of_bounds')
      } else if (!can.hasPainting(placement.ref)) return fail('unknown_painting')
      if (paintings.has(placement.ref)) return fail('duplicate_painting')
      paintings.add(placement.ref)
    } else if (placement.kind === 'mess') {
      // Dirt is only ever cleaned away; it can be left where the room put it, never added elsewhere.
      const mess = theme.messes?.[placement.ref]
      if (!mess || !mess.zones.includes(placement.zone)) return fail('unknown_mess')
      if (placement.x + mess.width / 2 > zone.maxX + 1) return fail('out_of_bounds')
    } else if (placement.kind === 'finish') {
      const slot = theme.finishes?.[placement.zone]
      if (!slot || !slot.ids.includes(placement.ref)) return fail('unknown_finish')
      // A slot's default is always free, even if the member has not bought it.
      if (placement.ref !== slot.default && !can.ownsFinish?.(placement.ref)) return fail('not_owned')
    } else if (!GAMES.has(placement.ref)) {
      return fail('unknown_game')
    }
  }

  // Writing is never mirrored, but only the placement that changed can be blamed for it.
  for (let index = 0; index < placements.length; index++) {
    if (!changed[index]) continue
    const placement = placements[index]
    const prop = placement.kind === 'prop' ? theme.props[placement.ref] : undefined
    if (prop?.words && placement.flip) return { ok: false, reason: 'no_flip', id: placement.id }
  }

  for (let first = 0; first < placements.length; first++) {
    for (let second = first + 1; second < placements.length; second++) {
      if (!changed[first] && !changed[second]) continue
      if (!collides(theme, placements, placements[first], placements[second])) continue
      return {
        ok: false,
        reason: 'overlap',
        id: changed[first] ? placements[first].id : placements[second].id,
      }
    }
  }

  return { ok: true }
}

export function orderedPaintings(placements: Placement[]): string[] {
  return placements
    .filter((placement) => placement.kind === 'painting')
    .sort((a, b) => a.x - b.x || a.id.localeCompare(b.id))
    .map((placement) => placement.ref)
}

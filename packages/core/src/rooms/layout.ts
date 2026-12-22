import type { Placement } from './placements.ts'
import type { PropSpec, ThemeSpec } from './themes.ts'

/** Overlap has to be wider than this to count; things may sit exactly flush. */
export const GEOMETRY_SLACK = 1e-6

/** A drawn rectangle in world units: x across the room, y up the wall. */
export interface Rect {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

/**
 * What collisions compare. Floor things use x and depth; wall, ceiling and surface things use x and
 * y. Ceiling and surface collisions only look at x (see `collides`).
 */
export interface Footprint {
  minX: number
  maxX: number
  /** Forward distance from the back wall, for floor and rug footprints. */
  minD?: number
  maxD?: number
  minY?: number
  maxY?: number
}

/** A resting line on a placed prop, in world units. `s` is its index into the parent's surfaces. */
export interface Surface {
  parentId: string
  s: number
  y: number
  minX: number
  maxX: number
  clearance?: number
}

export type PlacementClass =
  | 'floor'
  | 'rug'
  | 'wall'
  | 'ceiling'
  | `surface:${string}:${number}`

interface Resolved {
  prop: PropSpec
  /** The placement's size step (1 when absent). */
  k: number
  /** The parent depth scale a floor thing (or a rider on one) uses. */
  ds: number
  x: number
  /** World y of the thing's bottom edge. */
  base: number
  width: number
  height: number
}

/** Where legacy wall things, saved before they had a height, are centred. */
const LEGACY_WALL_CENTER = 2.3
const DEFAULT_CEILING_Y = 4.55

/** `depthScale(d)`: 1 at the back wall, `frontScale` at the front of the floor. */
export function depthScale(theme: ThemeSpec, d: number): number {
  const layout = theme.layout
  if (!layout || layout.depthMax === 0) return 1
  return layout.backScale + ((layout.frontScale - layout.backScale) * d) / layout.depthMax
}

/** A floor thing's collision depth. Legacy furniture is at d = 0; a legacy rug sits under the walker. */
export function depthOf(theme: ThemeSpec, placement: Placement): number {
  if (placement.zone !== 'floor') return 0
  if (placement.d !== undefined) return placement.d
  const prop = propOf(theme, placement)
  if (prop?.floorCovering && theme.layout) {
    return theme.layout.playerD + 0.7 * prop.height * (placement.size ?? 1)
  }
  return 0
}

/** The collision depth at size 1: a rug's own height, else a shallow furniture footprint. */
export function footDepthOf(prop: PropSpec): number {
  if (prop.footDepth !== undefined) return prop.footDepth
  if (prop.floorCovering) return prop.height
  return Math.min(0.5, Math.max(0.15, 0.3 * prop.width))
}

export function classOf(
  theme: ThemeSpec,
  placement: Placement,
  placements?: readonly Placement[],
): PlacementClass | null {
  // Dirt and finishes have their own rules (cleaned away, one per slot) and never collide.
  if (placement.kind === 'mess' || placement.kind === 'finish') return null
  if (placement.zone === 'wall') return 'wall'
  if (placement.zone === 'ceiling') return 'ceiling'
  if (placement.zone === 'floor') {
    return propOf(theme, placement)?.floorCovering ? 'rug' : 'floor'
  }
  if (placement.zone === 'top' && placement.on !== undefined) {
    // A legacy rider has no index; its saved y says which edge it rests on.
    const s = placement.s ?? (placements ? surfaceIndexOf(theme, placements, placement) : undefined)
    if (s !== undefined) return `surface:${placement.on}:${s}`
  }
  return null
}

function propOf(theme: ThemeSpec, placement: Placement): PropSpec | undefined {
  return placement.kind === 'prop' ? theme.props[placement.ref] : undefined
}

function resolve(
  theme: ThemeSpec,
  byId: ReadonlyMap<string, Placement>,
  placement: Placement,
  seen: Set<string>,
): Resolved | null {
  const prop = propOf(theme, placement)
  if (!prop || seen.has(placement.id)) return null
  seen.add(placement.id)

  const k = placement.size ?? 1
  let ds = 1
  let x = placement.x
  let base = theme.floorY

  if (placement.zone === 'floor') {
    if (placement.d !== undefined) {
      ds = depthScale(theme, placement.d)
    } else if (prop.floorCovering) {
      // A legacy rug keeps its old drawn base, sunk below the walker's feet.
      base = theme.floorY - (theme.layout?.playerD ?? 0.51) - 0.7 * prop.height * k
      return { prop, k, ds, x, base, width: prop.width * k, height: prop.height * k }
    }
    base = theme.floorY - (placement.d ?? 0)
  } else if (placement.zone === 'wall') {
    base = placement.y ?? LEGACY_WALL_CENTER - (prop.height * k) / 2
  } else if (placement.zone === 'ceiling') {
    const top = (theme.layout?.ceilingY ?? DEFAULT_CEILING_Y) - (prop.hang ?? 0)
    base = top - prop.height * k
  } else if (placement.zone === 'top') {
    const parent = placement.on !== undefined ? byId.get(placement.on) : undefined
    const parentResolved =
      placement.s !== undefined && parent && parent.id !== placement.id
        ? resolve(theme, byId, parent, seen)
        : null
    // A rider uses its parent's depth scale; a legacy rider keeps its old scale.
    ds = parentResolved?.ds ?? 1
    if (parentResolved && parent && placement.s !== undefined && placement.o !== undefined) {
      const edge = surfacesFrom(parentResolved, parent.flip, parent.id)[placement.s]
      if (!edge) return null
      const half = (prop.width * k * parentResolved.ds) / 2
      const span = edge.maxX - edge.minX
      // `o` is already measured along the edge as drawn; the parent's flip mirrors the edge itself.
      // Flipping a parent updates the stored `o` to 1 - o (MODEL-V2 §4).
      const o = placement.o
      x = span <= half * 2 + GEOMETRY_SLACK
        ? (edge.minX + edge.maxX) / 2
        : edge.minX + half + o * (span - half * 2)
      base = edge.y
    } else {
      base = placement.y ?? theme.floorY
    }
  } else {
    return null
  }

  const width = prop.width * k * ds
  const height = prop.height * k * ds
  return { prop, k, ds, x, base, width, height }
}

function surfacesFrom(resolved: Resolved, flip: boolean | undefined, parentId: string): Surface[] {
  const left = resolved.x - resolved.width / 2
  return (resolved.prop.surfaces ?? []).map((surface, s) => {
    const from = flip ? 1 - surface.to : surface.from
    const to = flip ? 1 - surface.from : surface.to
    return {
      parentId,
      s,
      y: resolved.base + surface.y * resolved.height,
      minX: left + from * resolved.width,
      maxX: left + to * resolved.width,
      ...(surface.clearance === undefined
        ? {}
        : { clearance: surface.clearance * resolved.k * resolved.ds }),
    }
  })
}

/** Every resting line on the placed props, in world units. */
export function surfacesOf(
  theme: ThemeSpec,
  placements: readonly Placement[],
  exclude: ReadonlySet<string> = new Set(),
): Surface[] {
  const byId = new Map(placements.map((placement) => [placement.id, placement]))
  const surfaces: Surface[] = []
  for (const placement of placements) {
    if (exclude.has(placement.id) || placement.kind !== 'prop') continue
    const resolved = resolve(theme, byId, placement, new Set())
    if (!resolved || !resolved.prop.surfaces?.length) continue
    surfaces.push(...surfacesFrom(resolved, placement.flip, placement.id))
  }
  return surfaces
}

/** The edge a legacy rider's saved y rests on, when it has no surface index. */
function surfaceIndexOf(
  theme: ThemeSpec,
  placements: readonly Placement[],
  placement: Placement,
): number | undefined {
  if (placement.on === undefined || placement.y === undefined) return undefined
  const edges = surfacesOf(theme, placements).filter((surface) => surface.parentId === placement.on)
  const match = edges.find((surface) => Math.abs(surface.y - placement.y!) < 0.01)
  if (match) return match.s
  if (edges.length === 1 && placements.some((p) => p.id === placement.on && p.zone === 'wall')) return edges[0]!.s
  return undefined
}

/** The drawn rectangle of a prop, including its size and depth scale. */
export function rectOf(theme: ThemeSpec, placements: readonly Placement[], placement: Placement): Rect | null {
  const byId = new Map(placements.map((entry) => [entry.id, entry]))
  const resolved = resolve(theme, byId, placement, new Set())
  if (!resolved) return null
  return {
    minX: resolved.x - resolved.width / 2,
    maxX: resolved.x + resolved.width / 2,
    minY: resolved.base,
    maxY: resolved.base + resolved.height,
  }
}

/** The interval two things collide over, in their own class's axes. */
export function footprintOf(
  theme: ThemeSpec,
  placements: readonly Placement[],
  placement: Placement,
): Footprint | null {
  const kind = classOf(theme, placement, placements)
  const rect = rectOf(theme, placements, placement)
  if (!rect) return null
  if (kind === 'floor' || kind === 'rug') {
    const byId = new Map(placements.map((entry) => [entry.id, entry]))
    const resolved = resolve(theme, byId, placement, new Set())
    if (!resolved) return null
    const depth = depthOf(theme, placement)
    return {
      minX: rect.minX,
      maxX: rect.maxX,
      minD: depth - footDepthOf(resolved.prop) * resolved.k,
      maxD: depth,
    }
  }
  return { minX: rect.minX, maxX: rect.maxX, minY: rect.minY, maxY: rect.maxY }
}

function overlaps(aMin: number, aMax: number, bMin: number, bMax: number): boolean {
  return Math.min(aMax, bMax) - Math.max(aMin, bMin) > GEOMETRY_SLACK
}

/**
 * Two placements collide only when they share a class and their footprints overlap. Different
 * classes never block: wall things hang behind furniture, and furniture stands on rugs.
 */
export function collides(
  theme: ThemeSpec,
  placements: readonly Placement[],
  a: Placement,
  b: Placement,
): boolean {
  if (a.id === b.id) return false
  const kind = classOf(theme, a, placements)
  if (!kind || kind !== classOf(theme, b, placements)) return false
  const first = footprintOf(theme, placements, a)
  const second = footprintOf(theme, placements, b)
  if (!first || !second) return false
  if (!overlaps(first.minX, first.maxX, second.minX, second.maxX)) return false
  if (kind === 'floor' || kind === 'rug') {
    if (first.minD === undefined || first.maxD === undefined) return false
    if (second.minD === undefined || second.maxD === undefined) return false
    return overlaps(first.minD, first.maxD, second.minD, second.maxD)
  }
  if (kind === 'wall') {
    if (first.minY === undefined || first.maxY === undefined) return false
    if (second.minY === undefined || second.maxY === undefined) return false
    return overlaps(first.minY, first.maxY, second.minY, second.maxY)
  }
  // Ceiling things share the ceiling line; resting things share their parent's edge.
  return true
}

/**
 * Whether the next size step still fits: under the ceiling or the wall top, and (for a rider) still
 * within its surface's span and clearance.
 */
export function canGrow(theme: ThemeSpec, placements: readonly Placement[], placement: Placement): boolean {
  const layout = theme.layout
  const prop = propOf(theme, placement)
  const zone = theme.zones[placement.zone]
  if (!layout || !prop || !zone) return false
  const index = layout.sizes.indexOf(placement.size ?? 1)
  if (index < 0 || index >= layout.sizes.length - 1) return false
  const next: Placement = { ...placement, size: layout.sizes[index + 1] }
  const byId = new Map(placements.map((entry) => [entry.id, entry]))
  const resolved = resolve(theme, byId, next, new Set())
  if (!resolved) return false
  const kind = classOf(theme, next, placements)
  if (!kind) return false

  if (kind === 'floor' || kind === 'rug') {
    return resolved.base + resolved.height <= layout.ceilingY + GEOMETRY_SLACK
  }
  if (kind === 'wall') {
    const minY = zone.minY
    const maxY = zone.maxY
    if (minY === undefined || maxY === undefined) return false
    const current = resolve(theme, byId, placement, new Set())
    if (!current) return false
    // Resizing keeps the middle, then clamps: the new height must fit the wall band.
    const middle = current.base + current.height / 2
    const bottom = middle - resolved.height / 2
    return bottom >= minY - GEOMETRY_SLACK && bottom + resolved.height <= maxY + GEOMETRY_SLACK
  }
  if (kind === 'ceiling') {
    const wallMinY = theme.zones.wall?.minY ?? 0
    return resolved.base >= wallMinY - GEOMETRY_SLACK
  }
  if (placement.on === undefined) return false
  const s = placement.s ?? surfaceIndexOf(theme, placements, placement)
  if (s === undefined) return false
  const edge = surfacesOf(theme, placements).find(
    (surface) => surface.parentId === placement.on && surface.s === s,
  )
  if (!edge) return false
  if (resolved.width > edge.maxX - edge.minX + GEOMETRY_SLACK) return false
  if (edge.clearance !== undefined && resolved.height > edge.clearance + GEOMETRY_SLACK) return false
  return resolved.base + resolved.height <= layout.ceilingY + GEOMETRY_SLACK
}

import { ATELIER_SPOTS } from './spots.ts'
import { FRAMED_ORIGINALS } from '../economy/originals.ts'

export type PlacementKind = 'prop' | 'painting' | 'game' | 'finish' | 'mess'

export interface ZoneSpec {
  minX: number
  maxX: number
  /** Lowest valid bottom edge for zones with a vertical extent (the wall). */
  minY?: number
  /** Highest valid top edge for zones with a vertical extent (the wall). */
  maxY?: number
  accepts: PlacementKind[]
  /** At most this many placements; a frame or finish slot holds one. */
  capacity?: number
}

export interface SurfaceSpec {
  /** Height of the resting line, as a share of the prop's height from its bottom. */
  y: number
  /** Usable span, as shares of the prop's width from its left edge (as painted, unflipped). */
  from: number
  to: number
  /** Tallest thing that fits, in world units; omitted means no limit. */
  clearance?: number
}

export interface PropSpec {
  zones: string[]
  width: number
  height: number
  surfaces?: SurfaceSpec[]
  rests?: boolean
  /** Sits beneath furniture and may overlap its footprint. */
  floorCovering?: boolean
  /** Floor footprint depth at size 1; default: a rug's height, else clamp(0.3 * width, 0.15, 0.5). */
  footDepth?: number
  /** Has writing on it, so it is never mirrored. */
  words?: boolean
  /** Ceiling things: gap from the ceiling to the thing's top. */
  hang?: number
}

/** Placement model v2 numbers, shared with lua/room_layout.lua through lua/cozy_spec.lua. */
export interface LayoutSpec {
  depthMax: number
  playerD: number
  backScale: number
  frontScale: number
  sizes: number[]
  ceilingY: number
  slideStepX: number
  slideStepD: number
  slideStepY: number
  newFloorD: number
  newRugD: number
}

export interface ThemeSpec {
  id: ThemeId
  kind: 'shared' | 'personal'
  zones: Record<string, ZoneSpec>
  props: Record<string, PropSpec>
  /** World y of the visitors' feet, where floor things stand. */
  floorY: number
  maxPlacements: number
  finishes?: Partial<Record<string, { ids: string[]; default: string }>>
  /** Dirt a new room starts with; it is cleaned away, never placed. */
  messes?: Record<string, PropSpec>
  layout?: LayoutSpec
}

export type ThemeId = 'hall' | 'cozy' | 'atelier'

function prop(zones: string[], width: number, height: number, extra: Partial<PropSpec> = {}): PropSpec {
  return { zones, width, height, ...extra }
}

const COZY_PROPS: Record<string, PropSpec> = {
  // Grandma’s Reading Nook.
  'reading-table': prop(['floor'], 2.05, 0.99, { footDepth: 0.42, surfaces: [{ y: 0.94, from: 0.09, to: 0.93 }] }),
  'reading-armchair': prop(['floor'], 1.55, 1.46, { footDepth: 0.52 }),
  'reading-wall-books': prop(['wall'], 1.2, 0.65),
  'reading-book-stack': prop(['floor', 'top'], 0.43, 0.34, { rests: true }),
  'reading-cabinet': prop(['floor'], 1.12, 1.17, { footDepth: 0.35, surfaces: [{ y: 0.98, from: 0.08, to: 0.92 }] }),
  'reading-nook-lamp': prop(['floor', 'top'], 0.53, 0.77, { rests: true }),

  // Coastal Beach House. Shelf heights follow the contact points on the painted rattan and wood.
  'coastal-armchair': prop(['floor'], 1.8, 1.7, { footDepth: 0.52 }),
  'coastal-hanging-plant': prop(['wall'], 0.6, 1.54),
  'coastal-window': prop(['wall'], 1.56, 1.56),
  'coastal-tiered-table': prop(['floor'], 1.24, 1.55, {
    footDepth: 0.38,
    surfaces: [
      { y: 0.95, from: 0.46, to: 0.94 },
      { y: 0.73, from: 0.04, to: 0.66, clearance: 0.55 },
      { y: 0.33, from: 0.17, to: 0.93, clearance: 0.49 },
    ],
  }),
  'coastal-wicker-table': prop(['floor'], 1.44, 1.04, {
    footDepth: 0.46, surfaces: [{ y: 0.92, from: 0.04, to: 0.96 }],
  }),
  'coastal-sand-mat': prop(['floor'], 1.85, 0.447, { floorCovering: true }),
  'coastal-lamp': prop(['floor', 'top'], 0.69, 0.9, { rests: true }),
  'coastal-potted-plant': prop(['floor', 'top'], 0.54, 0.62, { rests: true }),
  'coastal-shell': prop(['floor', 'top'], 0.59, 0.51, { rests: true }),

  // Everyone's easel, the way into My Studio: never bought, movable since 2026-12-24.
  easel: prop(['floor'], 1.95 * 337 / 470, 1.95, { footDepth: 0.38 }),
  'easel-3': prop(['floor'], 1.15, 1.15 * 470 / 337, { footDepth: 0.38 }),
  'easel-4': prop(['floor'], 1.15, 1.15 * 470 / 337, { footDepth: 0.38 }),
  'easel-5': prop(['floor'], 1.15, 1.15 * 470 / 337, { footDepth: 0.38 }),
  'easel-6': prop(['floor'], 1.15, 1.15 * 470 / 337, { footDepth: 0.38 }),
  'starter-cupboard': prop(['floor'], 0.96, 1.225, {
    footDepth: 0.32,
    surfaces: [
      { y: 0.99, from: 0.05, to: 0.95 },
      { y: 0.70, from: 0.12, to: 0.88, clearance: 0.29 },
      { y: 0.41, from: 0.12, to: 0.88, clearance: 0.29 },
      { y: 0.12, from: 0.12, to: 0.88, clearance: 0.29 },
    ],
  }),
  'starter-window': prop(['wall'], 1.46, 1.46 * 310 / 235),
  'starter-succulent': prop(['floor', 'top'], 0.54, 0.62, { rests: true }),

  'cottage-tulips': prop(['floor', 'top'], 0.47, 0.9167, { rests: true }),
  'cottage-stump': prop(['floor'], 1.02, 0.7426, { footDepth: 0.32, surfaces: [{ y: 0.88, from: 0.20, to: 0.80 }] }),
  'cottage-stump-low': prop(['floor'], 0.94, 0.6843, { footDepth: 0.31, surfaces: [{ y: 0.88, from: 0.20, to: 0.80 }] }),
  'cottage-mushroom-table': prop(['floor'], 1.68, 1.12, { footDepth: 0.40, surfaces: [{ y: 0.94, from: 0.05, to: 0.95 }] }),
  'cottage-vine-shelf': prop(['wall'], 1.29, 0.4383, { surfaces: [{ y: 0.62, from: 0.04, to: 0.96 }] }),
  'space-moon': prop(['floor', 'top'], 0.55, 0.55, { rests: true }),
  'space-window': prop(['wall'], 2.02, 2.1085),
  'space-beanbag': prop(['floor'], 2.37, 1.5432, { footDepth: 0.58 }),
  'space-constellation': prop(['wall'], 1.2, 1.0281),
  'space-lamp': prop(['floor', 'top'], 0.64, 0.9117, { rests: true }),
  'space-books': prop(['floor', 'top'], 0.69, 0.6838, { rests: true }),
  'space-mat': prop(['floor'], 1.92, 0.7359, { floorCovering: true }),

  // Wall things.
  mirror: prop(['wall'], 0.9, 2.25),
  painting: prop(['wall'], 1.1, 1.53),
  'portrait-bunny': prop(['wall'], 0.8, 0.8),
  'portrait-jiji': prop(['wall'], 0.8, 0.8),
  'portrait-otter': prop(['wall'], 0.8, 0.8),
  'portrait-wink': prop(['wall'], 0.8, 0.67),
  shelf: prop(['wall'], 1.4, 0.2, { surfaces: [{ y: 0.80, from: 0.03, to: 0.97 }] }),
  window: prop(['wall'], 1.45, 1.84),
  'arch-window': prop(['wall'], 1.35, 1.411119936457506),
  'wall-hooks': prop(['wall'], 0.86, 0.4),
  'wall-shelf': prop(['wall'], 1.43, 0.19, { surfaces: [{ y: 0.80, from: 0.02, to: 0.98 }] }),
  'gold-frame': prop(['wall'], 0.95, 1.12),
  'pressed-fern': prop(['wall'], 0.425, 0.59),
  'midnight-study': prop(['wall'], 0.7, 0.403),
  ...Object.fromEntries(FRAMED_ORIGINALS.map(({ ref, width, height }) => [ref, prop(['wall'], width, height)])),
  hanger: prop(['wall'], 0.6, 0.34),
  // Hangs from the top of the wall on a long cord.
  'bare-bulb': prop(['wall', 'ceiling'], 0.42, 1.5, { hang: 0.4 }),
  // A small grimy window set high in the closet wall; the room's sunlight comes through it.
  'attic-window': prop(['wall'], 1.05, 1.3),

  // Floor things.
  cabinet: prop(['floor'], 1.3, 0.91, { footDepth: 0.4, surfaces: [{ y: 0.84, from: 0.04, to: 0.96 }] }),
  carpet: prop(['floor'], 2.4, 0.49, { floorCovering: true }),
  'pillow-blue': prop(['floor', 'top'], 0.8, 0.42, { rests: true }),
  'pillow-red': prop(['floor', 'top'], 0.8, 0.42, { rests: true }),
  column: prop(['floor'], 0.7, 0.8, { footDepth: 0.35, surfaces: [{ y: 0.98, from: 0.3, to: 0.7 }] }),
  'jewelry-box': prop(['floor', 'top'], 0.6, 0.38, { rests: true }),
  perfume: prop(['floor', 'top'], 0.4, 0.4, { rests: true }),
  broom: prop(['floor'], 0.6, 1.11, { footDepth: 0.2 }),
  cat: prop(['floor'], 1.0, 1.37, { footDepth: 0.3 }),
  cubby: prop(['floor'], 1.07, 1.36, { footDepth: 0.35,
    surfaces: [
      { y: 0.97, from: 0.04, to: 0.96 },
      { y: 0.68, from: 0.13, to: 0.87, clearance: 0.36 },
      { y: 0.4, from: 0.13, to: 0.87, clearance: 0.36 },
      { y: 0.07, from: 0.13, to: 0.87, clearance: 0.36 },
    ],
  }),
  'round-table': prop(['floor'], 1.38, 0.93, { footDepth: 0.5, surfaces: [{ y: 0.86, from: 0.14, to: 0.86 }] }),
  'side-table': prop(['floor'], 0.72, 1.01, { footDepth: 0.35, surfaces: [{ y: 0.93, from: 0.12, to: 0.88 }] }),
  chair: prop(['floor'], 0.78, 1.22, { footDepth: 0.4, surfaces: [{ y: 0.53, from: 0.1, to: 0.9 }] }),
  armchair: prop(['floor'], 1.4, 1.39, { footDepth: 0.5, surfaces: [{ y: 0.44, from: 0.22, to: 0.8 }] }),
  rug: prop(['floor'], 2.3, 0.75, { floorCovering: true }),
  'patchwork-mat': prop(['floor'], 1.45, 0.279, { floorCovering: true }),
  'gallery-runner': prop(['floor'], 2.95, 0.396, { floorCovering: true }),
  'moonwake-rug': prop(['floor'], 2.15, 0.598, { floorCovering: true }),
  'lily-stitch-rug': prop(['floor'], 1.55, 0.421, { floorCovering: true }),
  'lily-pond-rug': prop(['floor'], 2.2, 0.869, { floorCovering: true }),
  'lily-patch-rug': prop(['floor'], 1.6, 0.851, { floorCovering: true }),
  'lily-pad-rug': prop(['floor'], 1.6, 0.844, { floorCovering: true }),
  'apple-rug': prop(['floor'], 1.6, 0.76, { floorCovering: true }),
  'studio-stripe-carpet': prop(['floor'], 2.55, 0.462, { floorCovering: true }),
  'faded-floral-carpet': prop(['floor'], 2.3, 0.5, { floorCovering: true }),
  plant: prop(['floor', 'top'], 0.85, 1.2, { footDepth: 0.3, rests: true }),
  mug: prop(['floor', 'top'], 0.24, 0.19, { rests: true }),
  'tulip-vase': prop(['floor', 'top'], 0.34, 0.45, { rests: true }),
  // Earned from Wade at the pond; a hand-drawn stand-in until the owner's art arrives.
  'tire-swing': prop(['ceiling'], 1.1, 4.3),
  'disco-ball': prop(['ceiling'], 1.05, 1.9),
  'pond-venus': prop(['wall'], 1.2, 1.2 * 406 / 450),
  'pond-pearl-bear': prop(['wall'], 1.1, 1.1 * 450 / 374),
  'pond-mona-lisa': prop(['wall'], 1.1, 1.1 * 450 / 371),
  // The member's own Advent Hunt tree, drawn with the treats they hung (its box is lua/advent.lua BOX).
  'advent-tree': prop(['floor'], 1.81, 2.6, { footDepth: 0.5 }),
  'reading-lamp': prop(['floor', 'top'], 0.37, 0.515, { rests: true }),
  sketchbooks: prop(['floor', 'top'], 0.45, 0.204, { rests: true }),
  'ammonite-display': prop(['floor', 'top'], 0.32, 0.34, { rests: true }),
  'opening-night-invite': prop(['floor', 'top'], 0.36, 0.184, { rests: true, words: true }),
  'paint-stained-palette': prop(['floor', 'top'], 0.43, 0.225, { rests: true }),
  'storeroom-letter': prop(['floor', 'top'], 0.29, 0.187, { rests: true, words: true }),

  // Fish trophies are plaques: they hang on the wall, or lean on the floor.
  'fish-minnow': prop(['wall', 'floor'], 0.7, 0.53),
  'fish-perch': prop(['wall', 'floor'], 0.7, 0.53),
  'fish-carp': prop(['wall', 'floor'], 0.7, 0.53),
  'fish-koi': prop(['wall', 'floor'], 0.7, 0.53),
  'fish-golden-koi': prop(['wall', 'floor'], 0.7, 0.53),
  'fish-star-snapper': prop(['wall', 'floor'], 0.7, 0.53),
  'fish-crab': prop(['wall', 'floor'], 0.7, 0.53),
  'fish-puffer': prop(['wall', 'floor'], 0.7, 0.53),
  'fish-blobfish': prop(['wall', 'floor'], 0.7, 0.53),
}

export const THEMES: Record<ThemeId, ThemeSpec> = {
  hall: {
    id: 'hall',
    kind: 'shared',
    zones: {
      wall: { minX: 0, maxX: 10000, accepts: ['painting'] },
    },
    props: {},
    floorY: 0,
    maxPlacements: 30,
  },
  atelier: {
    id: 'atelier',
    kind: 'shared',
    zones: Object.fromEntries(ATELIER_SPOTS.map((spot) => [spot.id, { minX: 0, maxX: 0, accepts: ['painting'], capacity: 1 }])),
    props: {},
    floorY: 0,
    maxPlacements: ATELIER_SPOTS.length,
  },
  cozy: {
    id: 'cozy',
    kind: 'personal',
    zones: {
      wall: { minX: 0.3, maxX: 19.7, minY: 0.18, maxY: 4.55, accepts: ['prop', 'mess'] },
      floor: { minX: 0.3, maxX: 19.7, accepts: ['prop', 'mess'] },
      top: { minX: 0.3, maxX: 19.7, accepts: ['prop'] },
      ceiling: { minX: 0.3, maxX: 19.7, accepts: ['prop'] },
      wallpaper: { minX: 0, maxX: 0, accepts: ['finish'], capacity: 1 },
      baseboard: { minX: 0, maxX: 0, accepts: ['finish'], capacity: 1 },
      flooring: { minX: 0, maxX: 0, accepts: ['finish'], capacity: 1 },
    },
    props: COZY_PROPS,
    floorY: -0.05,
    // 40 things, three finishes, the closet's dirt and one spare.
    maxPlacements: 54,
    layout: {
      depthMax: 1.1,
      playerD: 0.51,
      backScale: 1,
      frontScale: 1.15,
      sizes: [0.75, 1, 1.25],
      ceilingY: 4.55,
      slideStepX: 0.05,
      slideStepD: 0.1,
      slideStepY: 0.05,
      newFloorD: 0.3,
      newRugD: 0.8,
    },
    finishes: {
      wallpaper: {
        ids: [
          'wallpaper-cream',
          'wallpaper-starter-cream',
          'wallpaper-plaster',
          'wallpaper-peach-stripes',
          'wallpaper-pink-stripes',
          'wallpaper-blue-floral',
          'wallpaper-ornate',
          'wallpaper-reading-floral',
          'wallpaper-coastal',
          'wallpaper-cottage',
          'wallpaper-space',
        ],
        default: 'wallpaper-cream',
      },
      baseboard: {
        ids: ['baseboard-tall', 'baseboard-short', 'baseboard-coastal', 'baseboard-cottage'],
        default: 'baseboard-tall',
      },
      flooring: {
        ids: ['floor-oak', 'floor-honey', 'floor-walnut', 'floor-slate', 'carpet-rose', 'carpet-sage', 'floor-coastal', 'floor-cottage', 'floor-space'],
        default: 'floor-oak',
      },
    },
    messes: {
      cobweb: prop(['wall'], 1.25, 1.25 * 397 / 398),
      stain: prop(['wall'], 0.95, 0.75),
      'peeling-paper': prop(['wall'], 0.8, 1.0),
      dust: prop(['floor', 'wall'], 0.9, 0.9 * 200 / 254),
      'dust-shelf': prop(['wall'], 0.94, 0.94 * 168 / 272),
      'old-canvases': prop(['floor'], 1.5, 1.25),
      'old-paint': prop(['floor'], 0.6, 0.6),
      // Wear across the whole wall or floor, fixed as one; drawn over the room, not as a thing in it.
      'wall-wear': prop(['wall'], 0.1, 0.1),
      'floor-wear': prop(['floor'], 0.1, 0.1),
    },
  },
}

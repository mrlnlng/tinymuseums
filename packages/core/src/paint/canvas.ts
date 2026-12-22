/**
 * Canvas sizes, brush widths and the paint cost of a stroke (spec 4 and 3.3). Integer-only so the Lua mirror matches.
 *
 * Spec: L = sum sqrt(dx^2 + dy^2) over consecutive points, A = L*w + 0.785*w^2, cu = max(100, ceil(A/2)).
 * Exact integer formula used here (everything in 1/1000 px):
 *   seg_k   = isqrt(1000000 * (dx^2 + dy^2))              floor of 1000 * the segment length
 *   L1000   = sum seg_k
 *   A1000   = L1000 * w + 785 * w * w                      A * 1000
 *   cu      = max(100, floor((A1000 + 1999) / 2000))       ceil(A1000 / 2000) = ceil(A / 2)
 * isqrt(n) is the largest r with r*r <= n (Math.sqrt then corrected; n stays below 2^53 on any canvas).
 */
export type Point = readonly [number, number]

/** The first four brushes, in px. A stroke stores brush 0-3 as an index into this list and 4-80 as the width itself. */
export const BRUSH_WIDTHS = [3, 6, 12, 24] as const
export const MAX_BRUSH = 80
/** Width in px of a stroke's brush. */
export const brushWidth = (brush: number): number => BRUSH_WIDTHS[brush] ?? brush
/** Colours a member's palette can hold. A stroke stores the well in one byte; 120 leaves the top values free. */
export const WELL_COUNT = 120
/** The "well" of an eraser stroke: it paints the bare canvas and has no recipe. */
export const ERASER_WELL = 127
export const MIN_STROKE_CU = 100

export interface CanvasSize {
  w: number
  h: number
  price: number
  artMax: number
  priceCap: number
  /** Old pixel size kept so saved paintings render the same; not sold, not in the starter kit, not offered for new paintings. */
  legacy?: true
}

export const CANVASES = {
  postcard: { w: 160, h: 120, price: 12, artMax: 40, priceCap: 150, legacy: true },
  study: { w: 240, h: 180, price: 30, artMax: 120, priceCap: 350, legacy: true },
  gallery: { w: 320, h: 240, price: 60, artMax: 300, priceCap: 700, legacy: true },
  postcard2: { w: 320, h: 240, price: 12, artMax: 40, priceCap: 150, legacy: true },
  study2: { w: 480, h: 360, price: 30, artMax: 120, priceCap: 350, legacy: true },
  // The value limits follow the price (between the old 12 and 30 stamp canvases), so a scribble never appraises above its cost.
  gallery2: { w: 640, h: 480, price: 20, artMax: 75, priceCap: 230 },
} as const satisfies Record<string, CanvasSize>

export type CanvasId = keyof typeof CANVASES

/** The one canvas players buy and paint on. Blank canvases of the older sizes count as this one. */
export const CANVAS_ID = 'gallery2' satisfies CanvasId

/** Canvases sold in the shop and used for new paintings (legacy ids are excluded). */
export const SHOP_CANVAS_IDS = (Object.keys(CANVASES) as CanvasId[]).filter((id) => !('legacy' in CANVASES[id]))

export function isqrt(n: number): number {
  let r = Math.floor(Math.sqrt(n))
  while (r * r > n) r--
  while ((r + 1) * (r + 1) <= n) r++
  return r
}

/** Stroke length in 1/1000 px. */
export function strokeLength1000(points: readonly Point[]): number {
  let total = 0
  for (let i = 1; i < points.length; i++) {
    const dx = points[i]![0] - points[i - 1]![0]
    const dy = points[i]![1] - points[i - 1]![1]
    total += isqrt(1_000_000 * (dx * dx + dy * dy))
  }
  return total
}

/** Paint cost of a stroke in centi-units, for brush width `w` px. */
export function strokeCu(points: readonly Point[], w: number): number {
  const a1000 = strokeLength1000(points) * w + 785 * w * w
  return Math.max(MIN_STROKE_CU, Math.floor((a1000 + 1999) / 2000))
}

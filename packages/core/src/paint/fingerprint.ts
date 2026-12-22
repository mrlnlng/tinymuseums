import { createHash } from 'node:crypto'
import { GRID_W, GRID_H, type Lab, type Painting } from './analyze.ts'
import { ERASER_WELL } from './canvas.ts'
import type { Tone } from './buyers.ts'
import { recipeKey, type Recipe } from './pots.ts'
import type { Stroke } from './strokes.ts'

interface Batch {
  strokes: Stroke[]
  recipes: Record<string, Recipe>
}

/** Use each stroke's saved recipe, even when a well was scraped and reused between batches. */
export function appraisalInput(canvas: Painting['canvas'], batches: Batch[]) {
  const wells: Painting['wells'] = {}
  const strokes: Stroke[] = []
  const slots = new Map<string, number>()
  const hash = createHash('sha256').update(canvas)
  for (const batch of batches) {
    for (const stroke of batch.strokes) {
      if (stroke.well === ERASER_WELL) {
        strokes.push(stroke)
        hash.update(JSON.stringify(['eraser', stroke.brush, stroke.points]))
        continue
      }
      const recipe = batch.recipes[stroke.well]
      if (!recipe) throw new Error(`Missing snapshot for well ${stroke.well}`)
      const key = recipeKey(recipe)
      let slot = slots.get(key)
      if (slot === undefined) {
        slot = slots.size < ERASER_WELL ? slots.size : slots.size + 1
        slots.set(key, slot)
        wells[slot] = recipe
      }
      strokes.push({ ...stroke, well: slot })
      // Geometry and recipe identify a stroke regardless of timing, batch boundaries or palette layout.
      hash.update(JSON.stringify([key, stroke.brush, stroke.points, ...(stroke.opacity ? [stroke.opacity] : [])]))
    }
  }
  return { painting: { canvas, wells, strokes }, strokeHash: hash.digest() }
}

export function gridFingerprint(grid: readonly (Lab | undefined)[]) {
  const histogram = Array<number>(16).fill(0)
  let painted = 0
  let chromatic = 0
  let cool = 0
  let lightness = 0
  let chromaSum = 0
  for (const cell of grid) {
    if (!cell) continue
    const [l, a, b] = cell
    const chroma = Math.hypot(a, b)
    painted++
    lightness += l
    chromaSum += chroma
    if (chroma < 0.01) continue
    const hue = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360
    chromatic++
    histogram[Math.floor(hue / 22.5)]!++
    if (hue >= 125 && hue <= 265) cool++
  }

  // Average the lightness into a 9×8 grid before comparing horizontal neighbours.
  const sample = (column: number, row: number) => {
    const x0 = Math.floor(column * GRID_W / 9)
    const x1 = Math.floor((column + 1) * GRID_W / 9)
    const y0 = row * GRID_H / 8
    const y1 = (row + 1) * GRID_H / 8
    let sum = 0
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) sum += grid[y * GRID_W + x]?.[0] ?? 1
    }
    return sum / ((x1 - x0) * (y1 - y0))
  }
  let dhash = 0n
  for (let y = 0; y < 8; y++) {
    let left = sample(0, y)
    for (let x = 1; x <= 8; x++) {
      const right = sample(x, y)
      dhash = (dhash << 1n) | (left > right ? 1n : 0n)
      left = right
    }
  }

  const tone: Tone = painted === 0 ? {} : {
    coolShare: cool / painted,
    meanL: lightness / painted,
    chroma: Math.min(1, chromaSum / painted / 0.4),
  }
  return {
    dhash: BigInt.asIntN(64, dhash),
    histogram: histogram.map((n) => chromatic === 0 ? 0 : n / chromatic),
    tone,
  }
}

export function hueDistance(a: readonly number[], b: readonly number[]): number {
  return a.reduce((sum, count, i) => sum + Math.abs(count - b[i]!), 0)
}

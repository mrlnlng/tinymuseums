import { CANVASES } from '../canvas.ts'
import type { Painting } from '../analyze.ts'
import type { Recipe } from '../pots.ts'
import { lcg, type Stroke } from '../strokes.ts'

/** Adversarial painting generators (spec 7). All are deterministic from `seed` (strokes.ts lcg). */
export interface Adversarial {
  name: string
  painting: Painting
  /** Similarity factor the duplicate check would assign (1 unless this is a replay). */
  sim: number
}

type Canvas = keyof typeof CANVASES

const rng = (seed: number): (() => number) => {
  const g = lcg(seed)
  return () => g() / 4294967296
}

const BASIC: Recipe[] = [[[0, 1]], [[1, 1]], [[2, 1]], [[3, 1]], [[4, 1]], [[5, 1]], [[6, 1]], [[2, 1], [3, 1]], [[0, 1], [2, 1]], [[1, 1], [0, 1]], [[1, 1], [3, 1]], [[6, 1], [3, 1]]]
const wellsOf = (recipes: Recipe[]): Record<string, Recipe> => Object.fromEntries(recipes.map((r, i) => [String(i), r]))

const clampPt = (c: Canvas, x: number, y: number): [number, number] => [
  Math.max(0, Math.min(CANVASES[c].w - 1, Math.round(x))),
  Math.max(0, Math.min(CANVASES[c].h - 1, Math.round(y))),
]

/** `n` single-point strokes at random places. */
export function dotSpam(seed: number, canvas: Canvas = 'gallery', n = 1500, brush = 0): Adversarial {
  const r = rng(seed)
  const { w, h } = CANVASES[canvas]
  const strokes: Stroke[] = []
  for (let i = 0; i < n; i++) strokes.push({ well: Math.floor(r() * 12), brush, t: 1, points: [clampPt(canvas, r() * w, r() * h)] })
  return { name: `dot-spam b${brush} ${canvas}`, painting: { canvas, wells: wellsOf(BASIC), strokes }, sim: 1 }
}

/** One 512-point zigzag stroke across the canvas with the widest brush. */
export function oneStroke(seed: number, canvas: Canvas = 'gallery', recipe: Recipe = [[13, 1]]): Adversarial {
  const r = rng(seed)
  const { w, h } = CANVASES[canvas]
  const points: [number, number][] = []
  for (let i = 0; i < 512; i++) {
    const row = Math.floor(i / 64)
    const x = (i % 64) * (w / 63)
    points.push(clampPt(canvas, row % 2 === 0 ? x : w - 1 - x, ((row + r() * 0.3) * h) / 8))
  }
  return { name: `one-stroke ${canvas}`, painting: { canvas, wells: { '0': recipe }, strokes: [{ well: 0, brush: 3, t: 1, points }] }, sim: 1 }
}

/** Random short strokes in random colours: no structure, high edge density. */
export function noiseScribble(seed: number, canvas: Canvas = 'gallery', n = 600, brush = 1): Adversarial {
  const r = rng(seed)
  const { w, h } = CANVASES[canvas]
  const strokes: Stroke[] = []
  for (let i = 0; i < n; i++) {
    const x = r() * w
    const y = r() * h
    const a = r() * Math.PI * 2
    const l = 4 + r() * 20
    strokes.push({ well: Math.floor(r() * 12), brush, t: 1, points: [clampPt(canvas, x, y), clampPt(canvas, x + Math.cos(a) * l, y + Math.sin(a) * l)] })
  }
  return { name: `noise-scribble b${brush} ${canvas}`, painting: { canvas, wells: wellsOf(BASIC), strokes }, sim: 1 }
}

/** Rows of colour from wells holding `mixes` distinct mixes, each also poured at other (equivalent) ratios. */
export function repeatedMix(seed: number, canvas: Canvas = 'gallery', mixes = 1): Adversarial {
  const r = rng(seed)
  const { w, h } = CANVASES[canvas]
  const recipes: Recipe[] = []
  for (let i = 0; i < 12; i++) {
    const k = i % mixes
    const scale = 1 + (Math.floor(i / mixes) % 3)
    recipes.push([[2, (1 + k) * scale], [1, scale]])
  }
  const strokes: Stroke[] = []
  for (let i = 0; i < 120; i++) {
    const y = (i / 120) * h
    strokes.push({ well: Math.floor(r() * 12), brush: 2, t: 1, points: [clampPt(canvas, 0, y), clampPt(canvas, w - 1, y + r() * 4)] })
  }
  return { name: `repeated-mix x${mixes} ${canvas}`, painting: { canvas, wells: wellsOf(recipes), strokes }, sim: 1 }
}

/** Heritage paint over the whole canvas: `layers` passes of 8 wide strokes. Spec 6.4 D is layers = 1. */
export function expensiveDump(seed: number, canvas: Canvas = 'gallery', layers = 1, recipe: Recipe = [[13, 1]]): Adversarial {
  const r = rng(seed)
  const { w, h } = CANVASES[canvas]
  const strokes: Stroke[] = []
  for (let l = 0; l < layers; l++) {
    for (let i = 0; i < 8; i++) {
      const y = ((i + 0.5) * h) / 8
      strokes.push({ well: 0, brush: 3, t: 1, points: [clampPt(canvas, 0, y + r() * 2), clampPt(canvas, w - 1, y + r() * 2)] })
    }
  }
  return { name: `expensive-dump x${layers} ${canvas}`, painting: { canvas, wells: { '0': recipe }, strokes }, sim: 1 }
}

/** A copy of an earlier painting: exact replay (sim 0, refused) or near-duplicate (0.5 first, 0.25 third+). */
export function replayOf(src: Painting, name: string, sim: number): Adversarial {
  return { name: `replay ${name} sim${sim}`, painting: { ...src, strokes: src.strokes.map((s) => ({ ...s })) }, sim }
}

export function adversarialSet(): Adversarial[] {
  return [
    dotSpam(11, 'gallery', 1500, 0),
    dotSpam(12, 'gallery', 1500, 1),
    dotSpam(13, 'postcard', 800, 0),
    dotSpam(14, 'gallery', 600, 2),
    oneStroke(21, 'gallery', [[13, 1]]),
    oneStroke(22, 'study', [[0, 1]]),
    noiseScribble(31, 'gallery', 600, 1),
    noiseScribble(32, 'study', 400, 0),
    noiseScribble(33, 'gallery', 300, 2),
    repeatedMix(41, 'gallery', 1),
    repeatedMix(42, 'study', 3),
    expensiveDump(51, 'gallery', 1),
    expensiveDump(52, 'gallery', 10),
    expensiveDump(53, 'study', 4, [[15, 1]]),
  ]
}

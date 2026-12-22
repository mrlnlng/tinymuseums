import { brushWidth, CANVASES, ERASER_WELL, strokeCu, type CanvasSize } from './canvas.ts'
import { appraisalColor } from './mix.ts'
import { recipeKey, stampsPerCuE6, type Recipe } from './pots.ts'
import { PAINTINGS_PER_TUBE, pigmentOf } from './pigments.ts'
import type { Stroke } from './strokes.ts'

/**
 * Painting analysis (spec 6.1 features, 6.2 Q). price.ts turns the result into the appraisal A0. This file rasterises
 * on its own (replay.ts does not exist yet) and takes colour through the `colourOf` parameter.
 *
 * Colour seam: `colourOf(recipe)` returns a bin id and an OKLab triple (used for the edge, coherence and speckle
 * delta-E tests). The default, `mixedColour`, is the appraiser's mixed colour: appraisalColor(recipe) -> sRGB -> OKLab, binned 8x8x8.
 * Tests may pass their own seam.
 *
 * Choices where the spec is silent (tuned against the fixture corpus):
 *  - Cells are square (canvases are 4:3). A stroke covers every cell whose centre is within
 *    max(brush/2, 0.6 * cell) of its polyline, so any stroke or dot covers at least one cell.
 *  - Unpainted cells are paper: bin 'paper', OKLab (1,0,0). Edge, coherence and speckle tests include paper.
 *  - Vb counts painted bins with >= 8 cells; Dm counts bins with >= 8 visible cells whose recipe is a mix.
 *  - Interesting tile (Cp): >= 2 distinct bins (paper counts) and tile edge density >= 0.05 over its 112 pairs.
 *  - coh = clamp(1 - mean dE adjacent tiles / max(mean dE all tile pairs, COH_FLOOR), 0, 1) over tile means in OKLab. The
 *    floor (0.08) stops tonally compressed art (night scenes) reading as incoherent; random scribble stays below 0.55.
 *  - Speckle: a painted cell is unlike a neighbour when dE > 0.08; unlike ALL in-grid neighbours counts.
 *  - Sd buckets: width index (4) x length class (4: path < 5%, < 15%, < 40%, >= 40% of canvas width) x direction
 *    (4: start-to-end angle mod 180 deg in 45 deg buckets, 0 when start = end). Weight = stroke cu.
 *  - Ms counts strokes that changed the bin of >= 4 cells at the moment they were drawn (paper -> paint counts).
 */
export const GRID_W = 64
export const GRID_H = 48
export const TILE_COLS = 8
export const TILE_ROWS = 6
export const EDGE_DE = 0.08
export const BIN_MIN_CELLS = 8
/** Minimum stroke footprint radius in cells: a dot or hairline covers about one cell, rarely four. */
/** Tile-mean spread below which a picture is tonally compressed (night scenes): the coherence denominator never drops under it. */
export const COH_FLOOR = 0.10
export const REACH = 0.6

export type Lab = readonly [number, number, number]
export interface ColourInfo {
  bin: string
  lab: Lab
}
/** The seam where real mixed colour plugs in. */
export type ColourOf = (recipe: Recipe) => ColourInfo

const PAPER: ColourInfo = { bin: 'paper', lab: [1, 0, 0] }

const toLin = (v: number): number => {
  const c = v / 255
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

/** sRGB (0..255) to OKLab. */
export function rgbToOklab(r: number, g: number, b: number): Lab {
  const lr = toLin(r)
  const lg = toLin(g)
  const lb = toLin(b)
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

/** OKLab 8x8x8 bin: L in 0..1, a and b in -0.3..0.3 (the sRGB gamut sits inside), each clamped. */
export function oklabBin(lab: Lab): string {
  const q = (v: number, lo: number, hi: number): number => clamp(Math.floor(((v - lo) / (hi - lo)) * 8), 0, 7)
  return `${q(lab[0], 0, 1)}.${q(lab[1], -0.3, 0.3)}.${q(lab[2], -0.3, 0.3)}`
}

/** Default colour: the appraiser's own mixed colour (appraisalColor), binned in OKLab 8x8x8. */
export const mixedColour: ColourOf = (recipe) => {
  const [r, g, b] = appraisalColor(recipe)
  const lab = rgbToOklab(r, g, b)
  return { bin: oklabBin(lab), lab }
}

export interface Painting {
  canvas: keyof typeof CANVASES
  /** Well index (as a string key) to the recipe poured into that well. */
  wells: Record<string, Recipe>
  strokes: Stroke[]
}

export interface AnalyzeOptions {
  colourOf?: ColourOf
  /** Final cells in row-major order, with undefined for bare paper. */
  onGrid?: (cells: readonly (Lab | undefined)[]) => void
  /** Similarity factor from the duplicate check (1, 0.5, 0.25, or 0 for an exact replay). */
  sim?: number
}

export interface Features {
  C: number
  Vb: number
  Xa: number
  Dm: number
  e: number
  Cp: number
  coh: number
  sp: number
  Sd: number
  Ms: number
}

export interface Analysis {
  features: Features
  norm: { Cn: number; Vn: number; Xn: number; Dt: number; Nf: number; S: number; Mn: number }
  qRaw: number
  q: number
  /** Q by the literal spec formula, for comparison while tuning. */
  qSpec: number
  mCons: number
  mVis: number
  mEff: number
}

const dE = (a: Lab, b: Lab): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

interface Entry {
  key: string
  recipe: Recipe
  colour: ColourInfo
  spcu: number
  mix: boolean
}

function segDist2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const l2 = dx * dx + dy * dy
  const t = l2 === 0 ? 0 : clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1)
  const x = ax + t * dx - px
  const y = ay + t * dy - py
  return x * x + y * y
}

/**
 * Q per spec 6.1. `literal` follows the spec text exactly (Nf only scales the structure term S). The default is a
 * deviation found by the fixture corpus: with the literal formula, uniform random scribble keeps Q ~ 0.6
 * because Vn, Xn, Sd, Mn and Cn all stay high and Nf can only remove 30% of the weight. This applies Nf to
 * those terms as well: Q_raw = 0.30*S + Nf*(0.15 Vn + 0.15 Xn + 0.15 Sd + 0.15 Mn + 0.10 Cn).
 * Second deviation: a busyness factor Bz = clamp(1 - (e - 0.30)/0.20, 0.3, 1) multiplies Q_raw. Art in the spec
 * examples and in the hand corpus stays at e <= 0.27; random scribble sits at e = 0.4 to 0.6. Both are off with `literal`.
 */
export function qOf(f: Features, sim = 1, literal = false): { qRaw: number; q: number; norm: Analysis['norm'] } {
  const Cn = Math.min(1, f.C / 0.85)
  const Vn = 1 - Math.exp(-f.Vb / 15)
  const Xn = 0.5 * Math.min(1, f.Xa / 0.6) + 0.5 * (1 - Math.exp(-f.Dm / 10))
  const Dt = 1 - Math.exp(-f.e / 0.15)
  const Mn = 1 - Math.exp(-f.Ms / 150)
  const Nf = clamp(0.4 + 2 * f.coh, 0.4, 1) * clamp(1 - 2 * Math.max(0, f.sp - 0.1), 0.3, 1)
  const S = (0.7 * Dt + 0.3 * f.Cp) * Nf
  const rest = 0.15 * Vn + 0.15 * Xn + 0.15 * f.Sd + 0.15 * Mn + 0.1 * Cn
  const Bz = literal ? 1 : clamp(1 - (f.e - 0.3) / 0.2, 0.3, 1)
  const qRaw = (0.3 * S + (literal ? 1 : Nf) * rest) * Bz
  const q = qRaw * Math.min(1, f.C / 0.2) * Math.min(1, f.Ms / 8) * sim
  return { qRaw, q, norm: { Cn, Vn, Xn, Dt, Nf, S, Mn } }
}

/** Four size groups for the diversity score: the four old brushes, or a quarter of the size slider each. */
const sizeClass = (brush: number): number => (brush < 4 ? brush : brush < 14 ? 0 : brush < 26 ? 1 : brush < 46 ? 2 : 3)

export function analyze(p: Painting, opts: AnalyzeOptions = {}): Analysis {
  const colourOf = opts.colourOf ?? mixedColour
  const sim = opts.sim ?? 1
  const canvas: CanvasSize = CANVASES[p.canvas]
  const cw = canvas.w / GRID_W
  const ch = canvas.h / GRID_H
  const cells = GRID_W * GRID_H
  const reach = Math.max(cw, ch) * REACH

  // Replay: grid of entry indices (-1 = paper), per-stroke diff count, consumed paint, diversity buckets.
  const entries: Entry[] = []
  const entryByWell = new Map<number, number>()
  const entryIndex = new Map<string, number>()
  const entryFor = (well: number): number => {
    const known = entryByWell.get(well)
    if (known !== undefined) return known
    const recipe = p.wells[String(well)]
    if (!recipe) throw new Error(`no recipe for well ${well}`)
    const key = recipeKey(recipe)
    let idx = entryIndex.get(key)
    if (idx === undefined) {
      const big = recipe.reduce((s, [, n]) => s + n, 0)
      idx = entries.length
      entries.push({
        key,
        recipe,
        colour: colourOf(recipe),
        spcu: stampsPerCuE6(recipe) / 1e6,
        mix: recipe.filter(([, n]) => n / big >= 0.1).length >= 2,
      })
      entryIndex.set(key, idx)
    }
    entryByWell.set(well, idx)
    return idx
  }

  const grid = new Int32Array(cells).fill(-1)
  const binOf = (idx: number): string => (idx < 0 ? PAPER.bin : entries[idx]!.colour.bin)
  const labOf = (idx: number): Lab => (idx < 0 ? PAPER.lab : entries[idx]!.colour.lab)
  let Ms = 0
  const buckets = new Float64Array(64)
  let bucketTotal = 0

  for (const s of p.strokes) {
    const w = brushWidth(s.brush)
    const erases = s.well === ERASER_WELL
    const idx = erases ? -1 : entryFor(s.well)
    // Thin watercolor lets the paint under it show through, so it only counts where the canvas was bare.
    const thin = s.opacity !== undefined && s.opacity < 50
    const cu = strokeCu(s.points, w)
    const r = Math.max(w / 2, reach)
    const r2 = r * r
    const touched = new Set<number>()
    const pts = s.points
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i]!
      const [bx, by] = i + 1 < pts.length ? pts[i + 1]! : pts[i]!
      if (i + 1 < pts.length || pts.length === 1) {
        const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - r) / cw))
        const x1 = Math.min(GRID_W - 1, Math.floor((Math.max(ax, bx) + r) / cw))
        const y0 = Math.max(0, Math.floor((Math.min(ay, by) - r) / ch))
        const y1 = Math.min(GRID_H - 1, Math.floor((Math.max(ay, by) + r) / ch))
        for (let gy = y0; gy <= y1; gy++) {
          for (let gx = x0; gx <= x1; gx++) {
            if (segDist2((gx + 0.5) * cw, (gy + 0.5) * ch, ax, ay, bx, by) <= r2) touched.add(gy * GRID_W + gx)
          }
        }
      }
    }
    let changed = 0
    const newBin = binOf(idx)
    for (const c of touched) {
      if (thin && grid[c]! >= 0) continue
      if (binOf(grid[c]!) !== newBin) changed++
      grid[c] = idx
    }
    if (erases) continue // rubbing out is not a mark of its own
    if (changed >= 4) Ms++

    // Diversity bucket.
    let len = 0
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1])
    const frac = len / canvas.w
    const lc = frac < 0.05 ? 0 : frac < 0.15 ? 1 : frac < 0.4 ? 2 : 3
    const dx = pts[pts.length - 1]![0] - pts[0]![0]
    const dy = pts[pts.length - 1]![1] - pts[0]![1]
    let dir = 0
    if (dx !== 0 || dy !== 0) {
      const ang = (Math.atan2(dy, dx) + Math.PI) % Math.PI
      dir = Math.floor(ang / (Math.PI / 4) + 0.5) % 4
    }
    buckets[(sizeClass(s.brush) * 4 + lc) * 4 + dir]! += cu
    bucketTotal += cu
  }

  if (opts.onGrid) opts.onGrid(Array.from(grid, (idx) => idx < 0 ? undefined : labOf(idx)))

  // Features from the final grid.
  let painted = 0
  const binCells = new Map<string, number>()
  const mixBinCells = new Map<string, number>()
  let mixCells = 0
  let mVis = 0
  for (let c = 0; c < cells; c++) {
    const idx = grid[c]!
    if (idx < 0) continue
    painted++
    const en = entries[idx]!
    binCells.set(en.colour.bin, (binCells.get(en.colour.bin) ?? 0) + 1)
    if (en.mix) {
      mixCells++
      mixBinCells.set(en.colour.bin, (mixBinCells.get(en.colour.bin) ?? 0) + 1)
    }
    mVis += ((cw * ch) / 2) * en.spcu
  }
  const countBins = (m: Map<string, number>): number => [...m.values()].filter((n) => n >= BIN_MIN_CELLS).length

  // Edges, tile edge counts, speckle.
  const tileEdges = new Float64Array(TILE_COLS * TILE_ROWS)
  let edges = 0
  let pairs = 0
  const tw = GRID_W / TILE_COLS
  const th = GRID_H / TILE_ROWS
  const tileOf = (x: number, y: number): number => Math.floor(y / th) * TILE_COLS + Math.floor(x / tw)
  let speckled = 0
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const i = grid[y * GRID_W + x]!
      const lab = labOf(i)
      let unlikeAll = true
      let any = false
      const visit = (nx: number, ny: number, count: boolean) => {
        if (nx < 0 || ny < 0 || nx >= GRID_W || ny >= GRID_H) return
        const j = grid[ny * GRID_W + nx]!
        const d = dE(lab, labOf(j))
        any = true
        if (d <= EDGE_DE) unlikeAll = false
        if (count) {
          pairs++
          if (d > EDGE_DE) {
            edges++
            if (tileOf(x, y) === tileOf(nx, ny)) tileEdges[tileOf(x, y)]!++
          }
        }
      }
      visit(x + 1, y, true)
      visit(x, y + 1, true)
      visit(x - 1, y, false)
      visit(x, y - 1, false)
      if (i >= 0 && any && unlikeAll) speckled++
    }
  }

  // Tiles: interesting count and OKLab means.
  const inTilePairs = (tw - 1) * th + tw * (th - 1)
  let interesting = 0
  const means: Lab[] = []
  for (let ty = 0; ty < TILE_ROWS; ty++) {
    for (let tx = 0; tx < TILE_COLS; tx++) {
      const bins = new Set<string>()
      let l = 0
      let a = 0
      let b = 0
      for (let y = ty * th; y < (ty + 1) * th; y++) {
        for (let x = tx * tw; x < (tx + 1) * tw; x++) {
          const i = grid[y * GRID_W + x]!
          bins.add(binOf(i))
          const lab = labOf(i)
          l += lab[0]
          a += lab[1]
          b += lab[2]
        }
      }
      const n = tw * th
      means.push([l / n, a / n, b / n])
      if (bins.size >= 2 && tileEdges[ty * TILE_COLS + tx]! / inTilePairs >= 0.05) interesting++
    }
  }
  let adjSum = 0
  let adjN = 0
  let allSum = 0
  let allN = 0
  for (let i = 0; i < means.length; i++) {
    for (let j = i + 1; j < means.length; j++) {
      const d = dE(means[i]!, means[j]!)
      allSum += d
      allN++
      const ix = i % TILE_COLS
      const iy = Math.floor(i / TILE_COLS)
      const jx = j % TILE_COLS
      const jy = Math.floor(j / TILE_COLS)
      if (Math.abs(ix - jx) + Math.abs(iy - jy) === 1) {
        adjSum += d
        adjN++
      }
    }
  }
  const allMean = Math.max(allSum / allN, COH_FLOOR)
  const coh = clamp(1 - adjSum / adjN / allMean, 0, 1)

  let H = 0
  for (const v of buckets) if (v > 0) H -= (v / bucketTotal) * Math.log(v / bucketTotal)

  const features: Features = {
    C: painted / cells,
    Vb: countBins(binCells),
    Xa: painted === 0 ? 0 : mixCells / painted,
    Dm: countBins(mixBinCells),
    e: edges / pairs,
    Cp: interesting / (TILE_COLS * TILE_ROWS),
    coh,
    sp: painted === 0 ? 0 : speckled / painted,
    Sd: bucketTotal === 0 ? 0 : H / Math.log(64),
    Ms,
  }
  const { qRaw, q, norm } = qOf(features, sim)
  const qSpec = qOf(features, sim, true).q

  // Paint cost: each distinct colour in the painting adds price / PAINTINGS_PER_TUBE stamps.
  const pigmentIds = new Set(entries.flatMap((en) => en.recipe.map(([id]) => id)))
  let mCons = 0
  for (const id of pigmentIds) mCons += pigmentOf(id)!.price / PAINTINGS_PER_TUBE
  const mEff = Math.min(mCons, 1.5 * mVis)
  return { features, norm, qRaw, q, qSpec, mCons, mVis, mEff }
}

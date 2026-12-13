import { BRUSH_WIDTHS, CANVASES, strokeCu, type CanvasSize } from './canvas.ts'
import { recipeKey, stampsPerCuE6, type Recipe } from './pots.ts'
import type { Stroke } from './strokes.ts'

/**
 * DRAFT painting analysis (spec 6.1 features, 6.2 Q and A0). Not final: price.ts, replay.ts and the real colour
 * mixing do not exist yet, so this file rasterises on its own and takes colour through the `colourOf` parameter.
 *
 * Colour seam: `colourOf(recipe)` returns a bin id (the OKLab 8x8x8 bin once mixing exists) and an OKLab triple
 * (used for the edge, coherence and speckle delta-E tests). The default, `recipeKeyColour`, treats every distinct
 * reduced recipe key as one bin and gives it a deterministic pseudo OKLab so delta-E between different recipes is
 * usually large. Replace it with the real mixed colour and nothing else in this file changes.
 *
 * Choices where the spec is silent (all marked DRAFT, retune against the fixture corpus):
 *  - Cells are square (canvases are 4:3). A stroke covers every cell whose centre is within
 *    max(brush/2, 0.6 * cell) of its polyline, so any stroke or dot covers at least one cell.
 *  - Unpainted cells are paper: bin 'paper', OKLab (1,0,0). Edge, coherence and speckle tests include paper.
 *  - Vb counts painted bins with >= 8 cells; Dm counts bins with >= 8 visible cells whose recipe is a mix.
 *  - Interesting tile (Cp): >= 2 distinct bins (paper counts) and tile edge density >= 0.05 over its 112 pairs.
 *  - coh = clamp(1 - mean dE adjacent tiles / mean dE all tile pairs, 0, 1) over tile means in OKLab; 1 if all alike.
 *  - Speckle: a painted cell is unlike a neighbour when dE > 0.08; unlike ALL in-grid neighbours counts.
 *  - Sd buckets: width index (4) x length class (4: path < 5%, < 15%, < 40%, >= 40% of canvas width) x direction
 *    (4: start-to-end angle mod 180 deg in 45 deg buckets, 0 when start = end). Weight = stroke cu.
 *  - Ms counts strokes that changed the bin of >= 4 cells at the moment they were drawn (paper -> paint counts).
 *  - Cap = the canvas priceCap; CanvasPrice = canvas price; ArtMax = canvas artMax.
 */
export const GRID_W = 64
export const GRID_H = 48
export const TILE_COLS = 8
export const TILE_ROWS = 6
export const EDGE_DE = 0.08
export const BIN_MIN_CELLS = 8
/** Minimum stroke footprint radius in cells (DRAFT): a dot or hairline covers about one cell, rarely four. */
export const REACH = 0.6

export type Lab = readonly [number, number, number]
export interface ColourInfo {
  bin: string
  lab: Lab
}
/** The seam where real mixed colour plugs in. */
export type ColourOf = (recipe: Recipe) => ColourInfo

const PAPER: ColourInfo = { bin: 'paper', lab: [1, 0, 0] }

function fnv(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0
  return h
}

/** Default colour: one bin per reduced recipe key, pseudo OKLab from a hash of the key. */
export const recipeKeyColour: ColourOf = (recipe) => {
  const key = recipeKey(recipe)
  let h = fnv(key)
  const next = () => {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0
    return h / 4294967296
  }
  return { bin: key, lab: [0.25 + 0.65 * next(), (next() - 0.5) * 0.5, (next() - 0.5) * 0.5] }
}

export interface Painting {
  canvas: keyof typeof CANVASES
  /** Well index (as a string key) to the recipe poured into that well. */
  wells: Record<string, Recipe>
  strokes: Stroke[]
}

export interface AnalyzeOptions {
  colourOf?: ColourOf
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
  a0: number
  costBasis: number
  listable: boolean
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
 * DRAFT deviation found by the fixture corpus: with the literal formula, uniform random scribble keeps Q ~ 0.6
 * because Vn, Xn, Sd, Mn and Cn all stay high and Nf can only remove 30% of the weight. The draft applies Nf to
 * those terms as well: Q_raw = 0.30*S + Nf*(0.15 Vn + 0.15 Xn + 0.15 Sd + 0.15 Mn + 0.10 Cn).
 * Second DRAFT deviation: a busyness factor Bz = clamp(1 - (e - 0.30)/0.20, 0.3, 1) multiplies Q_raw. Art in the spec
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

export function analyze(p: Painting, opts: AnalyzeOptions = {}): Analysis {
  const colourOf = opts.colourOf ?? recipeKeyColour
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
  let mCons = 0
  let Ms = 0
  const buckets = new Float64Array(64)
  let bucketTotal = 0

  for (const s of p.strokes) {
    const w = BRUSH_WIDTHS[s.brush]!
    const idx = entryFor(s.well)
    const cu = strokeCu(s.points, w)
    mCons += cu * entries[idx]!.spcu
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
      if (binOf(grid[c]!) !== newBin) changed++
      grid[c] = idx
    }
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
    buckets[(s.brush * 4 + lc) * 4 + dir]! += cu
    bucketTotal += cu
  }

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
  const allMean = allSum / allN
  const coh = allMean < 1e-9 ? 1 : clamp(1 - adjSum / adjN / allMean, 0, 1)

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

  const mEff = Math.min(mCons, 1.5 * mVis)
  const m = 0.3 + 1.2 * q
  const qc = 0.4 + 2.6 * Math.pow(q, 1.2)
  const a0 = Math.min(canvas.priceCap, Math.round(mEff * m + canvas.price * qc + canvas.artMax * q * q))
  const costBasis = canvas.price + mCons
  return { features, norm, qRaw, q, qSpec, mCons, mVis, mEff, a0, costBasis, listable: q >= 0.12 }
}

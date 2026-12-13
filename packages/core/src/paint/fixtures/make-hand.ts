// Authors the hand-made paintings in fixtures/hand/*.json (run: node packages/core/src/paint/fixtures/make-hand.ts).
// Each painting is composed stroke by stroke from the scene primitives below; the JSON files are the fixtures.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CANVASES } from '../canvas.ts'
import type { Recipe } from '../pots.ts'
import { lcg, type Stroke } from '../strokes.ts'

type Pt = [number, number]
type Tier = 'good' | 'modest'

class Scene {
  strokes: Stroke[] = []
  wells: Record<string, Recipe> = {}
  rnd: () => number
  w: number
  h: number
  canvas: keyof typeof CANVASES
  constructor(canvas: keyof typeof CANVASES, seed: number) {
    this.canvas = canvas
    this.rnd = (() => {
      const g = lcg(seed)
      return () => g() / 4294967296
    })()
    this.w = CANVASES[canvas].w
    this.h = CANVASES[canvas].h
  }
  well(i: number, recipe: Recipe): this {
    this.wells[String(i)] = recipe
    return this
  }
  private clip(p: Pt): Pt {
    return [Math.max(0, Math.min(this.w - 1, Math.round(p[0]))), Math.max(0, Math.min(this.h - 1, Math.round(p[1])))]
  }
  stroke(well: number, brush: number, pts: Pt[]): void {
    this.strokes.push({ well, brush, t: 10, points: pts.slice(0, 512).map((p) => this.clip(p)) })
  }
  /** Boustrophedon-free fill: one horizontal wobbly stroke per row. */
  rows(well: number, brush: number, x0: number, y0: number, x1: number, y1: number, step = 0): void {
    const bw = [3, 6, 12, 24][brush]!
    const st = step || bw * 0.8
    for (let y = y0; y <= y1; y += st) {
      const pts: Pt[] = []
      const n = Math.max(2, Math.ceil((x1 - x0) / 40))
      for (let i = 0; i <= n; i++) pts.push([x0 + ((x1 - x0) * i) / n, y + (this.rnd() - 0.5) * 2])
      this.stroke(well, brush, pts)
    }
  }
  /** Horizontal bands, one well per band, top to bottom. */
  gradient(wells: number[], brush: number, x0: number, y0: number, x1: number, y1: number): void {
    const hh = (y1 - y0) / wells.length
    wells.forEach((wl, i) => this.rows(wl, brush, x0, y0 + i * hh, x1, y0 + (i + 1) * hh - 1))
  }
  ellipse(well: number, brush: number, cx: number, cy: number, rx: number, ry: number): void {
    const bw = [3, 6, 12, 24][brush]!
    for (let y = cy - ry; y <= cy + ry; y += bw * 0.8) {
      const k = Math.sqrt(Math.max(0, 1 - ((y - cy) / ry) ** 2))
      this.stroke(well, brush, [[cx - rx * k, y], [cx + rx * k, y]])
    }
  }
  /** Ridge fill: vertical strokes from a wavy ridge down to the bottom. */
  hills(well: number, brush: number, base: number, amp: number, freq: number, phase: number, bottom: number): void {
    const bw = [3, 6, 12, 24][brush]!
    for (let x = 0; x < this.w; x += bw * 0.8) {
      const y = base + amp * Math.sin(x * freq + phase) + amp * 0.4 * Math.sin(x * freq * 2.3 + phase * 1.7)
      this.stroke(well, brush, [[x, y], [x + 1, (y + bottom) / 2], [x, bottom]])
    }
  }
  dabs(wells: number[], brush: number, n: number, x0: number, y0: number, x1: number, y1: number, maxLen: number): void {
    for (let i = 0; i < n; i++) {
      const x = x0 + this.rnd() * (x1 - x0)
      const y = y0 + this.rnd() * (y1 - y0)
      const a = this.rnd() * Math.PI
      const l = 3 + this.rnd() * maxLen
      this.stroke(wells[Math.floor(this.rnd() * wells.length)]!, brush, [[x, y], [x + Math.cos(a) * l, y + Math.sin(a) * l]])
    }
  }
  line(well: number, brush: number, pts: Pt[]): void {
    this.stroke(well, brush, pts)
  }
  tree(trunk: number, leaf: number[], x: number, y: number, h: number): void {
    this.stroke(trunk, 2, [[x, y], [x + 1, y - h * 0.6]])
    this.ellipse(leaf[0]!, 2, x, y - h * 0.8, h * 0.35, h * 0.3)
    this.dabs(leaf, 1, 14, x - h * 0.35, y - h * 1.1, x + h * 0.35, y - h * 0.5, h * 0.2)
  }
  json(tier: Tier): string {
    return JSON.stringify({ tier, canvas: this.canvas, wells: this.wells, strokes: this.strokes }) + '\n'
  }
}

const R = (...e: [number, number][]): Recipe => e

type Maker = { name: string; tier: Tier; canvas: keyof typeof CANVASES; seed: number; draw: (s: Scene) => void }

const skyWells = (s: Scene, base = 0): void => {
  s.well(base, R([2, 2], [3, 3])).well(base + 1, R([2, 1], [3, 1])).well(base + 2, R([2, 3], [3, 1])).well(base + 3, R([2, 1]))
}

const makers: Maker[] = [
  { name: 'sunset-sea', tier: 'good', canvas: 'gallery', seed: 1, draw: (s) => {
    s.well(0, R([11, 1], [0, 1])).well(1, R([1, 1], [11, 1])).well(2, R([8, 1], [12, 1])).well(3, R([12, 2], [4, 1])).well(4, R([7, 2], [2, 1])).well(5, R([7, 1], [4, 1])).well(6, R([0, 1], [3, 1])).well(7, R([13, 1], [7, 1])).well(8, R([8, 1], [3, 1]))
    s.gradient([6, 0, 1, 2, 3], 3, 0, 0, 319, 130)
    s.ellipse(0, 2, 220, 125, 28, 22)
    s.gradient([4, 5, 7, 5], 2, 0, 130, 319, 239)
    s.dabs([6, 0, 1], 1, 40, 150, 135, 290, 235, 30)
    s.dabs([3, 7, 4], 1, 50, 0, 140, 319, 239, 40)
    s.dabs([1, 8, 3], 1, 40, 0, 0, 319, 120, 50)
  } },
  { name: 'forest', tier: 'good', canvas: 'gallery', seed: 2, draw: (s) => {
    s.well(0, R([2, 1], [3, 2])).well(1, R([9, 1], [0, 1])).well(2, R([9, 2], [4, 1])).well(3, R([0, 2], [9, 1])).well(4, R([6, 1])).well(5, R([5, 1], [6, 1])).well(6, R([9, 1], [6, 1])).well(7, R([16, 1], [9, 1]))
    s.rows(0, 3, 0, 0, 319, 100)
    s.hills(1, 3, 110, 20, 0.02, 0, 239)
    s.hills(6, 3, 150, 18, 0.03, 2, 239)
    for (let i = 0; i < 9; i++) s.tree(4, [2, 3, 7], 20 + i * 36 + s.rnd() * 10, 200 + s.rnd() * 30, 70 + s.rnd() * 30)
    s.dabs([1, 3, 7, 2], 1, 80, 0, 90, 319, 239, 25)
    s.rows(5, 2, 0, 220, 319, 239)
  } },
  { name: 'mountains', tier: 'good', canvas: 'study', seed: 3, draw: (s) => {
    skyWells(s)
    s.well(4, R([7, 1], [3, 2])).well(5, R([7, 1], [3, 1])).well(6, R([7, 2], [4, 1])).well(7, R([3, 1])).well(8, R([9, 1], [6, 1]))
    s.gradient([0, 1, 2], 3, 0, 0, 239, 90)
    s.hills(4, 3, 80, 25, 0.035, 0.5, 179)
    s.hills(5, 3, 105, 22, 0.05, 2.5, 179)
    s.hills(6, 2, 130, 15, 0.07, 4, 179)
    s.dabs([7], 1, 25, 0, 50, 239, 100, 16)
    s.rows(8, 2, 0, 150, 239, 179)
    s.dabs([5, 6, 7], 1, 40, 0, 90, 239, 179, 20)
  } },
  { name: 'night-village', tier: 'good', canvas: 'gallery', seed: 4, draw: (s) => {
    s.well(0, R([7, 2], [4, 1])).well(1, R([7, 1], [4, 1])).well(2, R([12, 1], [4, 2])).well(3, R([0, 1], [3, 1])).well(4, R([4, 1])).well(5, R([6, 1], [4, 1])).well(6, R([11, 1], [0, 1])).well(7, R([5, 1]))
    s.gradient([0, 1, 2], 3, 0, 0, 319, 150)
    s.ellipse(3, 2, 250, 50, 18, 18)
    s.dabs([3, 6], 0, 40, 0, 0, 319, 120, 3)
    s.hills(4, 3, 170, 12, 0.03, 1, 239)
    for (let i = 0; i < 6; i++) {
      const x = 15 + i * 50
      const y = 190 + s.rnd() * 20
      s.rows(5, 2, x, y - 36, x + 34, y)
      s.line(4, 2, [[x - 4, y - 36], [x + 17, y - 56], [x + 38, y - 36]])
      s.rows(6, 1, x + 12, y - 22, x + 22, y - 12, 5)
    }
    s.dabs([2, 7, 4], 1, 40, 0, 150, 319, 239, 22)
  } },
  { name: 'flower-field', tier: 'good', canvas: 'study', seed: 5, draw: (s) => {
    skyWells(s)
    s.well(4, R([9, 1], [0, 2])).well(5, R([0, 1], [9, 1])).well(6, R([1, 1])).well(7, R([8, 1], [3, 1])).well(8, R([12, 1])).well(9, R([11, 1])).well(10, R([0, 1]))
    s.gradient([0, 1, 2], 3, 0, 0, 239, 75)
    s.hills(4, 3, 85, 8, 0.04, 0, 179)
    s.rows(5, 2, 0, 130, 239, 179)
    for (const [wl, n] of [[6, 30], [7, 30], [8, 25], [9, 25], [10, 25]] as const) {
      for (let i = 0; i < n; i++) {
        const x = s.rnd() * 235
        const y = 100 + s.rnd() * 75
        s.line(4, 0, [[x, y + 10], [x + 1, y]])
        s.ellipse(wl, 0, x, y, 4, 3)
      }
    }
  } },
  { name: 'desert', tier: 'good', canvas: 'study', seed: 6, draw: (s) => {
    s.well(0, R([2, 1], [3, 1])).well(1, R([0, 1], [3, 2])).well(2, R([5, 1], [3, 1])).well(3, R([5, 2], [11, 1])).well(4, R([6, 1], [5, 1])).well(5, R([1, 1], [5, 3])).well(6, R([0, 1]))
    s.gradient([0, 1], 3, 0, 0, 239, 80)
    s.ellipse(6, 2, 170, 55, 14, 14)
    s.hills(2, 3, 95, 12, 0.03, 1, 179)
    s.hills(3, 3, 125, 14, 0.04, 3, 179)
    s.hills(5, 2, 155, 8, 0.06, 5, 179)
    s.dabs([4, 3, 2], 1, 30, 0, 100, 239, 179, 30)
    s.line(4, 1, [[200, 140], [200, 110]])
    s.line(4, 1, [[190, 125], [190, 115]])
    s.line(4, 1, [[210, 122], [210, 112]])
  } },
  { name: 'skyline', tier: 'good', canvas: 'gallery', seed: 7, draw: (s) => {
    s.well(0, R([2, 1], [3, 1])).well(1, R([11, 1], [3, 2])).well(2, R([4, 1], [3, 2])).well(3, R([4, 1], [3, 1])).well(4, R([7, 1], [4, 1])).well(5, R([0, 1], [3, 1])).well(6, R([1, 1], [5, 1])).well(7, R([4, 1]))
    s.gradient([0, 1], 3, 0, 0, 319, 140)
    for (let i = 0; i < 12; i++) {
      const x = i * 27
      const t = 60 + s.rnd() * 110
      s.rows([2, 3, 4, 6][i % 4]!, 2, x, t, x + 25, 200)
      for (let k = 0; k < 8; k++) s.rows(5, 0, x + 3 + (k % 3) * 7, t + 8 + Math.floor(k / 3) * 14, x + 7 + (k % 3) * 7, t + 12 + Math.floor(k / 3) * 14, 3)
    }
    s.rows(7, 3, 0, 200, 319, 239)
    s.dabs([5, 6], 1, 20, 0, 205, 319, 235, 20)
  } },
  { name: 'pond-lilies', tier: 'good', canvas: 'gallery', seed: 8, draw: (s) => {
    s.well(0, R([9, 1], [2, 2])).well(1, R([10, 1], [9, 1])).well(2, R([9, 2], [4, 1])).well(3, R([9, 1], [0, 1])).well(4, R([8, 1], [3, 2])).well(5, R([3, 1])).well(6, R([7, 1], [9, 1])).well(7, R([16, 1], [3, 1]))
    s.gradient([2, 0, 1, 6], 3, 0, 0, 319, 239)
    for (let i = 0; i < 14; i++) {
      const x = 20 + s.rnd() * 280
      const y = 20 + s.rnd() * 200
      s.ellipse(3, 1, x, y, 18, 8)
      s.dabs([4, 5], 1, 3, x - 5, y - 8, x + 5, y - 2, 8)
    }
    s.dabs([2, 7, 5], 1, 70, 0, 0, 319, 239, 30)
  } },
  { name: 'autumn-tree', tier: 'good', canvas: 'study', seed: 9, draw: (s) => {
    skyWells(s)
    s.well(4, R([11, 1])).well(5, R([1, 1], [11, 1])).well(6, R([5, 1])).well(7, R([6, 1])).well(8, R([0, 1], [5, 1])).well(9, R([9, 1], [6, 1]))
    s.gradient([0, 1, 0], 3, 0, 0, 239, 150)
    s.rows(9, 3, 0, 150, 239, 179)
    s.line(7, 3, [[120, 160], [118, 120], [125, 90]])
    s.line(7, 2, [[120, 120], [95, 95]])
    s.line(7, 2, [[122, 105], [150, 80]])
    for (const wl of [4, 5, 6, 8]) s.dabs([wl], 2, 30, 70, 30, 175, 110, 22)
    s.dabs([4, 5, 8, 6], 1, 60, 80, 120, 170, 175, 15)
  } },
  { name: 'rainbow', tier: 'good', canvas: 'study', seed: 10, draw: (s) => {
    s.well(0, R([2, 1], [3, 2])).well(1, R([1, 1])).well(2, R([11, 1])).well(3, R([0, 1])).well(4, R([9, 1])).well(5, R([7, 1])).well(6, R([12, 1])).well(7, R([9, 1], [0, 1])).well(8, R([3, 1]))
    s.gradient([0], 3, 0, 0, 239, 179)
    ;[1, 2, 3, 4, 5, 6].forEach((wl, i) => {
      const r = 95 - i * 11
      const pts: Pt[] = []
      for (let k = 0; k <= 24; k++) {
        const a = Math.PI + (Math.PI * k) / 24
        pts.push([120 + r * Math.cos(a), 150 + r * Math.sin(a)])
      }
      s.line(wl, 3, pts)
    })
    s.hills(7, 3, 160, 6, 0.05, 1, 179)
    s.dabs([8], 2, 14, 10, 20, 230, 100, 30)
  } },
  { name: 'blocks', tier: 'good', canvas: 'gallery', seed: 11, draw: (s) => {
    s.well(0, R([1, 1])).well(1, R([7, 1])).well(2, R([0, 1])).well(3, R([3, 1])).well(4, R([4, 1])).well(5, R([8, 1], [3, 1])).well(6, R([9, 1], [7, 1])).well(7, R([11, 1], [1, 1]))
    s.rows(3, 3, 0, 0, 319, 239)
    s.rows(0, 3, 10, 10, 150, 110)
    s.rows(1, 3, 160, 10, 310, 70)
    s.rows(2, 3, 160, 80, 230, 150)
    s.rows(5, 3, 240, 80, 310, 150)
    s.rows(6, 2, 10, 120, 100, 230)
    s.rows(7, 2, 110, 160, 230, 230)
    s.rows(4, 1, 240, 160, 310, 230, 8)
    for (const [x0, y0, x1, y1] of [[8, 8, 152, 112], [158, 8, 312, 72], [8, 118, 102, 232], [108, 158, 232, 232]] as const) {
      s.line(4, 1, [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]])
    }
    s.dabs([4, 3], 0, 30, 0, 0, 319, 239, 25)
  } },
  { name: 'stripes-study', tier: 'good', canvas: 'study', seed: 12, draw: (s) => {
    s.well(0, R([7, 1], [3, 1])).well(1, R([7, 1])).well(2, R([8, 1], [3, 1])).well(3, R([8, 1])).well(4, R([12, 1], [3, 1])).well(5, R([3, 1])).well(6, R([4, 1], [3, 3])).well(7, R([10, 1], [7, 1]))
    for (let i = 0; i < 8; i++) s.rows(i, 3, i * 30, 0, i * 30 + 29, 179)
    s.dabs([5, 6], 1, 40, 0, 0, 239, 179, 40)
    s.line(6, 1, [[10, 20], [100, 60], [200, 30]])
    s.line(5, 1, [[10, 140], [110, 100], [230, 150]])
  } },
  { name: 'waves', tier: 'good', canvas: 'gallery', seed: 13, draw: (s) => {
    s.well(0, R([2, 1], [3, 3])).well(1, R([10, 1], [3, 1])).well(2, R([10, 1])).well(3, R([7, 1], [10, 1])).well(4, R([7, 1])).well(5, R([3, 1])).well(6, R([5, 1], [3, 2]))
    s.gradient([0, 1], 3, 0, 0, 319, 70)
    for (let i = 0; i < 6; i++) {
      const y0 = 70 + i * 28
      const wl = [1, 2, 3, 2, 3, 4][i]!
      s.rows(wl, 3, 0, y0, 319, y0 + 27)
      const pts: Pt[] = []
      for (let x = 0; x <= 319; x += 16) pts.push([x, y0 + 4 * Math.sin(x * 0.08 + i)])
      s.line(5, 1, pts)
    }
    s.dabs([5, 1], 1, 50, 0, 70, 319, 239, 30)
    s.hills(6, 2, 215, 5, 0.04, 0, 239)
  } },
  { name: 'still-life', tier: 'good', canvas: 'gallery', seed: 14, draw: (s) => {
    s.well(0, R([5, 1], [3, 2])).well(1, R([5, 1], [6, 1])).well(2, R([1, 1], [0, 1])).well(3, R([1, 2], [4, 1])).well(4, R([0, 2], [9, 1])).well(5, R([7, 1], [3, 1])).well(6, R([7, 2], [4, 1])).well(7, R([6, 1], [4, 1]))
    s.rows(0, 3, 0, 0, 319, 150)
    s.rows(1, 3, 0, 150, 319, 239)
    s.ellipse(2, 2, 90, 150, 38, 34)
    s.ellipse(3, 1, 80, 140, 12, 12)
    s.ellipse(4, 2, 170, 165, 30, 24)
    s.rows(5, 2, 220, 90, 275, 190)
    s.rows(6, 1, 252, 90, 275, 190, 6)
    s.line(7, 1, [[90, 118], [96, 100]])
    s.dabs([7, 6], 1, 20, 0, 190, 319, 239, 30)
    s.dabs([2, 3, 4, 5], 0, 30, 40, 100, 280, 200, 10)
  } },
  { name: 'snowy-hills', tier: 'good', canvas: 'study', seed: 15, draw: (s) => {
    s.well(0, R([2, 1], [3, 3])).well(1, R([2, 1], [3, 1])).well(2, R([3, 1])).well(3, R([7, 1], [3, 3])).well(4, R([6, 1], [4, 1])).well(5, R([9, 1], [4, 1])).well(6, R([3, 3], [2, 1]))
    s.gradient([1, 0], 3, 0, 0, 239, 80)
    s.hills(3, 3, 80, 14, 0.03, 0, 179)
    s.hills(2, 3, 115, 12, 0.05, 2, 179)
    s.hills(6, 3, 145, 6, 0.06, 4, 179)
    for (let i = 0; i < 7; i++) {
      const x = 15 + i * 33
      const y = 120 + s.rnd() * 30
      s.line(4, 1, [[x, y], [x, y - 12]])
      s.line(5, 2, [[x - 8, y - 6], [x, y - 28], [x + 8, y - 6]])
    }
    s.dabs([2, 6], 0, 60, 0, 0, 239, 179, 5)
  } },
  { name: 'sunrise-card', tier: 'good', canvas: 'postcard', seed: 16, draw: (s) => {
    s.well(0, R([7, 1], [3, 2])).well(1, R([8, 1], [3, 1])).well(2, R([11, 1], [0, 1])).well(3, R([0, 1])).well(4, R([4, 1], [7, 1])).well(5, R([9, 1], [4, 1]))
    s.gradient([0, 1, 2], 2, 0, 0, 159, 70)
    s.ellipse(3, 2, 80, 70, 16, 14)
    s.hills(4, 2, 80, 10, 0.05, 1, 119)
    s.hills(5, 2, 100, 6, 0.08, 3, 119)
    s.dabs([1, 2, 3], 1, 20, 0, 0, 159, 65, 20)
  } },
  { name: 'garden-heritage', tier: 'good', canvas: 'gallery', seed: 17, draw: (s) => {
    s.well(0, R([2, 1], [3, 2])).well(1, R([9, 1], [0, 1])).well(2, R([16, 1], [9, 1])).well(3, R([14, 1])).well(4, R([15, 1], [3, 1])).well(5, R([13, 1], [3, 1])).well(6, R([9, 2], [4, 1])).well(7, R([3, 1], [0, 1]))
    s.rows(0, 3, 0, 0, 319, 90)
    s.hills(1, 3, 100, 10, 0.03, 0, 239)
    s.hills(6, 3, 140, 8, 0.05, 2, 239)
    s.rows(2, 2, 0, 190, 319, 239)
    for (let i = 0; i < 40; i++) {
      const x = 8 + s.rnd() * 304
      const y = 130 + s.rnd() * 95
      s.line(6, 0, [[x, y + 14], [x + 1, y]])
      s.ellipse([3, 4, 5, 7][i % 4]!, 1, x, y, 6, 5)
    }
    s.dabs([1, 2], 1, 40, 0, 100, 319, 239, 25)
  } },
  { name: 'harbor', tier: 'good', canvas: 'gallery', seed: 18, draw: (s) => {
    s.well(0, R([2, 1], [3, 2])).well(1, R([10, 1], [3, 1])).well(2, R([7, 1], [10, 1])).well(3, R([6, 1], [3, 1])).well(4, R([3, 1])).well(5, R([1, 1])).well(6, R([4, 1])).well(7, R([6, 1]))
    s.gradient([0, 1], 3, 0, 0, 319, 110)
    s.gradient([1, 2, 2], 3, 0, 110, 319, 239)
    for (let i = 0; i < 3; i++) {
      const x = 40 + i * 100
      s.line(3, 2, [[x - 30, 170], [x - 20, 190], [x + 30, 190], [x + 40, 170], [x - 30, 170]])
      s.line(7, 1, [[x + 5, 170], [x + 5, 90]])
      s.line(4, 1, [[x + 8, 160], [x + 8, 100], [x + 36, 160]])
      s.ellipse(5, 1, x - 8, 178, 10, 3)
    }
    s.dabs([4, 1, 3], 1, 60, 0, 190, 319, 239, 30)
  } },
  { name: 'moon-card', tier: 'modest', canvas: 'postcard', seed: 19, draw: (s) => {
    s.well(0, R([7, 2], [4, 1])).well(1, R([3, 1])).well(2, R([4, 1]))
    s.rows(0, 2, 0, 0, 159, 119)
    s.ellipse(1, 2, 110, 35, 14, 14)
    s.hills(2, 2, 100, 8, 0.05, 0, 119)
  } },
  { name: 'three-strokes', tier: 'modest', canvas: 'postcard', seed: 20, draw: (s) => {
    s.well(0, R([2, 1]))
    s.line(0, 3, [[10, 20], [150, 22]])
    s.line(0, 3, [[10, 60], [150, 58]])
    s.line(0, 3, [[10, 100], [150, 104]])
  } },
  { name: 'two-hills', tier: 'modest', canvas: 'postcard', seed: 21, draw: (s) => {
    s.well(0, R([2, 1], [3, 2])).well(1, R([9, 1])).well(2, R([0, 1], [9, 1]))
    s.rows(0, 2, 0, 0, 159, 60)
    s.hills(1, 2, 65, 10, 0.04, 0, 119)
    s.hills(2, 2, 90, 6, 0.06, 2, 119)
  } },
  { name: 'meadow-card', tier: 'modest', canvas: 'postcard', seed: 22, draw: (s) => {
    s.well(0, R([2, 1], [3, 1])).well(1, R([9, 1], [0, 1])).well(2, R([1, 1])).well(3, R([0, 1]))
    s.rows(0, 2, 0, 0, 159, 55)
    s.rows(1, 2, 0, 55, 159, 119)
    s.dabs([2, 3], 1, 18, 0, 60, 159, 119, 6)
  } },
  { name: 'big-wash', tier: 'modest', canvas: 'study', seed: 23, draw: (s) => {
    s.well(0, R([2, 1], [3, 1])).well(1, R([7, 1], [3, 1])).well(2, R([3, 1])).well(3, R([8, 1], [3, 2]))
    s.rows(0, 3, 0, 0, 239, 90)
    s.rows(1, 3, 0, 90, 239, 179)
    s.rows(3, 3, 30, 30, 200, 150, 36)
    s.line(2, 3, [[0, 90], [239, 100]])
  } },
  { name: 'ink-sketch', tier: 'modest', canvas: 'study', seed: 24, draw: (s) => {
    s.well(0, R([4, 1])).well(1, R([6, 1], [3, 1]))
    for (let i = 0; i < 16; i++) {
      const x = 15 + i * 14
      s.line(0, 0, [[x, 150], [x + (s.rnd() - 0.5) * 6, 90 + s.rnd() * 30], [x + (s.rnd() - 0.5) * 10, 60 + s.rnd() * 20]])
    }
    s.line(1, 1, [[0, 150], [120, 154], [239, 150]])
  } },
]

const dir = join(dirname(fileURLToPath(import.meta.url)), 'hand')
mkdirSync(dir, { recursive: true })
for (const m of makers) {
  const s = new Scene(m.canvas, m.seed)
  m.draw(s)
  writeFileSync(join(dir, `${m.name}.json`), s.json(m.tier))
}

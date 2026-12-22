import { BRUSH_WIDTHS, brushWidth, ERASER_WELL } from './canvas.ts'
import { mixColor, type Rgb8 } from './mix.ts'
import type { Recipe } from './pots.ts'
import type { Point } from './canvas.ts'
import type { Stroke } from './strokes.ts'

/**
 * Replays strokes into an RGBA buffer at canvas resolution (spec 4): white paper, round opaque dabs with a one-pixel
 * soft edge, stamped along each stroke every 0.35 * width. Deterministic: only + - * / sqrt in doubles, strokes in
 * order, pixels in raster order, every blend rounded to a byte.
 *
 * That is how strokes of the four old brushes stay. A stroke of the size slider's brushes is a smooth line instead: each
 * pixel takes the strongest cover any part of the stroke gives it, times the opacity, over what was there before the
 * stroke. So a watered-down stroke that crosses itself does not darken. The eraser paints bare canvas.
 */
export const DAB_SPACING = 0.35

const PAPER: Rgb8 = [255, 255, 255]

export interface ColouredStroke {
  stroke: Stroke
  rgb: Rgb8
}

function dab(buf: Uint8Array, w: number, h: number, cx: number, cy: number, width: number, rgb: Rgb8): void {
  const r = width / 2
  const x0 = Math.max(0, Math.floor(cx - r - 1))
  const x1 = Math.min(w - 1, Math.ceil(cx + r + 1))
  const y0 = Math.max(0, Math.floor(cy - r - 1))
  const y1 = Math.min(h - 1, Math.ceil(cy + r + 1))
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx
      const dy = y + 0.5 - cy
      const a = Math.min(1, Math.max(0, r + 0.5 - Math.sqrt(dx * dx + dy * dy)))
      if (a === 0) continue
      const i = (y * w + x) * 4
      for (let c = 0; c < 3; c++) buf[i + c] = Math.round(buf[i + c]! + (rgb[c]! - buf[i + c]!) * a)
    }
  }
}

function line(buf: Uint8Array, w: number, h: number, pts: readonly Point[], width: number, rgb: Rgb8, opacity: number): void {
  const reach = width / 2 + 0.5
  const base = buf.slice()
  const cover = new Float32Array(w * h)
  for (let i = pts.length > 1 ? 1 : 0; i < pts.length; i++) {
    const [ax, ay] = pts[Math.max(0, i - 1)]!
    const [bx, by] = pts[i]!
    const vx = bx - ax
    const vy = by - ay
    const len2 = vx * vx + vy * vy
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - reach))
    const x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx) + reach))
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - reach))
    const y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by) + reach))
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const k = y * w + x
        if (cover[k] === 1) continue
        const px = x + 0.5 - ax
        const py = y + 0.5 - ay
        const f = len2 === 0 ? 0 : Math.min(1, Math.max(0, (px * vx + py * vy) / len2))
        const dx = px - vx * f
        const dy = py - vy * f
        const a = Math.min(1, reach - Math.sqrt(dx * dx + dy * dy))
        if (a <= cover[k]!) continue
        cover[k] = a
        for (let c = 0; c < 3; c++) buf[k * 4 + c] = Math.round(base[k * 4 + c]! + (rgb[c]! - base[k * 4 + c]!) * a * opacity)
      }
    }
  }
}

export function replayStrokes(w: number, h: number, items: readonly ColouredStroke[]): Uint8Array {
  const buf = new Uint8Array(w * h * 4).fill(255)
  for (const { stroke, rgb } of items) {
    const width = brushWidth(stroke.brush)
    if (stroke.opacity !== undefined || stroke.brush >= BRUSH_WIDTHS.length) {
      line(buf, w, h, stroke.points, width, rgb, (stroke.opacity ?? 100) / 100)
      continue
    }
    const step = DAB_SPACING * width
    const pts = stroke.points
    let [px, py] = pts[0]!
    dab(buf, w, h, px, py, width, rgb)
    let carry = 0
    for (let i = 1; i < pts.length; i++) {
      const [qx, qy] = pts[i]!
      const len = Math.sqrt((qx - px) * (qx - px) + (qy - py) * (qy - py))
      let d = step - carry
      while (d <= len) {
        const f = d / len
        dab(buf, w, h, px + (qx - px) * f, py + (qy - py) * f, width, rgb)
        d += step
      }
      carry = len - (d - step)
      px = qx
      py = qy
    }
  }
  return buf
}

/** Strokes of one or more batches in order, each coloured from its batch's recipe snapshot for its well. */
export function replayBatches(
  w: number,
  h: number,
  batches: readonly { strokes: readonly Stroke[]; recipes: Record<string, Recipe> }[],
): Uint8Array {
  const items: ColouredStroke[] = []
  for (const b of batches) {
    for (const stroke of b.strokes) {
      if (stroke.well === ERASER_WELL) {
        items.push({ stroke, rgb: PAPER })
        continue
      }
      const recipe = b.recipes[String(stroke.well)]
      if (recipe && recipe.length > 0) items.push({ stroke, rgb: mixColor(recipe) })
    }
  }
  return replayStrokes(w, h, items)
}

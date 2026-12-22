import { ERASER_WELL, MAX_BRUSH, WELL_COUNT, type Point } from './canvas.ts'

/**
 * Stroke codec (spec 4). Integer-only; the Lua mirror must produce and accept identical bytes.
 *
 * Stroke record: { well u8 (0-119, or 127 for the eraser), brush u8 (0-80, see brushWidth), opacity (1-99 percent, only on
 * watered-down paint), t u16 (deciseconds since the previous
 * stroke, capped at 65535), points[] (1-512, integer px) }.
 *
 * Byte layout of one stroke:
 *   well(1, +128 when an opacity follows) brush(1) t_lo(1) t_hi(1) [opacity(1)]  n varint  then n points, each  zigzag(dx) varint, zigzag(dy) varint
 *   where dx, dy are deltas from the previous point (the first point is a delta from (0,0)).
 * A painting is  varint(stroke count)  followed by that many strokes, and nothing after them.
 *
 * Varint: little-endian base-128, 7 bits per byte, high bit = more. Canonical only (no padding zero bytes) and
 * at most 3 bytes (value < 2^21): a u16 delta zigzags to <= 131070. Zigzag: d >= 0 -> 2d, d < 0 -> -2d - 1.
 *
 * Failures throw Error(code); codes: too_many_points, too_many_strokes, too_large, bad_varint, truncated,
 * out_of_bounds, bad_stroke, trailing.
 */
export interface Stroke {
  well: number
  brush: number
  /** Percent, 1-99. Missing means full-strength paint. */
  opacity?: number
  t: number
  points: Point[]
}

export interface Bounds {
  w: number
  h: number
}

export const MAX_POINTS = 512
export const MAX_STROKES = 3000
export const MAX_BYTES = 256 * 1024
export const T_MAX = 65535
/** Bounds when no canvas is given: the whole u16 range. */
export const U16_BOUNDS: Bounds = { w: 65536, h: 65536 }

/** Tiny 32-bit LCG (Numerical Recipes constants) so Lua can replay the same sequence. Returns the next state. */
export function lcg(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state
  }
}

export const toHex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')

export function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

const fail = (code: string): never => {
  throw new Error(code)
}

const isInt = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi

function putVarint(out: number[], n: number): void {
  while (n >= 128) {
    out.push((n % 128) + 128)
    n = Math.floor(n / 128)
  }
  out.push(n)
}

function readVarint(bytes: Uint8Array, pos: number): [number, number] {
  let value = 0
  let mul = 1
  for (let i = 0; i < 3; i++) {
    if (pos >= bytes.length) return fail('bad_varint')
    const b = bytes[pos++]!
    value += (b % 128) * mul
    if (b < 128) {
      if (i > 0 && b === 0) return fail('bad_varint')
      return [value, pos]
    }
    mul *= 128
  }
  return fail('bad_varint')
}

const zigzag = (d: number): number => (d >= 0 ? 2 * d : -2 * d - 1)
const unzigzag = (z: number): number => (z % 2 === 0 ? z / 2 : -(z + 1) / 2)

const validWell = (well: number): boolean => well < WELL_COUNT || well === ERASER_WELL

function writeStroke(out: number[], s: Stroke, bounds: Bounds): void {
  if (!isInt(s.well, 0, ERASER_WELL) || !validWell(s.well) || !isInt(s.brush, 0, MAX_BRUSH) || !isInt(s.t, 0, T_MAX)) {
    fail('bad_stroke')
  }
  const watered = s.opacity !== undefined
  if (watered && (s.well === ERASER_WELL || !isInt(s.opacity, 1, 99))) fail('bad_stroke')
  if (!Array.isArray(s.points) || s.points.length === 0) fail('bad_stroke')
  if (s.points.length > MAX_POINTS) fail('too_many_points')
  out.push(s.well + (watered ? 128 : 0), s.brush, s.t % 256, Math.floor(s.t / 256))
  if (watered) out.push(s.opacity!)
  putVarint(out, s.points.length)
  let px = 0
  let py = 0
  for (const p of s.points) {
    const [x, y] = p
    if (!isInt(x, 0, bounds.w - 1) || !isInt(y, 0, bounds.h - 1)) fail('out_of_bounds')
    putVarint(out, zigzag(x - px))
    putVarint(out, zigzag(y - py))
    px = x
    py = y
  }
}

function readStroke(bytes: Uint8Array, start: number, bounds: Bounds): [Stroke, number] {
  if (start + 4 > bytes.length) fail('truncated')
  const watered = bytes[start]! >= 128
  const well = bytes[start]! % 128
  const brush = bytes[start + 1]!
  const t = bytes[start + 2]! + 256 * bytes[start + 3]!
  if (!validWell(well) || brush > MAX_BRUSH) fail('bad_stroke')
  const opacity = watered ? bytes[start + 4] : undefined
  if (watered && (well === ERASER_WELL || !isInt(opacity, 1, 99))) fail('bad_stroke')
  let [n, pos] = readVarint(bytes, start + (watered ? 5 : 4))
  if (n === 0) fail('bad_stroke')
  if (n > MAX_POINTS) fail('too_many_points')
  const points: Point[] = []
  let x = 0
  let y = 0
  for (let i = 0; i < n; i++) {
    let z: number
    ;[z, pos] = readVarint(bytes, pos)
    x += unzigzag(z)
    ;[z, pos] = readVarint(bytes, pos)
    y += unzigzag(z)
    if (x < 0 || x >= bounds.w || y < 0 || y >= bounds.h) fail('out_of_bounds')
    points.push([x, y])
  }
  return [opacity === undefined ? { well, brush, t, points } : { well, brush, opacity, t, points }, pos]
}

export function encodeStroke(s: Stroke, bounds: Bounds = U16_BOUNDS): Uint8Array {
  const out: number[] = []
  writeStroke(out, s, bounds)
  return Uint8Array.from(out)
}

export function decodeStroke(bytes: Uint8Array, bounds: Bounds = U16_BOUNDS): Stroke {
  const [s, pos] = readStroke(bytes, 0, bounds)
  if (pos !== bytes.length) fail('trailing')
  return s
}

export function encodeStrokes(strokes: readonly Stroke[], bounds: Bounds = U16_BOUNDS): Uint8Array {
  if (strokes.length > MAX_STROKES) fail('too_many_strokes')
  const out: number[] = []
  putVarint(out, strokes.length)
  for (const s of strokes) {
    writeStroke(out, s, bounds)
    if (out.length > MAX_BYTES) fail('too_large')
  }
  return Uint8Array.from(out)
}

export function decodeStrokes(bytes: Uint8Array, bounds: Bounds = U16_BOUNDS): Stroke[] {
  if (bytes.length > MAX_BYTES) fail('too_large')
  let [count, pos] = readVarint(bytes, 0)
  if (count > MAX_STROKES) fail('too_many_strokes')
  const strokes: Stroke[] = []
  for (let i = 0; i < count; i++) {
    let s: Stroke
    ;[s, pos] = readStroke(bytes, pos, bounds)
    strokes.push(s)
  }
  if (pos !== bytes.length) fail('trailing')
  return strokes
}

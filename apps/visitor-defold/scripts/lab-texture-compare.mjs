// Pixel-parity report for scripts/lab-texture-profiles.mjs screenshots.
//   node scripts/lab-texture-compare.mjs <baseline-dir> <candidate-dir> [baseline-repeat-dir]
// For every <place>-<viewport>.png in both: report mean / p95 / p99 / max channel difference, split
// by flat (gradient) and edge (text and line art) pixels, and write an amplified diff PNG. When a
// second baseline run is given, only pixels that are stable between the two baseline runs are
// counted, so idle animation does not masquerade as a compression artifact.
// Reusable lab helper; delete its output, keep the script.
import { readdir, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'

const aDir = process.argv[2]
const bDir = process.argv[3]
const a2Dir = process.argv[4]
if (!aDir || !bDir) {
  console.error('usage: node scripts/lab-texture-compare.mjs <baseline-dir> <candidate-dir> [baseline-repeat-dir]')
  process.exit(2)
}
const out = join(bDir, 'diff')
await mkdir(out, { recursive: true })

const raw = async (p) => {
  const { data, info } = await sharp(p).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data, w: info.width, h: info.height, c: info.channels }
}
const lum = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]
const q = (sorted, p) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : 0
const stats = (vals) => {
  const s = [...vals].sort((x, y) => x - y)
  const n = s.length
  return { n, mean: n ? s.reduce((x, y) => x + y, 0) / n : 0, p95: q(s, 0.95), p99: q(s, 0.99), max: s[n - 1] ?? 0, over8: s.filter((v) => v > 8).length / (n || 1), over16: s.filter((v) => v > 16).length / (n || 1) }
}
const names = (await readdir(aDir)).filter((f) => /\.png$/.test(f) && existsSync(join(bDir, f))).sort()
let failed = 0
for (const name of names) {
  const A = await raw(join(aDir, name))
  const B = await raw(join(bDir, name))
  if (A.w !== B.w || A.h !== B.h) { console.log(`SIZE ${name}: ${A.w}x${A.h} vs ${B.w}x${B.h}`); failed++; continue }
  const A2 = a2Dir && existsSync(join(a2Dir, name)) ? await raw(join(a2Dir, name)) : null
  const diff = Buffer.alloc(A.w * A.h * 3)
  const all = [], flat = [], edge = []
  let stableN = 0
  for (let y = 0; y < A.h; y++) {
    for (let x = 0; x < A.w; x++) {
      const i = (y * A.w + x) * 4
      const d = Math.max(Math.abs(A.data[i] - B.data[i]), Math.abs(A.data[i + 1] - B.data[i + 1]), Math.abs(A.data[i + 2] - B.data[i + 2]), Math.abs(A.data[i + 3] - B.data[i + 3]))
      const stable = !A2 || (Math.abs(A.data[i] - A2.data[i]) <= 2 && Math.abs(A.data[i + 1] - A2.data[i + 1]) <= 2 && Math.abs(A.data[i + 2] - A2.data[i + 2]) <= 2 && Math.abs(A.data[i + 3] - A2.data[i + 3]) <= 2)
      if (stable) {
        stableN++
        all.push(d)
        let g = 0
        if (x > 0 && y > 0 && x < A.w - 1 && y < A.h - 1) {
          const l = (xx, yy) => lum(A.data, (yy * A.w + xx) * 4)
          g = Math.max(Math.abs(l(x + 1, y) - l(x - 1, y)), Math.abs(l(x, y + 1) - l(x, y - 1)))
        }
        if (g >= 24) edge.push(d); else if (g <= 6) flat.push(d)
      }
      const o = (y * A.w + x) * 3
      const v = Math.min(255, d * 8)
      diff[o] = v; diff[o + 1] = Math.round(v * 0.25); diff[o + 2] = Math.round(v * 0.25)
    }
  }
  await sharp(diff, { raw: { width: A.w, height: A.h, channels: 3 } }).png().toFile(join(out, name.replace(/\.png$/, '-diff.png')))
  const S = stats(all), F = stats(flat), E = stats(edge)
  const tag = `${name}: stable ${stableN}/${A.w * A.h}px | all mean ${S.mean.toFixed(2)} p95 ${S.p95} p99 ${S.p99} max ${S.max} >16 ${(S.over16 * 100).toFixed(2)}% | flat n=${F.n} mean ${F.mean.toFixed(2)} p99 ${F.p99} max ${F.max} | edge n=${E.n} mean ${E.mean.toFixed(2)} p99 ${E.p99} max ${E.max}`
  console.log(tag)
  if (S.max > 64 || S.over16 > 0.02) failed++
}
console.log(`\n${names.length} pairs; ${failed} over the parity gate (max > 64 or > 2% of stable pixels off by >16)`)
process.exit(failed ? 1 : 0)

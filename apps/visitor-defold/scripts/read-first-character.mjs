// What scripts/time-first-character.mjs recorded, measured: when the whole character is first on screen, when it first
// moves, and the bytes received by then.   node scripts/read-first-character.mjs <out dir>/<run>/<cold|warm> <guest|carrot>
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'

const FUR = (r, g, b) => r > 225 && g > 225 && b > 225
const SWEATER = (r, g, b) => g > 85 && g < 160 && g > r + 8 && r > 65 && r < 135 && b < 75 // olive, not the tree's green
/** The character's pixels in the hall's walking band: how many, and their middle. */
async function look(file, test) {
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true })
  let n = 0, sum = 0
  for (let y = Math.floor(info.height * 0.62); y < info.height * 0.88; y++) {
    for (let x = Math.floor(info.width * 0.36); x < info.width * 0.72; x++) {
      const at = (y * info.width + x) * info.channels
      if (test(data[at], data[at + 1], data[at + 2])) { n++; sum += x }
    }
  }
  return { n, x: n ? sum / n : 0 }
}
export async function read(dir, who) {
  const { frames, bytes, requests } = JSON.parse(readFileSync(join(dir, 'trace.json')))
  const test = who === 'guest' ? FUR : SWEATER
  const at = (i) => look(join(dir, frames[i].file), test)
  // From the last frame back in steps: the character is there at the end and absent behind the curtain.
  const need = who === 'guest' ? 700 : 180
  let first = frames.length - 1
  while (first > 0 && (await at(Math.max(0, first - 20))).n >= need) first = Math.max(0, first - 20)
  first = Math.max(0, first - 20)
  while ((await at(first)).n < need && first < frames.length - 1) first++
  let start = await at(first), most = start.n
  const seen = first
  for (let i = first; i < Math.min(first + 40, frames.length); i++) { const f = await at(i); if (f.n > most) most = f.n }
  while ((start = await at(first)).n < most * 0.9 && first < seen + 40) first++ // clear of the curtain's edge
  let moved = first + 1
  for (; moved < frames.length; moved++) if (Math.abs((await at(moved)).x - start.x) > 4) break
  const by = (t) => bytes.reduce((n, [when, size]) => n + (when <= t ? size : 0), 0)
  return { seen: frames[seen].at, whole: frames[first].at, moved: frames[moved]?.at ?? null, byWhole: by(frames[first].at), byMoved: moved < frames.length ? by(frames[moved].at) : null,
    files: [frames[seen].file, frames[first].file, frames[moved]?.file], gap: frames[first].at - frames[Math.max(0, first - 1)].at, requests }
}
if (import.meta.filename === process.argv[1]) {
  const { requests, ...r } = await read(process.argv[2], process.argv[3])
  console.log(JSON.stringify(r))
}

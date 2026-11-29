// Fixture hall for walking the whole paginated hall: every GET /api/hall page of one epoch from a local
// old player, the published hall doors, and display tiers for every piece.
// Usage (repo root, local old player and DB running): BASE=http://127.0.0.1:3457 node apps/visitor-defold/tools/export-hall-pages.mjs
// Writes assets/hall-pages/epoch-<id>/after-<n>.json and doors.json (committed, bundled for the first page)
// and out/fixture-media/pieces/piece-<id8>@<tier>.png (gitignored; harnesses serve it at /pieces/).
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(app, '../..')
const BASE = process.env.BASE || 'http://127.0.0.1:3457'
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(BASE)) throw new Error(`BASE must be a local old player, not ${BASE}`)
const TIERS = [640, 1024] // as export-fixture.mjs and lua/art.lua

let after = 0, epoch = null
const pages = []
while (after !== null) {
  const res = await fetch(`${BASE}/api/hall?after=${after}&limit=12${epoch ? `&epoch=${epoch}` : ''}`)
  if (!res.ok) throw new Error(`hall page after=${after}: ${res.status}`)
  const page = await res.json()
  epoch = page.epochId
  // Media addresses lose the local origin; the game builds its own from pieceId.
  for (const s of page.slots) for (const k of ['url', 'avifUrl']) if (s.display?.image?.[k]) s.display.image[k] = new URL(s.display.image[k]).pathname
  pages.push([after, page])
  after = page.nextIndex
}
const dir = join(app, `assets/hall-pages/epoch-${epoch}`)
mkdirSync(dir, { recursive: true })
for (const [n, page] of pages) writeFileSync(join(dir, `after-${n}.json`), JSON.stringify(page, null, 1) + '\n')

// Published hall doors (read-only), as the hall page hands them to scene.ts, widths resolved by core rooms/doors.ts.
const url = readFileSync(join(repo, '.env'), 'utf8').match(/^DATABASE_URL="?([^"\n]+)/m)[1].replace(/@[^/]*\//, '@localhost:5432/')
const published = JSON.parse(execFileSync('docker', ['exec', '-i', 'tiny-museum-db', 'psql', url, '-At', '-c', 'select published from museum_doors limit 1'], { encoding: 'utf8' }))
const { doorWidth, DOOR_HEIGHT } = await import('../../../packages/core/src/rooms/doors.ts')
const doors = published.filter((d) => d.room === 'hall').map((d) => ({ id: d.id, to: d.to, x: d.x, style: d.style, scale: d.scale, under: d.under, width: doorWidth(d), height: DOOR_HEIGHT * d.scale }))
writeFileSync(join(dir, 'doors.json'), JSON.stringify(doors, null, 1) + '\n')

const out = join(app, 'out/fixture-media/pieces')
mkdirSync(out, { recursive: true })
let n = 0
for (const [, page] of pages)
  for (const s of page.slots) {
    if (!s.display) continue
    const id = s.display.pieceId
    const src = join(repo, '.data/media', s.display.image.avifUrl.replace(/^\/api\/media\//, ''))
    const png = await sharp(src).png().toBuffer()
    writeFileSync(join(out, `piece-${id.slice(0, 8)}.png`), png)
    for (const t of TIERS) {
      await sharp(png).resize({ width: t, height: t, fit: 'inside' }).png({ compressionLevel: 9, adaptiveFiltering: true }).toFile(join(out, `piece-${id.slice(0, 8)}@${t}.png`))
    }
    n++
  }
console.log(`epoch ${epoch}: ${pages.length} pages, ${pages.reduce((a, [, p]) => a + p.slots.length, 0)} slots, ${doors.length} hall doors, ${n} pieces x ${TIERS.length} tiers in out/fixture-media/pieces`)

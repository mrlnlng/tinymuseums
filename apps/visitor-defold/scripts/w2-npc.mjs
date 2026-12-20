// Cold visit with NPC sheets held back: which cels a walker shows, sampled as screenshots + face boxes.
import { open, waitFor, goto, check, out, finish, base, browser } from './w2-base.mjs'
import { join } from 'node:path'
import { writeFile, mkdir } from 'node:fs/promises'
const vp = { width: 1280, height: 800, deviceScaleFactor: 1 }
const WALK_DELAY = +(process.env.WALK_DELAY ?? 25000), IDLE_DELAY = +(process.env.IDLE_DELAY ?? 4000)
const DUR = +(process.env.DUR ?? 60000), AT = +(process.env.AT ?? 8)
const dir = join(out, 'npc-frames'); await mkdir(dir, { recursive: true })
const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 })
await ctx.addInitScript(() => { try { sessionStorage.setItem('tiny-museum:peanut-welcome', '1'); sessionStorage.setItem('tiny-museum:swipe-hint', '1') } catch {} })
const page = await ctx.newPage()
const lines = []; const t0 = Date.now()
page.on('console', (m) => lines.push({ t: m.text().trim(), at: Date.now() - t0 }))
const sheetLog = []
await page.route(/\/pieces\/npc-[a-z]+-(walk|idle)\.png/, async (route) => {
  const m = /npc-([a-z]+)-(walk|idle)\.png/.exec(route.request().url())
  sheetLog.push({ id: m[1], sheet: m[2], asked: Date.now() - t0 })
  await new Promise((r) => setTimeout(r, m[2] === 'walk' ? WALK_DELAY : IDLE_DELAY))
  sheetLog.push({ id: m[1], sheet: m[2], served: Date.now() - t0 })
  await route.continue()
})
await page.goto(base + '?tm=1', { waitUntil: 'domcontentloaded' })
const p = { page, lines, vp }
await waitFor(p, /^TM_BOOT/, 0, 30000)
await waitFor(p, /^TM_RIG ready bunny/, 0, 20000)
await page.waitForTimeout(2000)
await goto(p, AT)
const samples = []
const end = Date.now() + DUR
let n = 0
while (Date.now() < end) {
  const at = Date.now() - t0
  const faces = {}
  for (const l of lines.slice(-400)) { const m = /^TM_NPC face (\w+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/.exec(l.t); if (m) faces[m[1]] = [+m[2], +m[3], +m[4], +m[5], l.at] }
  const f = `s${String(n).padStart(4, '0')}.png`
  await page.screenshot({ path: join(dir, f), clip: { x: 0, y: 440, width: 1280, height: 260 } })
  samples.push({ f, at, faces })
  n++
  await page.waitForTimeout(120)
}
await writeFile(join(out, 'npc-samples.json'), JSON.stringify({ samples, sheetLog, lines: lines.filter((l) => /TM_NPC(_| )(?!face)/.test(l.t) || /TM_NPC (shown|ready|idle)/.test(l.t)).map((l) => `${l.at} ${l.t}`) }))
console.log('samples', n, 'sheets', JSON.stringify(sheetLog.slice(0, 12)))
await finish()

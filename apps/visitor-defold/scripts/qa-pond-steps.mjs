// QA (Chromium emulation): the first-fisher tutorial steps and a snapped line at one size, optionally with reduced motion.
// Usage: SIZE=844x390 [REDUCED=1] bash .omc/gate/gate.sh node scripts/qa-pond-steps.mjs [bundle-dir] [out-dir]
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { pondBrowserArgs, startPondServer } from './lib/pond-server.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? '/home/shan/tiny-museum/.omc/handoffs/qa-2026-12-19/w3-pond/steps'
await mkdir(out, { recursive: true })
const { server, fixture } = await startPondServer(root)

const browser = await chromium.launch({ args: pondBrowserArgs(process.env.TM_GPU) })
let page, lines = [], errors = [], failed = 0
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; return ok }
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))
async function waitLine(test, ms = 20000) {
  const end = Date.now() + ms
  for (;;) {
    const hit = lines.find((l) => (typeof test === 'string' ? l.startsWith(test) : test(l)))
    if (hit || Date.now() > end) return hit
    await sleep(40)
  }
}
const hook = (name, value) => page.evaluate(([n, v]) => { window[n] = v }, [name, value])
const port = server.address().port
const size = { id: process.env.SIZE ?? '844x390', w: +(process.env.SIZE ?? '844x390').split('x')[0], h: +(process.env.SIZE ?? '844x390').split('x')[1], dpr: 2 }
const TIER = process.env.TIER ?? 'legendary', VARIANT = process.env.VARIANT ?? 'normal', SPECIES = process.env.SPECIES ?? 'blobfish'
fixture.reelCatch = { species: SPECIES, tier: TIER, variant: VARIANT }
fixture.member = 'm-1'
const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr, hasTouch: true, isMobile: true, reducedMotion: process.env.REDUCED ? 'reduce' : 'no-preference' })
await ctx.addInitScript(() => { try { localStorage.removeItem('tm:pond:tutorial'); localStorage.removeItem('tm:pond:hook-tip') } catch {} })
page = await ctx.newPage()
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) lines.push(t) })
await page.goto(`http://127.0.0.1:${port}/?tm=1&nodebug=1`)
if (await waitLine('TM_LANDING open', 12000)) { await page.keyboard.press('Enter'); await waitLine('TM_LANDING start', 5000) }
await waitLine('TM_ROOM enter hall', 40000)
const keep = page.getByRole('button', { name: 'Keep playing sideways' })
if (await keep.isVisible()) await keep.click()
await hook('__tmRoom', 'pond'); await waitLine('TM_POND loaded', 30000); await sleep(1200)
await hook('__tmPond', 'fish 1')
check(!!await waitLine('TM_FISH open', 20000), 'fishing view open')
await sleep(1500)
const stage = await page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })


console.log('canvas', JSON.stringify(stage), lines.filter((l) => /TM_FISH (layout|rect)/.test(l)).join(' | '))
const STEPS = [['cast', 'idle'], ['release', 'charging 0.7'], ['wait', 'waiting'], ['bite', 'bite'], ['reel', 'reeling 0.55 0.45'], ['red', 'reeling 0.55 0.87'], ['snap', 'lost snap']]
const rects = []
for (const [name, cmd] of STEPS) {
  lines.length = 0
  await hook('__tmFishForce', cmd)
  await waitLine(`TM_FISH force ${cmd}`, 5000)
  await sleep(name === 'snap' ? 100 : 900)
  const tagn = `${size.id}${process.env.REDUCED ? '-still' : ''}`
  if (name === 'snap') await page.screenshot({ path: join(out, `${tagn}-snapflash.png`) })
  if (name === 'snap') await sleep(900)
  await page.screenshot({ path: join(out, `${tagn}-${name}.png`) })
  const bal = lines.filter((l) => l.startsWith('TM_FISH balance') || l.startsWith('TM_FISH tutorial')).slice(-2).join(' / ')
  console.log(name, bal)
}
check(errors.length === 0, `no page errors ${errors.slice(0, 2)}`)
await ctx.close(); await browser.close(); server.close()
console.log(failed ? 'FAIL' : 'PASS')
process.exit(failed ? 1 : 0)

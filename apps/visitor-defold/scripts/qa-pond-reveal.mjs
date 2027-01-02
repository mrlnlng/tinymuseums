// QA (Chromium emulation): one catch captured during the legendary flash, settled, and in the bucket.
// Usage: TIER=legendary VARIANT=normal SPECIES=blobfish SIZE=844x390 bash .omc/gate/gate.sh node scripts/qa-pond-reveal.mjs [bundle-dir] [out-dir]
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { pondBrowserArgs, startPondServer } from './lib/pond-server.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? '/home/shan/tiny-museum/.omc/handoffs/qa-2026-12-19/w3-pond/reveal'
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
const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr, hasTouch: true, isMobile: true })
await ctx.addInitScript(() => { try { localStorage.setItem('tm:pond:tutorial', '1') } catch {} })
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

if (process.env.PIN) {
  // Forced reveal with the card's age pinned: PIN="0.05,0.25,5" shots of the same catch at those ages.
  const tag = process.env.TAG ?? 'x'
  const layoutW0 = +(/(?:^| )w=([\d.]+)/.exec([...lines].reverse().find((l) => l.startsWith('TM_FISH layout ')) ?? '')?.[1] ?? 0)
  const stats = []
  for (const age of process.env.PIN.split(',')) {
    lines.length = 0
    await hook('__tmFishForce', `reveal ${SPECIES} ${TIER} ${VARIANT} 9.4 - 7 ${age}`)
    await waitLine('TM_FISH force reveal', 5000)
    await sleep(700)
    const b = await page.screenshot({ path: join(out, `${tag}-${TIER}-${VARIANT}-${size.id}-age${age}.png`) })
    const rs = lines.find((l) => l.startsWith('TM_FISH reveal_settled'))
    const fm = /fish=([\d.]+),([\d.]+),([\d.]+),([\d.]+)/.exec(rs ?? '')
    const lw = layoutW0
    if (fm && lw) {
      const k = stage.w / lw
      const clip = { left: Math.round((stage.x + +fm[1] * k) * size.dpr), top: Math.round((stage.y + +fm[2] * k) * size.dpr), width: Math.round(+fm[3] * k * size.dpr), height: Math.round(+fm[4] * k * size.dpr) }
      const { data, info } = await sharp(b).extract(clip).raw().toBuffer({ resolveWithObject: true })
      let r = 0, g = 0, bl = 0, n = 0
      for (let i = 0; i < data.length; i += info.channels) { r += data[i]; g += data[i + 1]; bl += data[i + 2]; n++ }
      stats.push({ age, meanRGB: [r / n, g / n, bl / n].map((v) => Math.round(v * 10) / 10) })
      await sharp(b).extract(clip).toFile(join(out, `${tag}-${TIER}-${VARIANT}-${size.id}-fish-age${age}.png`))
    } else stats.push({ age, note: 'no fish rect', rs })
  }
  console.log(JSON.stringify(stats))
  await ctx.close(); await browser.close(); server.close()
  process.exit(0)
}
const px = stage.x + stage.w * 0.5, py = stage.y + stage.h * 0.45
const press = async () => { await page.mouse.move(px, py); await page.mouse.down(); await sleep(100); await page.mouse.up(); await sleep(250) }
await press()
check(!!await waitLine('TM_FISH phase charging', 4000), 'charging')
await press()
check(!!await waitLine('TM_FISH cast', 5000), 'cast')
await waitLine('TM_FISH armed', 12000)
await page.mouse.move(px, py)
check(!!await waitLine((l) => l === 'TM_FISH bite', 25000), 'bite')
await page.mouse.down()
await waitLine('TM_FISH hooked', 4000)
await hook('__tmFishAuto', 1)
const revealed = await waitLine('TM_FISH reveal ', 40000)
const t0 = Date.now()
check(!!revealed, `reveal (${revealed})`)
await page.mouse.up()
const prefix = join(out, `${TIER}-${VARIANT}-${SPECIES}-${size.id}`)
// burst: three shots straight away while the flash fades, then after it settles.
const shots = []
for (let i = 0; i < 3; i++) { const t = Date.now() - t0; const b = await page.screenshot({ path: `${prefix}-flash${i}.png` }); shots.push({ n: `flash${i}`, t, b }) }
await sleep(2500)
const settled = await page.screenshot({ path: `${prefix}-settled.png` }); shots.push({ n: 'settled', t: Date.now() - t0, b: settled })
const rs = lines.find((l) => l.startsWith('TM_FISH reveal_settled'))
console.log(rs ?? 'no reveal_settled line')
const fm = /fish=([\d.]+),([\d.]+),([\d.]+),([\d.]+)/.exec(rs ?? '')
const layoutW = +(/(?:^| )w=([\d.]+)/.exec([...lines].reverse().find((l) => l.startsWith('TM_FISH layout ')) ?? '')?.[1] ?? 0)
if (fm && layoutW) {
  const k = stage.w / layoutW
  const clip = { left: Math.round((stage.x + +fm[1] * k) * size.dpr), top: Math.round((stage.y + +fm[2] * k) * size.dpr), width: Math.round(+fm[3] * k * size.dpr), height: Math.round(+fm[4] * k * size.dpr) }
  const stats = []
  for (const s of shots) {
    const { data, info } = await sharp(s.b).extract(clip).raw().toBuffer({ resolveWithObject: true })
    let r = 0, g = 0, b = 0, n = 0
    for (let i = 0; i < data.length; i += info.channels) { r += data[i]; g += data[i + 1]; b += data[i + 2]; n++ }
    stats.push({ shot: s.n, atMs: s.t, meanRGB: [r / n, g / n, b / n].map((v) => Math.round(v * 10) / 10) })
    await sharp(s.b).extract(clip).toFile(`${prefix}-fish-${s.n}.png`)
  }
  console.log(JSON.stringify(stats))
}
await page.screenshot({ path: `${prefix}-settled-full.png` })
// dismiss the card: back into the water scene where the catch stands in the bucket
lines.length = 0
await page.keyboard.press('Escape')
await sleep(1800)
await page.screenshot({ path: `${prefix}-bucket.png` })
console.log(lines.filter((l) => /TM_FISH (closed|bucket|kept)/.test(l)).join('\n'))
check(errors.length === 0, `no page errors ${errors.slice(0, 2)}`)
await ctx.close(); await browser.close(); server.close()
console.log(failed ? 'FAIL' : 'PASS')
process.exit(failed ? 1 : 0)

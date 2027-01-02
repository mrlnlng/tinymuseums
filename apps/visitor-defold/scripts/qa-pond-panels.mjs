// QA (Chromium emulation): pond shop, leaderboard and fish log at the six QA sizes, member and guest.
// Usage: bash .omc/gate/gate.sh node scripts/qa-pond-panels.mjs [bundle-dir] [out-dir]
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { newFix, pondBrowserArgs, startPondServer } from './lib/pond-server.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? '/home/shan/tiny-museum/.omc/handoffs/qa-2026-12-19/w3-pond/panels'
await mkdir(out, { recursive: true })
const { server, fixture } = await startPondServer(root)
const SIZES = [
  { id: '828x309', w: 828, h: 309, dpr: 3, touch: true },
  { id: '757x283', w: 757, h: 283, dpr: 3, touch: true },
  { id: '844x390', w: 844, h: 390, dpr: 3, touch: true },
  { id: '390x844', w: 390, h: 844, dpr: 3, touch: true },
  { id: '1180x820', w: 1180, h: 820, dpr: 2, touch: true },
  { id: '1366x768', w: 1366, h: 768, dpr: 1, touch: false },
]
const only = process.env.SIZES ? process.env.SIZES.split(',') : null
const browser = await chromium.launch({ args: pondBrowserArgs(process.env.TM_GPU) })
let page, lines = [], errors = [], failed = 0
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; return ok }
async function waitLine(test, ms = 20000) {
  const end = Date.now() + ms
  for (;;) {
    const hit = lines.find((l) => (typeof test === 'string' ? l.startsWith(test) : test(l)))
    if (hit || Date.now() > end) return hit
    await page.waitForTimeout(100)
  }
}
const hook = (name, value) => page.evaluate(([n, v]) => { window[n] = v }, [name, value])
const port = server.address().port
async function openPond(size, as) {
  fixture.member = as
  fixture.fix = newFix()
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr, hasTouch: size.touch, isMobile: size.touch })
  page = await ctx.newPage()
  lines = []; errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) lines.push(t); else if (m.type() === 'error' && !/Failed to load resource|Empty resource/.test(t)) errors.push(t) })
  await page.goto(`http://127.0.0.1:${port}/?tm=1&nodebug=1`)
  if (await waitLine('TM_LANDING open', 12000)) { await page.keyboard.press('Enter'); await waitLine('TM_LANDING start', 5000) }
  if (!await waitLine('TM_ROOM enter hall', 40000)) throw new Error(`${size.id} ${as}: hall did not load`)
  const keep = page.getByRole('button', { name: 'Keep playing sideways' })
  if (await keep.isVisible()) await keep.click()
  await hook('__tmRoom', 'pond')
  if (!await waitLine('TM_POND loaded', 30000)) throw new Error(`${size.id} ${as}: pond did not load`)
  await page.waitForTimeout(1500)
  return ctx
}
const tag = (size, as, name) => join(out, `${size.id}-${as ?? 'guest'}-${name}.png`)
const snap = async (size, as, name, ms = 900) => { await page.waitForTimeout(ms); await page.screenshot({ path: tag(size, as, name) }) }
const panel = async (cmd) => { await hook('__tmPanel', cmd) }

for (const size of SIZES) {
  if (only && !only.includes(size.id)) continue
  for (const as of ['m-1', null]) {
    const who = as ? 'member' : 'guest'
    const ctx = await openPond(size, as)
    const k = as ? 'm' : null
    const part = process.env.PART ?? 'all'
    if (part !== 'fishlog') {
      lines.length = 0
      await hook('__tmPond', 'panel fishmonger')
      const m = await waitLine('TM_PANEL show fishmonger', 20000)
      check(!!m, `${size.id} ${who}: the shop opens (${m})`)
      await snap(size, k, 'shop-bait', 1200)
      await panel('shop_tab tools'); await snap(size, k, 'shop-tools')
      await panel('shop_tab bait')
      await hook('__tmPanel', 'close'); await page.waitForTimeout(500)
      lines.length = 0
      await hook('__tmPond', 'panel bounties')
      await waitLine('TM_PANEL show', 15000)
      await panel('notice'); await waitLine('TM_PANEL bounties', 8000)
      await panel('tab leaderboard'); await waitLine('TM_PANEL board', 8000); await snap(size, k, 'leaderboard')
      await hook('__tmPanel', 'close'); await page.waitForTimeout(500)
    }
    if (part !== 'shop') {
      lines.length = 0
      await hook('__tmPond', 'panel fishdex')
      const d = await waitLine('TM_PANEL show', 20000)
      await waitLine('TM_PANEL dex', 8000)
      check(!!d, `${size.id} ${who}: the fish log opens (${d})`)
      await snap(size, k, 'fishlog', 1200)
      await panel('hint blobfish|normal'); await snap(size, k, 'fishlog-hint', 600)
    }
    check(errors.length === 0, `${size.id} ${who}: no page errors ${errors.slice(0, 2).join(' | ')}`)
    await ctx.close()
  }
}
await browser.close()
server.close()
console.log(failed ? 'FAIL' : 'PASS')
process.exit(failed ? 1 : 0)

// What a visit downloads and how long the hall takes, on staged bundles (scripts/stage-amplify-web.mjs) served with
// the hosting's cache rules, over a slowed connection, in Chromium with its cache on:
//   cold  a new browser profile;  warm  the same profile again;  next  that profile after a release (a second bundle).
// The API and the paintings come from the dev server on :3000 (reads only).
// Usage: node scripts/lab-loading.mjs <staged> [<staged next release>]   (RUNS=3 PATHS=/museum,/ MBPS=10 RTT=100 SETTLE=15000)
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { serve } from './staged-server.mjs'

const bundles = process.argv.slice(2)
if (!bundles.length) throw new Error('usage: lab-loading.mjs <staged> [<staged next release>]')
const RUNS = Number(process.env.RUNS ?? 3), MBPS = Number(process.env.MBPS ?? 10), RTT = Number(process.env.RTT ?? 100)
const PATHS = (process.env.PATHS ?? '/museum').split(','), SETTLE = Number(process.env.SETTLE ?? 15000)
const site = await serve(bundles[0])
const base = site.base

async function visit(ctx, path) {
  const page = await ctx.newPage()
  const net = await ctx.newCDPSession(page)
  await net.send('Network.enable')
  await net.send('Network.emulateNetworkConditions', { offline: false, latency: RTT, downloadThroughput: MBPS * 125000, uploadThroughput: 625000 })
  const requests = new Map(), out = { marks: {}, bytes: 0, unchanged: 0, cached: 0, downloads: 0, beforeHall: 0, errors: [] }
  const start = Date.now()
  net.on('Network.requestWillBeSent', (e) => requests.set(e.requestId, { url: e.request.url }))
  net.on('Network.requestServedFromCache', (e) => { const r = requests.get(e.requestId); if (r) r.cached = true })
  net.on('Network.responseReceived', (e) => { const r = requests.get(e.requestId); if (r) { r.status = e.response.status; r.cached ||= e.response.fromDiskCache } })
  // A revalidated answer is reported as the 200 it stands for; the headers on the wire say 304.
  net.on('Network.responseReceivedExtraInfo', (e) => { const r = requests.get(e.requestId); if (r) r.wire = e.statusCode })
  net.on('Network.loadingFinished', (e) => { const r = requests.get(e.requestId); if (r) { r.bytes = e.encodedDataLength; r.at = Date.now() - start } })
  const mark = (name) => { out.marks[name] ??= Date.now() - start }
  page.on('pageerror', (e) => out.errors.push(String(e)))
  page.on('console', (m) => {
    const t = m.text()
    if (/^TM_ROOM enter/.test(t)) mark('room')
    if (/^TM_ART \S*piece/.test(t)) mark('painting')
    if (/ERROR/.test(t)) out.errors.push(t)
  })
  await page.goto(base + path, { waitUntil: 'commit' })
  const want = path === '/' ? 'room' : 'painting'
  while (!out.marks[want] && Date.now() - start < 240000) await page.waitForTimeout(50)
  await page.waitForTimeout(SETTLE)
  for (const r of requests.values()) {
    if (!r.url.startsWith(base)) continue
    if ((r.wire ?? r.status) === 304) out.unchanged++
    else if (r.cached) { out.cached++; continue }
    else out.downloads++
    if (r.url.includes('/api/')) { out.api = (out.api ?? 0) + (r.bytes ?? 0); continue }
    out.bytes += r.bytes ?? 0
    if (r.at <= out.marks.room) out.beforeHall += r.bytes ?? 0
  }
  out.again = [...requests.values()].filter((r) => r.url.startsWith(base) && !r.url.includes('/api/') && !r.cached).map((r) => `${r.wire ?? r.status} ${r.bytes} ${r.url.slice(base.length)}`)
  await page.close()
  return out
}

const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]
for (const path of PATHS) {
  const visits = { cold: [], warm: [], next: [] }
  for (let i = 0; i < RUNS; i++) {
    const profile = mkdtempSync(join(tmpdir(), 'loading-'))
    // A browser of its own each time: closing it writes the cache down, as a visitor coming back finds it.
    const open = async (name) => {
      const ctx = await chromium.launchPersistentContext(profile, { channel: 'chromium', viewport: { width: 1366, height: 768 },
        args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required'] })
      visits[name].push(await visit(ctx, path))
      await ctx.close()
    }
    site.use(bundles[0])
    await open('cold'); await open('warm')
    if (bundles[1]) { site.use(bundles[1]); await open('next') }
    rmSync(profile, { recursive: true, force: true })
  }
  for (const [name, list] of Object.entries(visits)) {
    if (!list.length) continue
    const m = (f) => median(list.map(f))
    console.log(`${path} ${name} n=${list.length} hall=${m((v) => v.marks.room)}ms painting=${m((v) => v.marks.painting ?? NaN)}ms ` +
      `before_hall=${m((v) => v.beforeHall)} files=${m((v) => v.bytes)} downloads=${m((v) => v.downloads)} unchanged_304=${m((v) => v.unchanged)} cached=${m((v) => v.cached)} errors=${list.flatMap((v) => v.errors).length}`)
    if (process.env.LIST && name !== 'cold') console.log(list[0].again.map((l) => '   ' + l).join('\n'))
    for (const e of new Set(list.flatMap((v) => v.errors))) console.log('   ' + e.slice(0, 300))
  }
}
site.close()

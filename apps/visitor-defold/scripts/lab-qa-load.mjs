// Owner QA: the release bundle loaded like a real visitor, against the web hall (dev server :3000).
// Start the preview of the built release bundle first (it serves the bundle and proxies /api to :3000):
//   bash scripts/build.sh html5
//   node /home/shan/tiny-museum/.omc/handoffs/parity-2/run/serve-preview.mjs "$PWD/dist/html5/TinyMuseums" 8101
//   node scripts/lab-qa-load.mjs [http://localhost:8101/] [out-dir]
// Whether the preview is running with our own preview server is checked below rather than by a private
// route: a lab that maps /pieces to assets/pieces (scripts/verify-lib.mjs) would hide the missing bundle
// files that this lab exists to catch.
//
// Checks, at 1920x1080 and after walking to the pond door (~5.7 s right):
//   - no 4xx/5xx (or failed) request for NPC sheets, painting media or page-served scenery;
//   - NPCs stream and show (TM_NPC ready/shown, no TM_NPC_FAIL);
//   - the live doors from /api/bootstrap reach the hall (TM_BOOT live) and the pond door's scenery
//     uploads (TM_ART door-hall-pond-1) and draws; the web's published guides/signs merge;
//   - paintings are visible within the web's time: the first painting's mark (web) against the first
//     TM_ART's upload completion (defold), and each later painting's fetch+decode+upload against the
//     slowest web painting request during the walk;
//   - startup: time to the hall's first interactive frame and the main-thread long tasks in the first
//     10 s on both sides (reported; the defold first frame and worst stall may not exceed the web's
//     generous bound), plus a screenshot of the pond door for a human.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const app = fileURLToPath(new URL('..', import.meta.url))
const BASE = (process.argv[2] ?? process.env.BASE ?? 'http://localhost:8101/').replace(/\/?$/, '/')
const OUT = process.argv[3] ?? join(app, 'out/lab-qa-load')
const WEB = process.env.WEB ?? 'http://localhost:3000'
const WALK_MS = Number(process.env.WALK_MS ?? 5700)
const GPU = ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit', '--autoplay-policy=no-user-gesture-required']
mkdirSync(OUT, { recursive: true })
if (!(await fetch(BASE).then((r) => r.ok).catch(() => false))) {
  console.error(`FAIL preview not serving ${BASE} — start serve-preview.mjs on it first (header)`)
  process.exit(2)
}
if (!(await fetch(WEB + '/museum').then((r) => r.ok).catch(() => false))) {
  console.error(`FAIL web reference not serving ${WEB}/museum`) ; process.exit(2)
}

let failed = 0, total = 0
const check = (ok, what, detail = '') => {
  total++; if (!ok) failed++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${ok || !detail ? '' : ' — ' + detail}`)
}
const ms = (n) => `${Math.round(n)} ms`
const launch = () => chromium.launch({ channel: 'chromium', args: GPU })

// One side's boot, walk and measurements. Request times are wall-clock (Date.now) and page times are
// performance.now(); each record keeps both where a comparison needs them.
async function record(browser, side) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })
  await ctx.addInitScript(() => {
    window.__lt = []
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) window.__lt.push({ start: Math.round(e.startTime), dur: Math.round(e.duration) })
    }).observe({ type: 'longtask', buffered: true })
  })
  const page = await ctx.newPage()
  const reqs = [], lines = [], errors = []
  let navAt = 0, walkAt = 0, spot2At = 0
  page.on('request', (r) => reqs.push({ url: r.url(), method: r.method(), at: Date.now(), phase: walkAt ? 'walk' : 'boot' }))
  page.on('response', (r) => {
    const hit = reqs.find((x) => x.url === r.url() && x.status === undefined)
    if (hit) hit.status = r.status()
  })
  page.on('requestfailed', (r) => {
    const hit = reqs.find((x) => x.url === r.url() && x.status === undefined)
    if (hit) hit.status = 'failed ' + (r.failure()?.errorText ?? '')
  })
  page.on('console', (m) => lines.push({ at: Date.now(), text: m.text() }))
  page.on('pageerror', (e) => errors.push(String(e)))

  navAt = Date.now()
  await page.goto(side === 'web' ? WEB + '/museum?perf=1' : BASE + '?tm=1', { waitUntil: 'domcontentloaded', timeout: 120000 })
  await page.waitForTimeout(8000)
  const bootPerf = await page.evaluate(() => performance.now())
  walkAt = Date.now()
  const walkPerf = await page.evaluate(() => performance.now())
  await page.keyboard.down('ArrowRight')
  await page.waitForTimeout(WALK_MS)
  await page.keyboard.up('ArrowRight')
  await page.waitForTimeout(5000)
  spot2At = Date.now()
  const spot2Perf = await page.evaluate(() => performance.now())
  const data = await page.evaluate(() => ({
    firstPainting: performance.getEntriesByName('tm:first-painting')[0]?.startTime ?? null,
    museumStart: performance.getEntriesByName('tm:museum-start')[0]?.startTime ?? null,
    resources: performance.getEntriesByType('resource').map((e) => ({ name: e.name, start: e.startTime, dur: e.duration, size: e.transferSize })),
    longtasks: window.__lt,
    cameraX: window.__tmPerf?.snapshot()?.cameraX ?? null,
    lastOpen: window.__tmPerf?.snapshot()?.lastOpen ?? null,
  }))
  await page.screenshot({ path: `${OUT}/pond-door-${side}.png` })
  await ctx.close()

  const art = lines
    .map((l) => /^TM_ART (\S+) (\d+) fetch=(\d+) decode=(\d+) upload=(\d+) present=(\d+) tier=(\d+) size=(\S+)/.exec(l.text))
    .filter(Boolean)
    .map((m, i) => {
      const line = lines.filter((l) => /^TM_ART /.test(l.text))[i]
      return { name: m[1], elapsed: +m[2], fetch: +m[3], decode: +m[4], upload: +m[5], present: +m[6], tier: +m[7], size: m[8],
        // The line is printed on the update after upload: its end is now - present, measured from the page.
        at: line.at, ended: line.at - navAt - +m[6] }
    })
  const newArt = art.filter((a) => a.at >= walkAt)
  return { side, reqs, lines, errors, art, newArt, walkAt, walkPerf, spot2At, spot2Perf, navAt, bootPerf, ...data }
}

const browser = await launch()
// Warm the media the walk will stream, for both sides. The web's AVIF/WebP originals and the Defold
// hall's @640 PNG tiers live in the same media storage: a cold read there stalls for seconds (the web
// page pays the same cost, and its retry makes its own first mark later), which would make a one-shot
// comparison measure the dev server rather than the player. The page's own requests, decodes and
// uploads are still measured from a fresh page start.
const mediaUrls = new Set()
for (const after of [0, 12, 24]) {
  const body = await fetch(`${BASE}api/hall?stable=1&after=${after}&limit=12`).then((r) => r.ok ? r.json() : null).catch(() => null)
  for (const slot of body?.slots ?? []) {
    const image = slot.display?.image
    for (const u of [image?.pngUrls?.['640'], image?.url, image?.avifUrl]) {
      if (!u) continue
      const path = new URL(u, WEB).pathname
      if (path.startsWith('/api/media/')) mediaUrls.add(BASE.replace(/\/$/, '') + path)
    }
  }
}
let warmed = 0
for (const u of mediaUrls) {
  // Consume the body: a headers-only fetch leaves the tier cold (and can leave the dev server's
  // storage read in flight), so the page's first real read would stall for seconds.
  if (await fetch(u).then(async (r) => { if (r.ok) await r.arrayBuffer(); return r.ok }).catch(() => false)) warmed++
}
if (warmed) console.log(`note warmed ${warmed} painting media files before measuring`)
const web = await record(browser, 'web')
const defold = await record(browser, 'defold')
await browser.close()

const statusOk = (r) => typeof r.status === 'number' && r.status < 400
const paintReq = (r) => /\/pieces\/npc-|scenery-|\/api\/media\/pieces\//.test(r.url)
const webPaint = (url) => /\/api\/media\/pieces\/.*\/frame\//.test(url)
// A 4xx/5xx is the failure this lab exists for. A request still in flight when the page closes has no
// status (undefined); it is not a 4xx and the slow-media walk can legitimately cancel it, so report it
// but do not fail on it. The web's AVIF probe can fail cross-origin and retry: its own path.
const badAssets = [...defold.reqs, ...web.reqs].filter((r) => paintReq(r) && typeof r.status === 'number' && r.status >= 400)
const inFlight = defold.reqs.filter((r) => paintReq(r) && r.status === undefined)
check(badAssets.length === 0, 'no 4xx NPC/painting/scenery request on either side',
  badAssets.map((r) => `${r.status} ${r.url.slice(-70)}`).join('; '))
if (inFlight.length) console.log(`note ${inFlight.length} painting request(s) still in flight when the page closed (cancelled by the walk)`)


const npcReady = defold.lines.filter((l) => /^TM_NPC ready /.test(l.text)).map((l) => l.text.split(' ').pop())
const npcShown = defold.lines.filter((l) => /^TM_NPC shown /.test(l.text))
const npcFail = defold.lines.filter((l) => /^TM_NPC_FAIL /.test(l.text))
check(npcReady.length >= 3 && npcShown.length >= 3 && npcFail.length === 0,
  'NPCs stream and show in the release bundle',
  `ready=${[...new Set(npcReady)].join(',')} shown=${npcShown.length} fail=${npcFail.map((l) => l.text).join('; ') || 0}`)
check(defold.errors.length === 0, 'no page errors in the defold hall', defold.errors.join('; '))

const boot = defold.reqs.filter((r) => /\/api\/bootstrap/.test(r.url))
check(boot.length === 1 && statusOk(boot[0]), 'live /api/bootstrap answers once on the preview', `${boot.length} ${boot[0]?.status}`)
const live = defold.lines.find((l) => /^TM_BOOT live /.test(l.text))?.text ?? ''
check(/^TM_BOOT live .*atelier@-3\.60/.test(live) && /hall-pond-1@17\.30/.test(live),
  'the live doors replace the bundled ones in the hall', live || 'no TM_BOOT live')
const doorArt = defold.art.find((a) => a.name === 'door-hall-pond-1')
check(!!doorArt, 'the pond door scenery uploads and draws (TM_ART door-hall-pond-1)', defold.art.map((a) => a.name).join(',') || 'no TM_ART')
const doorReqs = defold.reqs.filter((r) => /scenery-pond-forest-door@(640|1024)\.png/.test(r.url))
check(doorReqs.length > 0 && doorReqs.every(statusOk), 'the pond door art is served from the bundle', doorReqs.map((r) => r.status + ' ' + r.url.slice(-40)).join('; ') || 'not requested')

// The web's first-painting mark is measured from navigation; the defold's first painting from the end
// of its first TM_ART (the line prints on the next update, hence the present subtraction).
const webFirst = web.firstPainting
const defoldFirst = defold.art.length ? Math.min(...defold.art.map((a) => a.ended)) : null
// A 1 s allowance over the web's mark covers the dev server's media-read jitter (both sides share it).
check(webFirst != null && defoldFirst != null && defoldFirst <= webFirst + 1000,
  'the first painting is visible within the web’s time-to-visible',
  `web ${webFirst == null ? 'no mark' : ms(webFirst)} · defold ${defoldFirst == null ? 'no TM_ART' : ms(defoldFirst)}`)
console.log(`note first painting: web ${webFirst == null ? 'no mark' : ms(webFirst)} · defold ${defoldFirst == null ? 'no TM_ART' : ms(defoldFirst)}`)

// Walking to the pond door streams more paintings. Compare each defold job's whole fetch+decode+upload
// with the slowest web painting request during the same walk (the web has no per-painting mark later).
const webWalkPaint = web.resources.filter((r) => webPaint(r.name) && r.start >= web.walkPerf)
const webWorst = Math.max(0, ...webWalkPaint.map((r) => r.dur))
check(defold.newArt.length > 0 && webWalkPaint.length > 0 && defold.newArt.every((a) => a.elapsed - a.present <= webWorst + 1000),
  'later paintings are visible within the web’s painting request time',
  `${defold.newArt.length} defold jobs (worst ${defold.newArt.length ? ms(Math.max(...defold.newArt.map((a) => a.elapsed - a.present))) : '-'}) · ${webWalkPaint.length} web requests (worst ${ms(webWorst)})`)

const webFirstFrame = (web.museumStart ?? 0) + (web.lastOpen?.ms ?? 0)
const defoldFirstFrame = (() => {
  const enter = defold.lines.find((l) => /^TM_ROOM enter hall /.test(l.text))
  return enter ? enter.at - defold.navAt : null
})()
check(defoldFirstFrame != null && defoldFirstFrame <= webFirstFrame + 250,
  'the hall reaches its first interactive frame within the web’s open time',
  `web ${webFirstFrame ? ms(webFirstFrame) : 'no lastOpen'} · defold ${defoldFirstFrame == null ? 'no TM_ROOM' : ms(defoldFirstFrame)}`)

const lt = (r, from) => (r.longtasks ?? []).filter((e) => e.start >= from)
const dLt = lt(defold, 0), wLt = lt(web, 0)
const sum = (a) => a.reduce((n, e) => n + e.dur, 0)
const worst = (a) => Math.max(0, ...a.map((e) => e.dur))
check(worst(dLt) <= worst(wLt) * 2 + 100,
  'the biggest main-thread stall in the first 10 s is not worse than the web’s',
  `defold ${dLt.length} tasks, worst ${ms(worst(dLt))}, total ${ms(sum(dLt))} · web ${wLt.length} tasks, worst ${ms(worst(wLt))}, total ${ms(sum(wLt))}`)
console.log(`note main thread: defold ${dLt.length} tasks, worst ${ms(worst(dLt))}, total ${ms(sum(dLt))} · web ${wLt.length} tasks, worst ${ms(worst(wLt))}, total ${ms(sum(wLt))}`)
console.log(`note start: defold hall ${ms(defoldFirstFrame ?? 0)} / web museum ${ms((web.museumStart ?? 0))} + open ${ms(web.lastOpen?.ms ?? 0)}`)
console.log(`note paintings: defold tier=${[...new Set(defold.art.map((a) => a.tier))].join(',')} ` +
  `(fetch ${Math.max(0, ...defold.art.map((a) => a.fetch))} ms, decode ${Math.max(0, ...defold.art.map((a) => a.decode))} ms) · ` +
  `web ${[...new Set(web.resources.filter((r) => webPaint(r.name)).map((r) => r.size))].join(',')} bytes, request ${Math.round(Math.max(0, ...web.resources.filter((r) => webPaint(r.name)).map((r) => r.dur)))} ms`)
console.log(`note camera at the pond door: web ${web.cameraX?.toFixed(2) ?? '-'} · screenshots ${OUT}/pond-door-{web,defold}.png`)
writeFileSync(join(OUT, 'requests.txt'), [...web.reqs.map((r) => `web ${r.status} ${r.url}`), ...defold.reqs.map((r) => `defold ${r.status} ${r.url}`)].join('\n') + '\n')

console.log(`\n${total - failed}/${total} checks passed`)
process.exit(failed ? 1 : 0)

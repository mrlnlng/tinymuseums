// Line C evidence: opening a talk must not fetch pieces/npc-<id>-<sheet>.png any more. Each bundle is
// opened twice per shape: the talk card (tap an NPC in the hall) and a door guide's card (the test-only
// ?guide=<id> hook, since the live bootstrap doors carry no guide). The talk-card run also reports the
// wall-clock tap-to-face time and the face work the old path timed (fetch + decode + Lua crop).
// Usage: node scripts/lab-npc-face.mjs [after-bundle] [before-bundle]   (BEFORE=... also works)
//   bundle defaults to dist/html5-hooks/TinyMuseums; without a before bundle only the after checks run.
import { createServer, request as httpRequest } from 'node:http'
import { mkdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const app = fileURLToPath(new URL('..', import.meta.url))
const out = join(app, 'out/npc-face')
mkdirSync(out, { recursive: true })
const after = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const before = process.argv[3] ?? process.env.BEFORE ?? null
const PORT = 8096
const WEB = 'http://127.0.0.1:3000'
const SITE = `http://127.0.0.1:${PORT}`
const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.ogg': 'audio/ogg',
}

function serve(root) {
  const proxy = (req, res) => {
    const target = new URL(req.url, WEB)
    const up = httpRequest(target, { method: req.method, headers: { ...req.headers, host: target.host } }, (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers)
      r.pipe(res)
    })
    up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end() })
    req.pipe(up)
  }
  return createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x')
    if (u.pathname.startsWith('/api/')) return proxy(req, res)
    let path = normalize(decodeURIComponent(u.pathname)).replace(/^(\.\.[/\\])+/, '')
    if (path.endsWith('/')) path += 'index.html'
    try {
      const data = await readFile(join(root, path))
      res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'content-length': data.length })
      res.end(data)
    } catch { proxy(req, res) }
  })
}

const SIZES = {
  phone: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true },
  desktop: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 },
}
const KIND = process.env.KIND ?? 'npctalk'
const VIEWS = (process.env.ONLY ?? 'phone,desktop').split(',')
const FACE_RE = /TM_FACE (npctalk|guidetalk) (\w+) (-?[\d.]+)/
const NPC_RE = /\/pieces\/npc-[^/]+\.png/

const rows = []
const check = (ok, what, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${detail ? ' — ' + detail : ''}`); if (!ok) process.exitCode = 1 }

async function run(bundle, vp, shape, side) {
  const server = serve(bundle)
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(PORT, '127.0.0.1', ok) })
  const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--autoplay-policy=no-user-gesture-required'] })
  const ctx = await browser.newContext(SIZES[vp])
  const page = await ctx.newPage()
  const lines = [], reqs = []
  page.on('console', (m) => lines.push({ t: Date.now(), text: m.text() }))
  page.on('pageerror', (e) => lines.push({ t: Date.now(), text: 'pageerror ' + e }))
  page.on('request', (r) => reqs.push({ t: Date.now(), url: r.url() }))
  const since = (t0, re) => lines.filter((l) => l.t >= t0 && re.test(l.text))
  const waitFor = async (t0, re, ms) => {
    const end = Date.now() + ms
    while (Date.now() < end) { const l = since(t0, re).at(-1); if (l) return l; await page.waitForTimeout(50) }
    return null
  }
  let result = null
  try {
    await page.goto(`${SITE}/?tm=1${shape === 'guidetalk' ? '&guide=moss' : process.env.TALK ? '&talk=' + process.env.TALK : ''}`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await waitFor(0, /TM_LANDING open/, 30000)
    await page.keyboard.press('Enter')
    await waitFor(0, /TM_INTRO done|TM_ROOM enter hall/, 30000)
    if (shape === 'guidetalk') {
      const card = await waitFor(0, /TM_GUIDE card/, 15000)
      const face = await waitFor(0, FACE_RE, 15000)
      const size = await waitFor(0, /TM_FACE size/, 3000)
      if (process.env.DEBUG) console.log(lines.filter((l) => /TM_FACE|TM_GUIDE/.test(l.text)).map((l) => l.text).join('\n'))
      if (face) await page.screenshot({ path: join(out, `${side}-${vp}-${shape}.png`) })
      const start = card ? card.t : face?.t
      const window = reqs.filter((r) => start && r.t >= start && r.t <= (face?.t ?? start) + 1000 && NPC_RE.test(r.url))
      result = { face, card, size, npcReqs: window, faceWork: face ? Number(FACE_RE.exec(face.text)[3]) : null, wall: face && card ? face.t - card.t : null }
    } else {
      // Wait for a drawn, sheet-ready NPC and a quiet request log; TM_NPC face (npcs.script test hook)
      // gives the clickable box in CSS px from the canvas's top-left, so the tap lands on the face.
      const end = Date.now() + 20000
      let pick = null
      while (Date.now() < end) {
        const faces = since(0, /TM_NPC face (\w+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
        const ready = new Set(since(0, /TM_NPC ready (\w+)/).map((l) => /ready (\w+)/.exec(l.text)[1]))
        for (let i = faces.length - 1; i >= 0 && !pick; i--) {
          const m = /TM_NPC face (\w+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(faces[i].text)
          if (ready.has(m[1])) pick = { id: m[1], x: Number(m[2]), y: Number(m[3]), w: Number(m[4]), h: Number(m[5]), at: faces[i].t }
        }
        const lastNpc = reqs.filter((r) => NPC_RE.test(r.url)).at(-1)
        if (pick && (!lastNpc || Date.now() - lastNpc.t > 1500)) break
        await page.waitForTimeout(100)
      }
      if (!pick) throw new Error('no ready NPC appeared')
      const rect = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y } })
      // NpcHit boxes are in the game's layout CSS px. A coarse landscape phone lays the page out
      // VIRTUAL_HEIGHT tall and shrinks the whole picture (lua/screen_scale.lua): layout px * s = page px.
      const { width: vw, height: vh } = SIZES[vp].viewport
      const layout = SIZES[vp].hasTouch && vw > vh && vh < 600 ? Math.max(0.45, vh / 600) : 1
      const at = { x: rect.x + pick.x * layout, y: rect.y + pick.y * layout }
      const tapAt = Date.now()
      if (SIZES[vp].hasTouch) await page.touchscreen.tap(Math.round(at.x), Math.round(at.y))
      else { await page.mouse.move(Math.round(at.x), Math.round(at.y)); await page.mouse.down(); await page.waitForTimeout(100); await page.mouse.up() }
      const openLine = await waitFor(tapAt, /TM_TALK open (\w+)/, 8000)
      if (!openLine && process.env.DEBUG) {
        console.log(`tap ${pick.id} box ${pick.x.toFixed(1)},${pick.y.toFixed(1)} ${pick.w.toFixed(1)}x${pick.h.toFixed(1)} at ${at.x.toFixed(0)},${at.y.toFixed(0)}`)
        console.log(lines.filter((l) => l.t >= tapAt).map((l) => l.text).slice(-20).join('\n'))
      }
      const face = await waitFor(tapAt, FACE_RE, 15000)
      if (face) await page.screenshot({ path: join(out, `${side}-${vp}-${shape}.png`) })
      const npcReqs = reqs.filter((r) => r.t >= tapAt && r.t <= (face?.t ?? tapAt) + 1000 && NPC_RE.test(r.url))
      result = { pick, openLine, face, size: since(0, /TM_FACE size/).at(-1), npcReqs, faceWork: face ? Number(FACE_RE.exec(face.text)[3]) : null, wall: face ? face.t - tapAt : null }
    }
  } catch (e) { result = { error: String(e) } }
  await ctx.close()
  await browser.close()
  server.close()
  return result
}

for (const vp of VIEWS) {
  for (const [side, bundle] of [['after', after], ['before', before]]) {
    if (!bundle) continue
    const r = await run(bundle, vp, KIND, side)
    const label = `${side} ${vp} ${KIND}`
    if (r.error) { check(false, `${label} ran`, r.error); continue }
    const npc = r.pick?.id ?? (r.face ? FACE_RE.exec(r.face.text)[2] : '-')
    const found = r.npcReqs.map((q) => q.url.replace(SITE, ''))
    const faceAt = r.face?.t
    const wall = r.wall == null ? 'n/a' : `${Math.round(r.wall)} ms`
    const work = r.faceWork == null ? (KIND === 'guidetalk' ? 'no baked guide face (placeholder)' : 'n/a') : `${r.faceWork.toFixed(1)} ms`
    if (r.size) console.log(`${label} ${r.size.text}`)
    console.log(`${label}: npc ${npc}${r.openLine ? ' ' + r.openLine.text.replace('TM_TALK open ', '') : ''}  tap->face ${wall}  face work ${work}  npc-*.png in window: ${found.length ? found.join(', ') : 'none'}`)
    rows.push({ side, vp, npc, wall: r.wall, faceWork: r.faceWork, found })
    if (side === 'after') check(found.length === 0, `${label}: no npc-*.png request while the talk opens`, found.join(', '))
    else check(found.length > 0, `${label}: the old path did fetch a portrait`, found.length ? '' : 'none caught (window too tight?)')
  }
}

console.log('\nsummary')
for (const r of rows) console.log(`${r.side.padEnd(6)} ${r.vp.padEnd(7)} ${KIND.padEnd(9)} ${(r.wall == null ? '-' : Math.round(r.wall) + ' ms').padEnd(8)} face work ${r.faceWork == null ? '-' : r.faceWork.toFixed(1)} ms  ${r.found.length} fetch(es)`)

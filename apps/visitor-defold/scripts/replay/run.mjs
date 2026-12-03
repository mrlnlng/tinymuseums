// Replay runner: drives every finding's steps on the web and the Defold build with real input, at
// d1080 / se / ph, and writes side-by-side evidence. See CONTRACT.md (fixed) for the area format.
//
// Usage:
//   node scripts/replay/run.mjs [--build <abs TinyMuseums dir>] [--areas room,pond] [--ids R2-1,R2-4]
//                               [--sizes se,ph] [--out <abs dir>] [--jobs 3]
//
// Per ID and size both sides run at the same time in their own browser context: `run(P, ev)` once
// with P.side 'web' and once with 'defold'. Output:
//   <out>/<ID>/<size>/{web,defold}-<label>.png     stills (bursts: -<label>-NN.png)
//   <out>/<ID>/<size>/sheet-<label>.png             web left, Defold right, labelled
//   <out>/manifest.json, <out>/index.html
//
// `ev` has the contract's snap/burst/note plus optional helpers (areas may ignore them):
//   ev.sleep(ms)
//   ev.tap(x, y, hold=80, after=250) page px; mouse on d1080, a held CDP touch on phones; waits `after` ms
//   ev.click(x, y, hold)           always the mouse (hover/cursor checks on desktop)
//   ev.tapRect(r)                  centre of a rect from ev.find
//   ev.find(name, sel, opts)       web: the element's page rect from the DOM, remembered relative to the
//                                  stage (.screen). Defold: waits for the web's rect and returns the same
//                                  offset from its canvas (the GUI is laid out in the web's CSS px), so a
//                                  press lands where the web has the control. opts.text filters by text,
//                                  opts.optional returns null instead of throwing; the web polls up to
//                                  opts.wait ms (default 5000) for the element to appear.
//   ev.key(k, hold=90)             a real keydown/keyup with a hold
//   ev.walk('right'|'left', ms)    holds the arrow key; updates the shared camera estimate
//   ev.cam()                       camera x estimate (same on both sides: same holds -> same camera,
//                                  measured equal on both sides at every size); web also notes its real x
//   ev.walkTo(x)                   arrow-key holds of at most 3 s with pauses (the hall streams in pages;
//                                  one long hold outruns it) until the estimate reaches x
//   ev.tapWorld(x, y, hold, after) tap a world point using the estimate
//   ev.wheel(dx, dy, n=1, gap=16)  real mouse wheel events at the stage centre
//   ev.drag(from, to, steps, ms)   mouse drag on d1080, touch drag on phones
//   ev.stage()                     the stage rect (web .screen, Defold canvas) in page px
//   ev.reload()                    reload the page (for boot/loading steps); the camera estimate resets
//   ev.requests                    [{t, method, url, body}] /api/ requests seen since open (both sides)
//   ev.inputs()                    visible <input>/<textarea> rects on the page (both sides; Defold's are its
//                                  HTML text fields), as a short string for notes
//   ev.touch                       true on se/ph
import { mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, dirname, basename } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith('--') ? [...a, [v.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : 'true']] : a), []))
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
const BUILD = args.build ?? '/home/shan/tiny-museum/.claude/worktrees/p2-fix2/apps/visitor-defold/dist/html5/TinyMuseums'
const OUTDIR = args.out ?? `/home/shan/tiny-museum/apps/visitor-defold/out/parity-fix-2/replay/${stamp}`
const JOBS = Math.max(1, Number(args.jobs ?? 3))
const SIZES = (args.sizes ?? 'd1080,se,ph').split(',')
const IDS = args.ids ? new Set(args.ids.split(',')) : null
const SIDE_TIMEOUT = Number(args.timeout ?? 300000)
mkdirSync(OUTDIR, { recursive: true })
process.env.OUT ??= join(OUTDIR, '.lib')
const { launch, open, VP, WEB } = await import('../verify-lib.mjs')
const { view, toScreenV } = await import('./lib-a3.mjs')

const areaNames = args.areas ? args.areas.split(',') : readdirSync(join(HERE, 'areas')).filter((f) => f.endsWith('.mjs')).map((f) => f.slice(0, -4))
const jobs = []
for (const name of areaNames) {
  const file = join(HERE, 'areas', name + '.mjs')
  if (!existsSync(file)) { console.error(`no area file ${file}`); process.exit(2) }
  const mod = await import(pathToFileURL(file).href)
  for (const [id, step] of Object.entries(mod.steps)) {
    if (IDS && !IDS.has(id)) continue
    for (const size of step.sizes ?? ['d1080', 'se', 'ph']) if (SIZES.includes(size)) jobs.push({ area: mod.area ?? name, id, size, step })
  }
}
if (!jobs.length) { console.error('nothing to run'); process.exit(2) }

// Camera model from the arrow-key calibration (web and Defold equal within 0.07 at every size):
// 3.4 world units per held second, the first hold loses the start-up, and the left bound clamps.
const WALK = { speed: 3.4, d1080: { c0: 0.95, first: -1.33, min: 0.95 }, se: { c0: 0, first: -0.72, min: -2.94 }, ph: { c0: 0, first: -0.72, min: -2.94 } }
const safe = (s) => String(s).replace(/[^\w.-]+/g, '-').slice(0, 60)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function makeShared() {
  const map = new Map(), waiters = new Map()
  let failed = null
  return {
    put(k, v) { map.set(k, v); for (const w of waiters.get(k) ?? []) w.resolve(v); waiters.delete(k) },
    fail(e) { failed = e; for (const ws of waiters.values()) for (const w of ws) w.reject(new Error('web side failed before providing this: ' + e.message)); waiters.clear() },
    get(k, ms = 90000) {
      if (map.has(k)) return Promise.resolve(map.get(k))
      if (failed) return Promise.reject(new Error('web side failed before providing ' + k + ': ' + failed.message))
      return new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error(`web side never located "${k}"`)), ms)
        const w = { resolve: (v) => { clearTimeout(t); resolve(v) }, reject: (e) => { clearTimeout(t); reject(e) } }
        waiters.set(k, [...(waiters.get(k) ?? []), w])
      })
    },
  }
}

function makeEv(P, dir, rec, shared) {
  const touch = !!VP[P.vp].hasTouch
  const W = WALK[P.vp] ?? WALK.ph
  const est = { c: W.c0, moved: false }
  const t0 = Date.now()
  const requests = []
  P.page.on('request', (r) => { const u = r.url(); if (/\/api\//.test(u)) requests.push({ t: Date.now() - t0, method: r.method(), url: u.replace(WEB, '').replace(/^.*\/__defold/, ''), body: r.method() === 'POST' ? (r.postData() ?? '').slice(0, 300) : '' }) })
  const stage = async () => P.page.evaluate((side) => {
    const e = side === 'web' ? (document.querySelector('.screen') ?? document.querySelector('canvas')) : document.querySelector('canvas')
    const r = e ? e.getBoundingClientRect() : { x: 0, y: 0, width: innerWidth, height: innerHeight }
    return { x: r.x, y: r.y, w: r.width, h: r.height }
  }, P.side)
  // The real camera x: the web's perf snapshot; Defold's TM_TAP from a tap on the canvas's top centre.
  const realCam = async () => P.side === 'web' ? P.page.evaluate(() => window.__tmPerf?.snapshot().cameraX).catch(() => undefined) : (await view(P))?.cx
  const ev = {
    touch, requests, side: P.side,
    sleep,
    note(t) { rec.notes.push(String(t)) },
    async snap(label) {
      const f = `${P.side}-${safe(label)}.png`
      await P.page.screenshot({ path: join(dir, f), scale: 'css' })
      rec.files.push(f); rec.labels.push({ label: safe(label), kind: 'still', files: [f] })
    },
    async burst(label, n = 12, ms = 80) {
      const files = [], times = [], s = Date.now()
      for (let i = 0; i < n; i++) {
        const f = `${P.side}-${safe(label)}-${String(i).padStart(2, '0')}.png`
        times.push(Date.now() - s)
        await P.page.screenshot({ path: join(dir, f), scale: 'css' })
        files.push(f)
        const wait = s + (i + 1) * ms - Date.now(); if (wait > 0) await sleep(wait)
      }
      rec.files.push(...files); rec.labels.push({ label: safe(label), kind: 'burst', files, times })
    },
    stage,
    async tap(x, y, hold = 80, after = 250) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error(`bad tap point ${x},${y}`)
      if (touch) {
        P.cdp ??= await P.ctx.newCDPSession(P.page)
        await P.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
        await sleep(hold)
        await P.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      } else {
        await P.page.mouse.move(x, y); await P.page.mouse.down(); if (hold) await sleep(hold); await P.page.mouse.up()
      }
      if (after) await sleep(after)
    },
    async click(x, y, hold = 80) { await P.page.mouse.move(x, y); await P.page.mouse.down(); if (hold) await sleep(hold); await P.page.mouse.up(); await sleep(250) },
    async tapRect(r, hold, after) { await ev.tap(r.x + r.w / 2, r.y + r.h / 2, hold, after) },
    async inputs() {
      return P.page.evaluate(() => [...document.querySelectorAll('input, textarea')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden' }).map((e) => { const b = e.getBoundingClientRect(); return `${e.id || e.getAttribute('aria-label') || e.tagName.toLowerCase()}@${b.x.toFixed(0)},${b.y.toFixed(0)} ${b.width.toFixed(0)}x${b.height.toFixed(0)} value="${(e.value || '').slice(0, 30)}"${document.activeElement === e ? ' (focused)' : ''}` }).join('; ') || 'none')
    },
    async find(name, sel, opts = {}) {
      if (P.side === 'web') {
        const look = () => P.page.evaluate(([sel, text]) => {
          const els = [...document.querySelectorAll(sel)].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && (!text || (e.textContent || e.value || e.getAttribute('aria-label') || '').toLowerCase().includes(text.toLowerCase())) })
          if (!els.length) return null
          const b = els[0].getBoundingClientRect()
          return { x: b.x, y: b.y, w: b.width, h: b.height }
        }, [sel, opts.text ?? null])
        let r = await look()
        for (const end = Date.now() + (opts.wait ?? 5000); !r && Date.now() < end;) { await sleep(200); r = await look() }
        if (!r) {
          if (opts.optional) { shared.put(name, null); return null }
          throw new Error(`web: no visible element for "${name}" (${sel}${opts.text ? ' text=' + opts.text : ''})`)
        }
        const st = await stage()
        shared.put(name, { x: r.x - st.x, y: r.y - st.y, w: r.w, h: r.h })
        return { ...r, cx: r.x + r.w / 2, cy: r.y + r.h / 2 }
      }
      const rel = await shared.get(name)
      if (!rel) { if (opts.optional) return null; throw new Error(`defold: web had no "${name}"`) }
      const st = await stage()
      const r = { x: st.x + rel.x, y: st.y + rel.y, w: rel.w, h: rel.h }
      return { ...r, cx: r.x + r.w / 2, cy: r.y + r.h / 2 }
    },
    async key(k, hold = 90) { await P.page.keyboard.down(k); if (hold) await sleep(hold); await P.page.keyboard.up(k); await sleep(150) },
    async walk(dir, ms) {
      const k = dir === 'left' ? 'ArrowLeft' : 'ArrowRight'
      await P.page.keyboard.down(k); await sleep(ms); await P.page.keyboard.up(k)
      const d = W ? (WALK.speed * ms) / 1000 : 0
      // The first hold from rest loses the start-up (about 0.6 units on phones, measured both ways).
      if (dir === 'left') { est.c = Math.max(W.min, est.c - d + (est.moved ? 0 : 0.6)); est.moved = true }
      else { est.c = (est.moved ? est.c : W.first) + d; est.moved = true }
      await sleep(1500)
      return est.c
    },
    async cam() {
      const real = await realCam()
      if (Number.isFinite(real)) rec.notes.push(`${P.side} camera ${real.toFixed(2)} (estimate ${est.c.toFixed(2)})`)
      return est.c
    },
    async walkTo(x, seg = 3000) {
      for (let i = 0; i < 80; i++) {
        const from = est.moved ? est.c : (x > est.c ? W.first : est.c)
        const d = x - from
        if (Math.abs(d) < 0.15 || (d < 0 && est.c <= W.min + 0.01)) break
        // Near the left bound hold on past it: the camera clamps there, so both sides end at the bound.
        const extra = d < 0 ? (est.moved ? 0 : 180) + (x <= W.min + 0.3 ? 800 : 0) : 0
        await ev.walk(d > 0 ? 'right' : 'left', Math.min(seg, (Math.abs(d) / WALK.speed) * 1000 + extra))
      }
      // Locating only: a side whose real camera stops short of the same holds (a slow web hall under load,
      // Defold's own walk) walks the remainder against its real camera (noted). A camera that no longer
      // moves is at a bound: both sides end there.
      let last
      for (let i = 0; i < 4; i++) {
        const real = await realCam()
        if (!Number.isFinite(real) || Math.abs(real - est.c) < 0.3 || (last !== undefined && Math.abs(real - last) < 0.05)) break
        last = real
        const k = real < est.c ? 'ArrowRight' : 'ArrowLeft'
        const ms = Math.min(3000, (Math.abs(est.c - real) / WALK.speed) * 1000 + 150)
        rec.notes.push(`${P.side} camera ${real.toFixed(2)} off the estimate ${est.c.toFixed(2)}: correction ${k} ${ms.toFixed(0)} ms`)
        await P.page.keyboard.down(k); await sleep(ms); await P.page.keyboard.up(k); await sleep(1500)
      }
      return ev.cam()
    },
    async tapWorld(x, y, hold, after) {
      // Defold: the measured view (camera and scale from two TM_TAP reads); the web: its perf camera.
      const V = P.side === 'defold' && await view(P)
      if (V) { const s = toScreenV(V, x, y); await ev.tap(s.x, s.y, hold, after); return s }
      const c = (P.side === 'web' && await realCam()) || await ev.cam()
      const st = await stage()
      P.rect = st
      const s = P.toScreen(x, y, c)
      await ev.tap(s.x, s.y, hold, after)
      return s
    },
    async wheel(dx, dy, n = 1, gap = 16) {
      const st = await stage()
      await P.page.mouse.move(st.x + st.w / 2, st.y + st.h / 2)
      for (let i = 0; i < n; i++) { await P.page.mouse.wheel(dx, dy); if (gap) await sleep(gap) }
      await sleep(400)
    },
    async drag(from, to, steps = 10, ms = 400) {
      if (touch) {
        P.cdp ??= await P.ctx.newCDPSession(P.page)
        await P.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from.x, y: from.y }] })
        for (let i = 1; i <= steps; i++) {
          await sleep(ms / steps)
          await P.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + (to.x - from.x) * i / steps, y: from.y + (to.y - from.y) * i / steps }] })
        }
        await P.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      } else {
        await P.page.mouse.move(from.x, from.y); await P.page.mouse.down()
        for (let i = 1; i <= steps; i++) { await sleep(ms / steps); await P.page.mouse.move(from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps) }
        await P.page.mouse.up()
      }
      await sleep(300)
    },
    async reload() {
      est.c = W.c0; est.moved = false
      await P.page.reload({ waitUntil: 'commit', timeout: 120000 })
    },
  }
  return ev
}

async function runSide(browser, job, side, dir, shared) {
  const rec = { status: 'ran', error: null, notes: [], files: [], labels: [] }
  let P
  try {
    P = await open(browser, side, job.size, { bundle: BUILD, museum: true, settle: side === 'defold' ? 14000 : 10000 })
    P.vp = job.size
    // Several pages share one browser (web, Defold, the sheet maker); without this a page can lose window
    // focus mid-step, and the web drops held arrow keys and closes chat on blur.
    P.cdp = await P.ctx.newCDPSession(P.page)
    await P.cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {})
    if (side === 'web') {
      // The dev server can be slow to hand out the hall under load: wait for the scene, not a fixed time.
      const t = Date.now()
      const ok = await P.page.waitForFunction(() => {
        if (!window.__tmPerf?.snapshot || !Number.isFinite(window.__tmPerf.snapshot().cameraX)) return false
        return ![...document.querySelectorAll('body *')].some((e) => e.childElementCount === 0 && /Opening the doors/i.test(e.textContent || '') && e.getBoundingClientRect().width > 0)
      }, null, { timeout: 90000, polling: 250 }).then(() => true).catch(() => false)
      if (!ok) throw new Error('web hall never became ready (curtain still up after 90 s)')
      if (Date.now() - t > 1000) rec.notes.push(`web hall needed ${((Date.now() - t) / 1000).toFixed(1)} s more than the settle`)
      await sleep(1500)
    }
    await P.page.evaluate(() => { const c = document.querySelector('#canvas, canvas'); if (c) c.focus() }).catch(() => {})
    const ev = makeEv(P, dir, rec, shared)
    P.note = ev.note
    await Promise.race([
      job.step.run(P, ev),
      sleep(SIDE_TIMEOUT).then(() => { throw new Error(`timed out after ${SIDE_TIMEOUT} ms`) }),
    ])
  } catch (e) {
    rec.status = 'error'
    rec.error = String(e?.stack ?? e).split('\n').slice(0, 3).join(' | ')
    if (side === 'web') shared.fail(e)
    if (P) await P.page.screenshot({ path: join(dir, `${side}-at-error.png`), scale: 'css' }).then(() => { rec.files.push(`${side}-at-error.png`); rec.labels.push({ label: 'at-error', kind: 'still', files: [`${side}-at-error.png`] }) }).catch(() => {})
  }
  if (P) {
    const errs = P.lines.filter(([, t]) => /^pageerror/.test(t)).map(([, t]) => t.slice(0, 200))
    if (errs.length) rec.notes.push(`page errors: ${errs.slice(0, 3).join(' / ')}`)
    const who = [...new Set(P.lines.map(([, t]) => t).filter((t) => /^TM_(POND member|MEMBER) /.test(t)))]
    if (who.length) rec.notes.push(`signed in as: ${who.join(' / ')}`)
    await P.ctx.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
    await P.page.goto('about:blank').catch(() => {})
    await P.ctx.close().catch(() => {})
  }
  return rec
}

const toData = (f) => 'data:image/png;base64,' + readFileSync(f).toString('base64')
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

async function sheets(page, job, dir, web, defold) {
  const order = []
  for (const l of [...web.labels, ...defold.labels]) if (!order.includes(l.label)) order.push(l.label)
  const out = []
  const { width: VW } = VP[job.size].viewport
  for (const label of order) {
    const w = web.labels.find((l) => l.label === label), d = defold.labels.find((l) => l.label === label)
    const kind = (w ?? d).kind
    const cell = (l, i, col) => {
      const f = l?.files[i]
      return f && existsSync(join(dir, f)) ? `<img src="${toData(join(dir, f))}" style="width:${col}px">` : `<div class="miss" style="width:${col}px">no ${l ? 'frame' : 'capture'}</div>`
    }
    let body
    if (kind === 'still') {
      const col = Math.min(VW, 960)
      body = `<div class="row"><div><h2>web</h2>${cell(w, 0, col)}</div><div><h2>Defold</h2>${cell(d, 0, col)}</div></div>`
    } else {
      const col = Math.min(VW, 480)
      const n = Math.max(w?.files.length ?? 0, d?.files.length ?? 0)
      let rows = `<div class="row"><div class="t"></div><div style="width:${col}px"><h2>web</h2></div><div style="width:${col}px"><h2>Defold</h2></div></div>`
      for (let i = 0; i < n; i++) rows += `<div class="row"><div class="t">#${i}<br>${w?.times?.[i] ?? '-'} / ${d?.times?.[i] ?? '-'} ms</div>${cell(w, i, col)}${cell(d, i, col)}</div>`
      body = rows
    }
    const html = `<!doctype html><html><head><style>
      body{margin:0;padding:12px;background:#1b1b1f;color:#eee;font:14px system-ui,sans-serif;display:inline-block}
      h1{font-size:16px;margin:0 0 8px} h2{font-size:13px;margin:0 0 4px;color:#9cf}
      .row{display:flex;gap:10px;margin-bottom:8px;align-items:flex-start} .row img{display:block;border:1px solid #444}
      .miss{height:120px;display:flex;align-items:center;justify-content:center;background:#422;color:#f99;border:1px solid #844}
      .t{width:70px;font-size:11px;color:#aaa}
    </style></head><body><h1>${esc(job.id)} · ${esc(job.size)} · ${esc(label)}${kind === 'burst' ? ' (burst)' : ''} — ${esc(job.step.title ?? '')}</h1>${body}</body></html>`
    await page.setContent(html, { waitUntil: 'load' })
    await page.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 30000 }).catch(() => {})
    const box = await page.evaluate(() => { const b = document.body.getBoundingClientRect(); return { w: Math.ceil(b.width), h: Math.ceil(b.height) } })
    await page.setViewportSize({ width: Math.max(400, box.w), height: Math.min(Math.max(200, box.h), 16000) })
    const f = `sheet-${label}.png`
    await page.screenshot({ path: join(dir, f), fullPage: true })
    out.push(f)
  }
  return out
}

// verify-lib's Defold route handler can reject after its context closed (a media fetch in flight);
// that must not end the whole run.
process.on('unhandledRejection', (e) => {
  // ECONNRESET: the dev server dropped a proxied media fetch; the page simply misses that file.
  if (/Request context disposed|Target page, context or browser has been closed|TargetClosed|ECONNRESET/.test(String(e?.message ?? e))) { console.log('ignored route error: ' + String(e?.message ?? e).split('\n')[0]); return }
  console.error('unhandled rejection:', e); process.exitCode = 1
})

const results = []
let next = 0, done = 0
async function worker() {
  const browser = await launch()
  const sheetCtx = await browser.newContext({ viewport: { width: 1200, height: 800 } })
  const sheetPage = await sheetCtx.newPage()
  try {
    while (next < jobs.length) {
      const job = jobs[next++]
      const dir = join(OUTDIR, job.id, job.size)
      mkdirSync(dir, { recursive: true })
      const shared = makeShared()
      const t = Date.now()
      const [web, defold] = await Promise.all([runSide(browser, job, 'web', dir, shared), runSide(browser, job, 'defold', dir, shared)])
      let sheetFiles = []
      try { sheetFiles = await sheets(sheetPage, job, dir, web, defold) } catch (e) { web.notes.push('sheet failed: ' + e.message) }
      const status = web.status === 'error' || defold.status === 'error' ? 'error' : 'ran'
      results.push({ id: job.id, area: job.area, title: job.step.title ?? '', size: job.size, motion: !!job.step.motion, status,
        error: { web: web.error, defold: defold.error }, notes: { web: web.notes, defold: defold.notes },
        files: { web: web.files, defold: defold.files, sheets: sheetFiles }, ms: Date.now() - t })
      done++
      console.log(`[${done}/${jobs.length}] ${job.id} ${job.size} ${status}${status === 'error' ? ' — ' + (web.error ? 'web: ' + web.error.slice(0, 160) : '') + (defold.error ? ' defold: ' + defold.error.slice(0, 160) : '') : ''} (${((Date.now() - t) / 1000).toFixed(0)} s)`)
      writeManifest()
    }
  } finally { await browser.close().catch(() => {}) }
}

const SIZE_ORDER = ['d1080', 'se', 'ph']
const idKey = (id) => { const m = /^([A-Z]+)(\d*)-(\d+)$/.exec(id); return m ? [m[1], Number(m[3])] : [id, 0] }
function sorted() {
  return [...results].sort((a, b) => { const [pa, na] = idKey(a.id), [pb, nb] = idKey(b.id); return a.area.localeCompare(b.area) || pa.localeCompare(pb) || na - nb || SIZE_ORDER.indexOf(a.size) - SIZE_ORDER.indexOf(b.size) })
}
function writeManifest() {
  const items = sorted()
  const summary = { pairs: jobs.length, finished: items.length, ran: items.filter((r) => r.status === 'ran').length, error: items.filter((r) => r.status === 'error').length }
  writeFileSync(join(OUTDIR, 'manifest.json'), JSON.stringify({ build: BUILD, web: WEB, out: OUTDIR, started: stamp, updated: new Date().toISOString(), areas: areaNames, sizes: SIZES, summary, items }, null, 2))
  const byId = new Map()
  for (const r of items) byId.set(r.id, [...(byId.get(r.id) ?? []), r])
  let html = `<!doctype html><html><head><meta charset="utf-8"><title>Replay ${esc(stamp)}</title><style>
    body{font:14px system-ui,sans-serif;background:#111;color:#ddd;margin:0;padding:16px}
    a{color:#9cf} h2{margin:28px 0 4px;border-top:1px solid #333;padding-top:12px} h3{margin:12px 0 4px;font-size:14px}
    .ran{color:#8d8}.error{color:#f77} .err{color:#f99;white-space:pre-wrap;font:12px monospace}
    .notes{font-size:12px;color:#bbb;margin:2px 0 6px} .sheets img{max-width:100%;border:1px solid #333;margin:4px 0;display:block}
    nav a{margin-right:8px}
  </style></head><body><h1>Replay ${esc(stamp)}</h1>
  <p>Build: ${esc(BUILD)} · web: ${esc(WEB)} · ${summary.finished}/${summary.pairs} ID/size pairs, ${summary.ran} ran, ${summary.error} errored</p><nav>`
  for (const id of byId.keys()) html += `<a href="#${esc(id)}" class="${byId.get(id).some((r) => r.status === 'error') ? 'error' : 'ran'}">${esc(id)}</a>`
  html += '</nav>'
  for (const [id, rs] of byId) {
    html += `<h2 id="${esc(id)}">${esc(id)} — ${esc(rs[0].title)} <small>(${esc(rs[0].area)})</small></h2>`
    for (const r of rs) {
      html += `<h3>${esc(r.size)} <span class="${r.status}">${r.status}</span></h3>`
      for (const s of ['web', 'defold']) {
        if (r.error[s]) html += `<div class="err">${s}: ${esc(r.error[s])}</div>`
        if (r.notes[s].length) html += `<div class="notes"><b>${s}:</b> ${r.notes[s].map(esc).join('<br>')}</div>`
      }
      html += '<div class="sheets">' + r.files.sheets.map((f) => `<a href="${esc(`${r.id}/${r.size}/${f}`)}"><img loading="lazy" src="${esc(`${r.id}/${r.size}/${f}`)}" alt="${esc(f)}"></a>`).join('') + '</div>'
    }
  }
  writeFileSync(join(OUTDIR, 'index.html'), html + '</body></html>')
  return summary
}

console.log(`replay: ${jobs.length} ID/size pairs, ${JOBS} jobs, build ${BUILD}\nout: ${OUTDIR}`)
const up = await fetch(WEB + '/museum', { method: 'HEAD' }).then((r) => r.status).catch(() => 0)
if (!up) { console.error(`web reference ${WEB} is not answering; not starting (never restarted from here)`); process.exit(3) }
await Promise.all(Array.from({ length: Math.min(JOBS, jobs.length) }, worker))
const s = writeManifest()
const errs = sorted().filter((r) => r.status === 'error')
console.log(`\nSUMMARY: ${s.pairs} ID/size pairs: ${s.ran} ran, ${s.error} errored${errs.length ? '\nerrored: ' + errs.map((r) => r.id + '/' + r.size).join(', ') : ''}\nindex: ${join(OUTDIR, 'index.html')}`)

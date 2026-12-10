// Stress lab for the in-game account flow (apps/visitor-defold): every screen at the sizes the
// owner's players use, a stand-in API with latency/failure switches, edge cases, a seeded monkey and
// measurements for the jank the owner reports. THE LAB DOES NOT FIX GAME CODE.
//
// Usage:
//   node scripts/lab-account-stress.mjs [bundle-dir] [out-dir]
//   LAB_SIZE=844x390 LAB_MONKEY=40 node scripts/lab-account-stress.mjs
//   LAB_SCENARIOS=flow,edges,network node scripts/lab-account-stress.mjs
//
// Switches (server, per run):
//   --latency=0|400|2500     every /api request waits this long
//   --fail=route:status      one status answer for that route (500, 401, ...)
//   --net-fail=route         destroy the socket for that route
//   --me-401                 /api/me answers 401 from now on
//   --slow-me=ms             the first boot /api/me waits this long
// The lab sets its own switches while a scenario runs, so the command-line ones are just a start.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { mkdirSync, writeFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-account-stress')
mkdirSync(out, { recursive: true })
const ONLY = process.env.LAB_SIZE ? process.env.LAB_SIZE.split(',') : null
const SCENARIOS = process.env.LAB_SCENARIOS ? process.env.LAB_SCENARIOS.split(',') : null
const PLAN = process.env.LAB_PLAN
  ? Object.fromEntries(process.env.LAB_PLAN.split(';').map((p) => { const [k, v] = p.split(':'); return [k, v.split(',')] }))
  : null
function enabled(name) {
  if (PLAN) return (PLAN[currentSize] || []).includes(name)
  return !SCENARIOS || SCENARIOS.includes(name)
}
const MONKEY_STEPS = Number(process.env.LAB_MONKEY ?? 300)
const SHOT = process.env.SHOT !== '0'
const PASSWORD = 'good-password-1'
const EMAIL = 'grown@example.test'
const NEW_EMAIL = 'changed@example.test'
const TAKEN = 'taken@example.test'
const MEMBER_ID = '11111111-2222-4333-8444-555555555555'

const SIZES = [
  { label: '390x844', w: 390, h: 844, dpr: 3, touch: true, mobile: true, phone: true, upright: true },
  { label: '360x640', w: 360, h: 640, dpr: 2, touch: true, mobile: true, phone: true, upright: true },
  { label: '667x308', w: 667, h: 308, dpr: 3, touch: true, mobile: true, phone: true },
  { label: '757x283', w: 757, h: 283, dpr: 3, touch: true, mobile: true, phone: true },
  { label: '828x309', w: 828, h: 309, dpr: 3, touch: true, mobile: true, phone: true },
  { label: '844x390', w: 844, h: 390, dpr: 3, touch: true, mobile: true, phone: true },
  { label: '932x430', w: 932, h: 430, dpr: 3, touch: true, mobile: true, phone: true },
  { label: '768x1024', w: 768, h: 1024, dpr: 2, touch: true, mobile: true, tablet: true },
  { label: '1024x768', w: 1024, h: 768, dpr: 2, touch: true, mobile: true, tablet: true },
  { label: '1280x720', w: 1280, h: 720, dpr: 1, touch: false, desktop: true },
  { label: '1366x768', w: 1366, h: 768, dpr: 1, touch: false, desktop: true },
  { label: '1920x1080', w: 1920, h: 1080, dpr: 1, touch: false, desktop: true },
].filter((s) => !ONLY || ONLY.includes(s.label))

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json',
  '.png': 'image/png', '.css': 'text/css', '.ogg': 'audio/ogg', '.svg': 'image/svg+xml', '.ttf': 'font/ttf',
  '.otf': 'font/otf', '.webp': 'image/webp', '.mp3': 'audio/mpeg',
}

// ---------------------------------------------------------------------------------------------------
// The stand-in API (copied from lab-account-ui, with switches). One member, one page: enough for the
// flow and the race scenarios.
// ---------------------------------------------------------------------------------------------------
let member = null
let signedOut = false
let resendCalls = 0
let currentPassword = PASSWORD
const seen = []
const forgot = []
const NET = {
  latency: 0, latencyRoute: '', failRoute: '', failStatus: 500, failLeft: 0, netFailRoute: '',
  me401: false, slowMe: 0, homeOk: false, resend409: false, signUpInvalid: false,
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const routeOf = (path) => path.replace(/^\//, '')

const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  let body = ''
  for await (const chunk of req) body += chunk
  const send = (status, value) => value === undefined
    ? res.writeHead(status).end()
    : res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value))
  if (path.startsWith('/api/')) {
    const route = routeOf(path)
    const rec = { t: Date.now(), method: req.method, path, body, member: req.headers['x-tm-member'] ?? null, status: 0 }
    seen.push(rec)
    if (NET.netFailRoute === route) {
      rec.status = 0
      try { req.socket.destroy() } catch {}
      return
    }
    if (NET.slowMe > 0 && route === 'api/me') await sleep(NET.slowMe)
    else if (NET.latency > 0 && (!NET.latencyRoute || NET.latencyRoute === route)) await sleep(NET.latency)
    if (NET.failLeft > 0 && NET.failRoute === route) {
      NET.failLeft -= 1
      rec.status = NET.failStatus
      return send(NET.failStatus, { error: 'lab_fail' })
    }
    const input = body ? JSON.parse(body) : {}
    const email = typeof input.email === 'string' ? input.email.trim() : ''
    if (route === 'api/me') {
      rec.status = NET.me401 ? 401 : 200
      return send(rec.status, NET.me401 ? { error: 'unauthorized' } : { member: signedOut ? null : member })
    }
    if (route === 'api/me/sign-up') {
      if (input.adult !== true) { rec.status = 400; return send(400, { error: 'age' }) }
      if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { rec.status = 400; return send(400, { error: 'invalid' }) }
      if (!input.password || input.password.length < 8 || input.password.length > 72) { rec.status = 400; return send(400, { error: 'weak_password' }) }
      if (input.password === 'password') { rec.status = 400; return send(400, { error: 'weak_password' }) }
      if (email === TAKEN) { rec.status = 400; return send(400, { error: 'email_taken' }) }
      member = { id: MEMBER_ID, email, emailVerified: false, news: input.news === true, memberSince: '2026-12-08' }
      signedOut = false
      rec.status = 200
      return send(200, { member })
    }
    if (route === 'api/me/sign-in') {
      if (!member || email !== member.email || input.password !== currentPassword) { rec.status = 400; return send(400, { error: 'bad_credentials' }) }
      signedOut = false
      rec.status = 200
      return send(200, { member })
    }
    if (route === 'api/me/sign-out') { signedOut = true; rec.status = 204; return send(204) }
    if (route === 'api/me/password/forgot') { forgot.push(email); rec.status = 202; return send(202) }
    if (route === 'api/me/verify/resend') {
      if (NET.resend409 || member?.emailVerified) { rec.status = 409; return send(409, { error: 'verified' }) }
      resendCalls += 1
      if (resendCalls === 1) { rec.status = 429; return send(429, { error: 'rate_limited' }) }
      rec.status = 204
      return send(204)
    }
    if (route === 'api/me/news') {
      if (!member) { rec.status = 401; return send(401, { error: 'unauthorized' }) }
      if (!member.emailVerified) { rec.status = 409; return send(409, { error: 'unverified' }) }
      member.news = input.on === true
      rec.status = 200
      return send(200, { news: member.news })
    }
    if (route === 'api/me/email') {
      if (!member || input.password !== currentPassword) { rec.status = 400; return send(400, { error: 'bad_credentials' }) }
      if (email === TAKEN) { rec.status = 409; return send(409, { error: 'email_taken' }) }
      if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { rec.status = 400; return send(400, { error: 'invalid' }) }
      member.email = email
      rec.status = 202
      return send(202)
    }
    if (route === 'api/me/password') {
      if (!member || input.current !== currentPassword) { rec.status = 400; return send(400, { error: 'bad_credentials' }) }
      if (input.next === 'password' || !input.next || input.next.length < 8) { rec.status = 400; return send(400, { error: 'weak_password' }) }
      currentPassword = input.next
      rec.status = 204
      return send(204)
    }
    if (route === 'api/me/delete') {
      if (!member || input.password !== currentPassword) { rec.status = 400; return send(400, { error: 'bad_credentials' }) }
      member = null
      signedOut = true
      rec.status = 204
      return send(204)
    }
    if (route === 'api/me/export') { rec.status = 200; return send(200, { member: { id: 'm', email: EMAIL } }) }
    if (route === 'api/me/name') {
      if (req.method === 'PUT' && typeof input.name === 'string') {
        if (input.name.length < 2 || input.name.length > 20) { rec.status = 400; return send(400, { error: 'length' }) }
        if (/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(input.name) || /[^A-Za-z0-9 '\-._]/.test(input.name)) { rec.status = 400; return send(400, { error: 'characters' }) }
        if (/https?:|www\.|@|\d{3}/i.test(input.name)) { rec.status = 400; return send(400, { error: 'contact' }) }
        if (/museum/i.test(input.name)) { rec.status = 400; return send(400, { error: 'reserved' }) }
        member.name = input.name
        rec.status = 200
        return send(200, { name: input.name, chosen: true })
      }
      const n = member?.name ?? 'Mossy Duckling'
      rec.status = 200
      return send(200, { name: n, chosen: Boolean(member?.name) })
    }
    if (route === 'api/wallet') {
      rec.status = 200
      return send(200, { is_member: Boolean(member), balance: 7, items: {}, bait: {}, today: { coin: 0, games: 0, note: 0 } })
    }
    if (route === 'api/rooms/home' && req.method === 'POST') {
      if (NET.homeOk && member) { rec.status = 200; return send(200, { slug: 'cozy', kind: 'personal' }) }
      rec.status = 401
      return send(401, { error: 'unauthorized' })
    }
    rec.status = 404
    return send(404, { error: 'not_found' })
  }
  if (path === '/privacy' || path === '/terms') {
    return res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><title>${path.slice(1)}</title><h1>${path.slice(1)}</h1>`)
  }
  const file = normalize(join(root, path === '/' ? 'index.html' : path))
  if (!file.startsWith(root)) return send(403)
  let data
  try { data = await readFile(file) } catch { return res.writeHead(404).end() }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(data)
})
await new Promise((done) => server.listen(0, '127.0.0.1', done))
const base = `http://127.0.0.1:${server.address().port}/`

const browser = await chromium.launch({
  channel: 'chromium',
  args: process.env.TM_GPU
    ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit']
    : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})

// ---------------------------------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------------------------------
const results = new Map() // `${size}|${scenario}` -> { pass, fail }
const findings = [] // { kind, size, scenario, what, detail, shot }
let currentSize = '', currentScenario = ''
let checks = 0
const scenarioResults = (size, scenario) => {
  const key = `${size}|${scenario}`
  if (!results.has(key)) results.set(key, { size, scenario, pass: 0, fail: 0 })
  return results.get(key)
}
function ok(what, detail = '') {
  checks++
  scenarioResults(currentSize, currentScenario).pass++
  if (process.env.LAB_VERBOSE) console.log(`ok   ${currentSize} ${what}${detail ? ' — ' + detail : ''}`)
}
function bad(kind, what, detail = '', shot = null) {
  checks++; passed = false
  scenarioResults(currentSize, currentScenario).fail++
  findings.push({ kind, size: currentSize, scenario: currentScenario, what, detail, shot })
  console.log(`FAIL ${kind} ${currentSize} [${currentScenario}] ${what}${detail ? ' — ' + detail : ''}${shot ? ` (${shot})` : ''}`)
}
const check = (cond, kind, what, detail = '', shot = null) => cond ? ok(what, detail) : bad(kind, what, detail, shot)

let passed = true
function markFailed() { passed = false }

async function shot(page, name) {
  if (!SHOT) return null
  const file = `${out}/${currentSize}-${name}.png`
  try { await page.screenshot({ path: file, scale: 'css' }) } catch {}
  return file
}

// ---------------------------------------------------------------------------------------------------
// Page-side probes and helpers
// ---------------------------------------------------------------------------------------------------
const evalSafe = async (page, fn, arg) => { try { return await page.evaluate(fn, arg) } catch { return null } }

async function screenInfo(page) {
  const info = await evalSafe(page, () => {
    const c = document.getElementById('canvas')
    if (!c) return null
    const r = c.getBoundingClientRect()
    return {
      canvas: { x: r.x, y: r.y, w: r.width, h: r.height, bw: c.width, bh: c.height },
      screen: window.__tmScreen ? { ...window.__tmScreen } : null,
      vp: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio },
      toolbar: (() => { const t = document.getElementById('tm-toolbar'); return t ? t.className : '' })(),
    }
  })
  return info
}

// The stage the sheet lays itself out in (mirrors lua/screen_scale.lua / lab-home-sheet.mjs).
function stageOf(info) {
  const st = info?.screen || {}
  if (!st.sideways) return { W: info.canvas.w, H: info.canvas.h }
  const s = Math.max(0.45, (st.windowH || info.vp.h) / 600)
  const pw = (st.windowW || info.vp.w) / s
  const ph = (st.windowH || info.vp.h) / s
  const baseMin = Math.min(430, pw - 24, (ph - 24) * 9 / 16)
  return { W: Math.max(baseMin, Math.min(pw - 24, (ph - 24) * 16 / 9)), H: ph - 24 }
}
function toPage(info, r) {
  const { W, H } = stageOf(info)
  const fx = info.canvas.w / W, fy = info.canvas.h / H
  return { x: info.canvas.x + r.x * fx, y: info.canvas.y + r.y * fy, w: r.w * fx, h: r.h * fy, fx, fy }
}

const sleepFrames = (page, n = 2) => page.evaluate((n) => new Promise((done) => {
  const step = () => (n-- > 0 ? requestAnimationFrame(step) : done())
  step()
}), n)
const waitFor = async (fn, ms = 6000, every = 50) => {
  const end = Date.now() + ms
  while (Date.now() < end) { const v = await fn(); if (v) return v; await sleep(every) }
  return null
}

class Session {
  constructor(size, page, ctx) {
    this.size = size
    this.page = page
    this.ctx = ctx
    this.lines = [] // {t, text}
    this.errors = []
    this.inputChecks = 0
    this.shotN = 0
    page.on('console', (m) => {
      const text = m.text().trim()
      this.lines.push({ t: Date.now(), text })
      if (/^ERROR:SCRIPT|^ERROR:GUI|Lua Error|stack traceback|attempt to (index|call|compare|perform)/.test(text)) this.errors.push(text)
    })
    page.on('pageerror', (e) => { this.errors.push(String(e)); this.lines.push({ t: Date.now(), text: 'pageerror ' + e }) })
  }
  last(re, from = 0) { for (let i = this.lines.length - 1; i >= from; i--) if (re.test(this.lines[i].text)) return this.lines[i]; return null }
  lastMatch(re, from = 0) { const l = this.last(re, from); return l && re.exec(l.text) }
  any(re, from = 0) { return Boolean(this.last(re, from)) }
  since(mark, re) { for (let i = this.lines.length - 1; i >= mark; i--) if (re.test(this.lines[i].text)) return this.lines[i]; return null }
  mark() { return this.lines.length }
  block() {
    let at = -1
    for (let i = this.lines.length - 1; i >= 0; i--) if (/^TM_SHEET account \S+ card=/.test(this.lines[i].text)) { at = i; break }
    return at < 0 ? [] : this.lines.slice(at).map((l) => l.text)
  }
  view() { const m = this.lastMatch(/^TM_SHEET account (\S+) card=/); return m && m[1] }
  card() {
    const m = this.lastMatch(/^TM_SHEET account \S+ card=([\d.]+),([\d.]+),([\d.]+),([\d.]+)/)
    return m && { x: +m[1], y: +m[2], w: +m[3], h: +m[4] }
  }
  body() {
    let b = null
    for (const line of this.block()) {
      const m = /^TM_SHEET body ([\d.]+) ([\d.]+)/.exec(line)
      if (m) b = { top: +m[1], bottom: +m[2] }
    }
    return b
  }
  field(name) {
    let f = null
    for (const line of this.block()) {
      const m = /^TM_SHEET field (\S+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(line)
      if (m && m[1] === name) f = { name, x: +m[2], y: +m[3], w: +m[4], h: +m[5] }
    }
    return f
  }
  stop(action) {
    let found = null
    for (const line of this.block()) {
      const m = /^TM_SHEET stop \S+ (\S+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(line)
      if (m && m[1] === action) found = { x: +m[2], y: +m[3], w: +m[4], h: +m[5] }
    }
    return found
  }
  stops() {
    const out = []
    for (const line of this.block()) {
      const m = /^TM_SHEET stop (\S+) (\S+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(line)
      if (m) out.push({ id: m[1], action: m[2], x: +m[3], y: +m[4], w: +m[5], h: +m[6] })
    }
    return out
  }
  chrome() {
    let c = null
    for (const line of this.block()) {
      const m = /^TM_SHEET chrome peek=(\S+) back=(\S+) close=(\S+)/.exec(line)
      if (m) c = { peek: m[1], back: m[2], close: m[3] }
    }
    return c
  }
  button(index = '1') {
    const m = this.lastMatch(new RegExp(`^TM_SHEET button ${index} (\\S+) ([\\d.]+),([\\d.]+)`))
    return m && { action: m[1], x: +m[2], y: +m[3] }
  }
  sheetOpen() {
    let cur = null
    for (const { text } of this.lines) {
      const o = /^TM_SHEET open (\S+)/.exec(text)
      if (o) cur = o[1]
      else if (text === 'TM_SHEET close') cur = null
    }
    return cur
  }
  visibleInputs() {
    return this.page.evaluate(() => [...document.querySelectorAll('[id^="tm-sheet-"]')]
      .filter((e) => e.tagName === 'INPUT' || e.tagName === 'TEXTAREA')
      .map((e) => {
        const cs = getComputedStyle(e), r = e.getBoundingClientRect()
        return {
          id: e.id, name: e.id.replace(/^tm-sheet-/, ''), display: cs.display, visibility: cs.visibility, opacity: cs.opacity,
          x: r.x, y: r.y, w: r.width, h: r.height, inputmode: e.getAttribute('inputmode'),
          type: e.type, value: e.value, maxLength: e.maxLength,
          scrollWidth: e.scrollWidth, clientWidth: e.clientWidth,
          focused: document.activeElement === e,
          selection: (() => { try { return [e.selectionStart, e.selectionEnd] } catch { return null } })(),
        }
      })
      // The sideways typing card keeps the other fields in the page (so Next reaches them) but makes
      // them transparent and untappable. They are not visible inputs and must not be measured.
      .filter((i) => i.visibility !== 'hidden' && i.opacity !== '0')
      .map((i) => { delete i.visibility; delete i.opacity; return i }))
  }
  async tray() {
    return this.page.evaluate(() => {
      const t = document.getElementById('tm-kb'), p = document.getElementById('tm-kb-pill')
      const on = Boolean(t && t.classList.contains('tm-on'))
      const pillOn = Boolean(p && p.classList.contains('tm-on'))
      const r = t ? t.getBoundingClientRect() : null
      const pr = p ? p.getBoundingClientRect() : null
      const send = t && [...t.querySelectorAll('[data-k="send"]')].map((k) => k.textContent)
      return {
        on, pillOn, x: r?.x ?? 0, y: r?.y ?? 0, w: r?.width ?? 0, h: r?.height ?? 0,
        pill: pr ? { x: pr.x, y: pr.y, w: pr.width, h: pr.height } : null,
        send: send && send[0] || '', active: (document.activeElement || {}).id || '',
      }
    })
  }
  async info() { return screenInfo(this.page) }
  async shiftCss(info = null) {
    info = info || await this.info()
    const inputs = (await this.visibleInputs()).filter((i) => i.display !== 'none' && i.w > 0)
    const ds = []
    for (const i of inputs) {
      const f = this.field(i.name)
      if (!f) continue
      ds.push(toPage(info, f).y - i.y)
    }
    if (!ds.length) return 0
    ds.sort((a, b) => a - b)
    return ds[Math.floor(ds.length / 2)]
  }
  async tapPage(x, y, hold = 60) {
    if (this.size.touch) {
      await this.page.touchscreen.tap(x, y)
    } else {
      await this.page.mouse.move(x, y)
      await this.page.mouse.down()
      await sleep(hold)
      await this.page.mouse.up()
    }
    await sleepFrames(this.page, 2)
  }
  async dismissTray() {
    // The lab only wants the tray out of the way. Blurring the page field is the keyboard's own
    // dismiss path; a tap on the card is no longer a "dismiss only" gesture (it now performs its
    // action too), so it must not be used for setup.
    if (!(await this.tray()).on) return true
    await this.page.evaluate(() => { try { document.activeElement && document.activeElement.blur() } catch {} })
    await sleep(300)
    if (!(await this.tray()).on) return true
    await this.page.evaluate(() => {
      for (const id of ['tm-kb-scrim', 'tm-kb', 'tm-kb-pill']) {
        const e = document.getElementById(id)
        if (e) e.classList.remove('tm-on')
      }
      window.__tmKbOpen = false
    })
    await sleep(300)
    return !(await this.tray()).on
  }
  async tapStage(r, info = null) {
    info = info || await this.info()
    let shift = await this.shiftCss(info)
    let p = toPage(info, r)
    let tx = p.x + p.w / 2, ty = p.y + p.h / 2 - shift
    const tray = await this.tray()
    // The tray's scrim covers the whole page, so even a card control above the tray only dismisses
    // the keyboard on the first tap. A player pays that extra tap; the lab does too.
    if (this.size.touch && tray.on) {
      const hidden = await this.dismissTray()
      if (!hidden) {
        // Last resort for the lab's progress only; a real player has no way through the tray.
        await this.page.evaluate(() => { const t = document.getElementById('tm-kb'); if (t) t.classList.remove('tm-on') })
      }
      info = await this.info()
      shift = await this.shiftCss(info)
      p = toPage(info, r)
      tx = p.x + p.w / 2
      ty = p.y + p.h / 2 - shift
    }
    await this.tapPage(tx, ty)
  }
  async tapDom(selector) {
    const loc = this.page.locator(selector).first()
    const box = await loc.boundingBox().catch(() => null)
    if (!box) return false
    await loc.click({ force: true, timeout: 2500 }).catch(() => {})
    await sleep(120)
    return true
  }
  async waitView(view, ms = 6000) {
    return waitFor(() => this.view() === view, ms)
  }
  async waitAccount(ms = 6000, from = null) {
    const at = from ?? this.mark()
    return waitFor(() => this.since(at, /^TM_SHEET open account/) && Boolean(this.view()), ms)
  }
  async openHud(mode = 'account') {
    if (this.sheetOpen()) await this.ensureClosed('before opening the card')
    const mark = this.mark()
    await this.page.evaluate((m) => { window.__tmHud = m }, mode)
    const v = await waitFor(() => this.since(mark, /^TM_SHEET open account/), 6000)
    if (v) await sleep(250)
    return Boolean(v)
  }
  async closeSheet() {
    for (let attempt = 0; attempt < 3; attempt++) {
      const mark = this.mark()
      const round = this.lastMatch(/^TM_SHEET round close ([\d.]+) ([\d.]+)/)
      if (round) {
        await this.tapStage({ x: +round[1] - 22, y: +round[2] - 22, w: 44, h: 44 })
      } else {
        const s = this.stop('close')
        if (s) await this.tapStage(s)
        else await this.page.keyboard.press('Escape')
      }
      if (await waitFor(() => this.since(mark, /^TM_SHEET close$/), 3000)) return true
      // A scrim or Escape is the second way out; the card may also have scrolled its close away.
      await this.page.keyboard.press('Escape').catch(() => {})
      await sleep(250)
      if (!this.sheetOpen()) return true
    }
    return !this.sheetOpen()
  }
  async ensureClosed(label) {
    if (!this.sheetOpen()) return true
    const ok = await this.closeSheet()
    if (!ok) check(false, 'bug', `${label}: the card can be closed`, `sheet=${this.sheetOpen()}`, await shot(this.page, 'close-stuck'))
    return ok
  }
  async closeHome() {
    const m = this.lastMatch(/^TM_SHEET button 2 close ([\d.]+),([\d.]+)/)
    if (!m) return false
    const info = await this.info()
    const p = toPage(info, { x: +m[1], y: +m[2], w: 1, h: 1 })
    const mark = this.mark()
    await this.tapPage(p.x, p.y)
    return Boolean(await waitFor(() => this.since(mark, /^TM_SHEET close$/), 4000))
  }
  async drag(dy) {
    const info = await this.info()
    const shift = await this.shiftCss(info)
    const c = this.card()
    if (!c) return
    const p = toPage(info, { x: c.x + 8, y: c.y + c.h / 2, w: 1, h: 1 })
    const x = p.x, y = p.y - shift
    await this.page.mouse.move(x, y)
    await this.page.mouse.down()
    await sleep(40)
    await this.page.mouse.move(x, y + dy, { steps: 8 })
    await sleepFrames(this.page, 2)
    await this.page.mouse.up()
    await sleep(200)
  }
  async ensure(action) {
    let r = this.stop(action)
    for (let i = 0; r && i < 14; i++) {
      const c = this.card()
      if (!c || (r.y >= c.y && r.y + r.h <= c.y + c.h)) return r
      await this.drag(r.y + r.h > c.y + c.h ? -90 : 90)
      r = this.stop(action)
    }
    return r
  }
  async ensureField(name) {
    let r = this.field(name)
    for (let i = 0; r && i < 14; i++) {
      const b = this.body()
      if (!b || (r.y >= b.top + 2 && r.y + r.h <= b.bottom - 2)) return r
      await this.drag(r.y + r.h > b.bottom - 2 ? -90 : 90)
      r = this.field(name)
    }
    return r
  }
  async submit(taps = 1) {
    const mark = this.mark()
    const tray = await this.tray()
    if (this.size.touch && tray.on) {
      const send = this.page.locator('#tm-kb [data-k="send"]:visible').first()
      // The tray's key says Next until the last field, then Go. Walk the chain like a player.
      let guard = 0
      while (guard++ < 6) {
        const t = await this.tray()
        if (!t.on) break
        if (await send.count().catch(() => 0)) await send.click({ force: true, timeout: 2000 }).catch(() => {})
        await sleep(120)
        if (t.send !== 'Next') break
      }
      for (let i = 1; i < taps; i++) {
        if (await send.count().catch(() => 0)) await send.click({ force: true, timeout: 2000 }).catch(() => {})
        await sleep(90)
      }
      await sleep(150)
      return mark
    }
    if (taps === 1) { await this.tapAction('submit'); return mark }
    const r = await this.ensure('submit')
    for (let i = 0; i < taps; i++) {
      if (r) await this.tapStage(r)
      await sleep(80)
    }
    return mark
  }
  async tapAction(action) {
    let r = await this.ensure(action)
    if (!r && this.size.touch && (await this.tray()).on) {
      // A sideways typing card hides the other controls. A player closes the tray first to reach
      // them; close it and look again.
      await this.dismissTray()
      r = await this.ensure(action)
    }
    if (!r) throw new Error(`${currentSize}: no stop for ${action}`)
    const mark = this.mark()
    await this.tapStage(r)
    return mark
  }
  async setValue(name, text, { paste = false } = {}) {
    // The sideways card hides the fields that are not being typed in while the tray is up. A player
    // moves to another field by closing the tray first; so does the lab (the field then comes back).
    const tray = await this.tray()
    if (this.size.touch && tray.on && !(tray.active || '').endsWith('-' + name)) await this.dismissTray()
    await this.ensureField(name)
    const sel = `#tm-sheet-${name}`
    const loc = this.page.locator(sel).first()
    if (!(await loc.count().catch(() => 0))) throw new Error(`${currentSize}: no input ${name}`)
    if (paste) {
      await loc.focus({ force: true }).catch(() => {})
      await this.page.evaluate(({ sel, text }) => {
        const e = document.querySelector(sel)
        e.value = ''
        e.dispatchEvent(new Event('input', { bubbles: true }))
        e.value = text
        e.dispatchEvent(new Event('input', { bubbles: true }))
      }, { sel, text })
    } else {
      await loc.fill(text, { force: true, timeout: 3000 }).catch(async () => {
        await this.page.evaluate(({ sel, text }) => {
          const e = document.querySelector(sel)
          e.value = text
          e.dispatchEvent(new Event('input', { bubbles: true }))
        }, { sel, text })
      })
    }
    await sleep(120)
    return sel
  }
  async focusField(name) {
    const tray = await this.tray()
    if (this.size.touch && tray.on && !(tray.active || '').endsWith('-' + name)) await this.dismissTray()
    await this.ensureField(name)
    await this.page.evaluate((sel) => { const e = document.querySelector(sel); if (e) { e.focus(); } }, `#tm-sheet-${name}`)
    await sleep(100)
  }
  async pickMonth(n) {
    await this.tapAction('month_' + n)
    await sleep(120)
  }
  yearWheel() {
    const m = this.lastMatch(/^TM_SHEET yearwheel (\S+) (\S+) (\S+) (\S+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
    return m && { first: +m[1], last: +m[2], selected: +m[3], top: +m[4], x: +m[5], y: +m[6], w: +m[7], h: +m[8] }
  }
  // Drag the wheel until the wanted year is one of its five rows, then tap that row.
  async pickYear(year) {
    for (let i = 0; i < 20; i++) {
      const w = this.yearWheel()
      if (!w) return false
      if (year >= w.first && year <= w.last) { await this.tapAction('year_' + year); await sleep(120); return true }
      const info = await this.info()
      const p = toPage(info, w)
      const cx = p.x + p.w / 2, cy = p.y + p.h / 2
      const dy = year < w.first ? 34 : -34
      await this.page.mouse.move(cx, cy)
      await this.page.mouse.down()
      await this.page.mouse.move(cx, cy + dy, { steps: 4 })
      await this.page.mouse.up()
      await sleep(150)
    }
    return false
  }
  scrollMax() {
    const m = this.lastMatch(/^TM_SHEET account \S+ card=[\d.]+,[\d.]+,[\d.]+,[\d.]+ scroll=([\d.]+)/)
    return m ? +m[1] : 0
  }
  buttonLabel(action) {
    const m = this.lastMatch(new RegExp('^TM_SHEET buttonlabel ' + action + ' (.*)$'))
    return m && m[1]
  }
  linkLabel(action) {
    const m = this.lastMatch(new RegExp('^TM_SHEET link ' + action + ' (.*?)(?: disabled)?$'))
    return m && m[1]
  }
  trayOn() { return this.tray().then((t) => t.on) }
  // Is every visible page input laid over its drawn field box? The sheet lifts the whole card when a
  // field is focused (kb_shift), which is not in TM_SHEET field probes; all visible inputs share the
  // lift, so compare relative to the median and require the shared lift to be equal within 1.5 px.
  async checkInputs(label, { strict = true } = {}) {
    this.inputChecks++
    const info = await this.info()
    const inputs = (await this.visibleInputs()).filter((i) => i.display !== 'none' && i.w > 0)
    const sheet = this.sheetOpen()
    if (!sheet) {
      check(inputs.length === 0, 'bug', `${label}: no page input is visible with no sheet open`, `${inputs.length} visible`, inputs.length ? await shot(this.page, `stray-input-${this.inputChecks}`) : null)
      return { inputs: 0 }
    }
    if (!inputs.length) return { inputs: 0 }
    const pairs = []
    for (const inp of inputs) {
      const f = this.field(inp.name)
      if (!f) {
        check(false, 'bug', `${label}: ${inp.name} input has a drawn field box`, 'no TM_SHEET field probe', await shot(this.page, `input-nofield-${this.inputChecks}`))
        continue
      }
      const p = toPage(info, f)
      const eye = inp.name === 'email_password' || inp.name === 'current' || inp.name === 'next' || inp.name === 'password' || inp.name === 'delete' || inp.name === 'new_email' || inp.name === 'email' ? 0 : 0
      const dw = Math.min(Math.abs(inp.w - (p.w - 28 * p.fx)), Math.abs(inp.w - (p.w - 68 * p.fx)))
      pairs.push({ inp, f, p, eye, dy: p.y - inp.y, dx: inp.x - p.x, dw })
    }
    if (!pairs.length) return { inputs: inputs.length }
    const dys = pairs.map((p) => p.dy).sort((a, b) => a - b)
    const shift = dys[Math.floor(dys.length / 2)]
    let worstDx = 0, worstDw = 0, worstDy = 0, contained = true
    for (const q of pairs) {
      const { inp, p } = q
      worstDx = Math.max(worstDx, Math.abs(q.dx - 14 * p.fx))
      worstDw = Math.max(worstDw, Math.abs(q.dw))
      worstDy = Math.max(worstDy, Math.abs(q.dy - shift))
      if (inp.x < p.x - 0.6 || inp.x + inp.w > p.x + p.w + 0.6 || inp.y < p.y - shift - 0.6 || inp.y + inp.h > p.y + p.h - shift + 0.6) contained = false
    }
    if (strict) {
      check(contained, 'bug', `${label}: page inputs lie inside the drawn field boxes`, `inputs=${inputs.length}`)
      check(worstDx <= 3 && worstDw <= 3, 'bug', `${label}: page input x/width matches the field box within 3 px`, `dx=${worstDx.toFixed(1)} dw=${worstDw.toFixed(1)}`)
      check(worstDy <= 1.5, 'bug', `${label}: page inputs share one card offset`, `spread=${worstDy.toFixed(1)}px`)
    }
    if (this.size.touch) {
      const stray = inputs.filter((i) => i.inputmode !== 'none')
      check(stray.length === 0, 'bug', `${label}: no touch input can raise the system keyboard`, stray.map((i) => i.id).join(', '))
    }
    for (const q of pairs) {
      if (q.inp.value && q.inp.scrollWidth > q.inp.clientWidth + 2 && !q.inp.focused) {
        console.log(`LABONLY ${label}: one-line ${q.inp.name} scrolls (${q.inp.scrollWidth}/${q.inp.clientWidth}); a focused field shows the caret end`)
      }
    }
    // The card's real top after the lift, and whether the keyboard tray sits on the focused field.
    const c = this.card()
    let cardTop = null
    if (c) {
      cardTop = toPage(info, c).y - shift
      const off = cardTop < -1 || toPage(info, c).y + toPage(info, c).h - shift > info.canvas.y + info.canvas.h + 1
      if (off) check(false, 'jank', `${label}: the card stays on screen with a field focused`, `cardTop=${cardTop.toFixed(1)} shift=${shift.toFixed(1)}`, await shot(this.page, `card-offscreen-${this.inputChecks}`))
    }
    const tray = await this.tray()
    if (this.size.touch) {
      const focused = inputs.find((i) => i.focused)
      if (focused && tray.on) {
        const ov = Math.max(0, Math.min(focused.y + focused.h, tray.y) - Math.max(focused.y, tray.y))
        if (ov > 2) check(false, 'jank', `${label}: the tray keyboard does not cover the focused field`, `${focused.name} covered ${ov.toFixed(1)}px`, await shot(this.page, `tray-covers-${this.inputChecks}`))
        if (tray.pill) {
          const pv = Math.max(0, Math.min(focused.y + focused.h, tray.pill.y + tray.pill.h) - Math.max(focused.y, tray.pill.y))
          if (pv > 2) check(false, 'jank', `${label}: the keyboard pill does not sit on the focused field`, `${focused.name} under pill ${pv.toFixed(1)}px`, await shot(this.page, `pill-covers-${this.inputChecks}`))
        }
      }
    }
    return { inputs: inputs.length, shift, cardTop, tray }
  }
  async inputIssues() {
    const info = await this.info()
    const inputs = (await this.visibleInputs()).filter((i) => i.display !== 'none' && i.w > 0)
    const open = this.sheetOpen()
    const issues = []
    if (!open && inputs.length) issues.push(`input visible with no sheet: ${inputs.map((i) => i.name).join(',')}`)
    if (!inputs.length) return issues
    const pairs = []
    for (const inp of inputs) {
      const f = this.field(inp.name)
      if (!f) { issues.push(`${inp.name} has no drawn field box`); continue }
      const p = toPage(info, f)
      const dw = Math.min(Math.abs(inp.w - (p.w - 28 * p.fx)), Math.abs(inp.w - (p.w - 68 * p.fx)))
      pairs.push({ inp, p, dy: p.y - inp.y, dx: inp.x - p.x, dw })
    }
    if (!pairs.length) return issues
    const dy = pairs.map((q) => q.dy).sort((a, b) => a - b)[Math.floor(pairs.length / 2)]
    for (const q of pairs) {
      if (Math.abs(q.dx - 14 * q.p.fx) > 3 || q.dw > 3) issues.push(`${q.inp.name} x/width off the field box (dx=${q.dx.toFixed(1)}, dw=${q.dw.toFixed(1)})`)
      if (Math.abs(q.dy - dy) > 2) issues.push(`${q.inp.name} does not share the card offset (${q.dy.toFixed(1)} vs ${dy.toFixed(1)})`)
      if (q.inp.x < q.p.x - 0.6 || q.inp.x + q.inp.w > q.p.x + q.p.w + 0.6 || q.inp.y < q.p.y - dy - 0.6 || q.inp.y + q.inp.h > q.p.y + q.p.h - dy + 0.6) issues.push(`${q.inp.name} is outside its field box`)
    }
    const tray = await this.tray()
    if (tray.on) {
      const focused = inputs.find((i) => i.focused)
      if (focused) {
        const ov = Math.max(0, Math.min(focused.y + focused.h, tray.y) - Math.max(focused.y, tray.y))
        if (ov > 2) issues.push(`tray covers ${focused.name} by ${ov.toFixed(1)}px`)
        if (tray.pill) {
          const pv = Math.max(0, Math.min(focused.y + focused.h, tray.pill.y + tray.pill.h) - Math.max(focused.y, tray.pill.y))
          if (pv > 2) issues.push(`pill covers ${focused.name} by ${pv.toFixed(1)}px`)
        }
      }
    }
    return issues
  }
  async auditTargets(label) {
    const info = await this.info()
    const stops = this.stops()
    const small = stops.filter((st) => {
      if (!st.action || st.action === 'focus' || st.id === '1-close') return false
      const w = st.w * info.canvas.w / stageOf(info).W
      const h = st.h * info.canvas.h / stageOf(info).H
      return w < 32 || h < 32
    })
    if (small.length) {
      // The sideways-phone card size and its 22-31 px controls are a separate owner decision (the
      // stress report's UX 1/3) and were explicitly left alone by this task. Measure, do not fail.
      const list = small.slice(0, 5).map((st) => `${st.action} ${(st.w * info.canvas.w / stageOf(info).W).toFixed(1)}x${(st.h * info.canvas.h / stageOf(info).H).toFixed(1)}`).join(', ')
      console.log(`LABONLY ${currentSize} ${label}: sub-32px tap targets left for the card-size decision — ${list}`)
    }
  }
  async checkSheet(label) {
    const open = this.sheetOpen()
    const inputs = (await this.visibleInputs()).filter((i) => i.display !== 'none' && i.w > 0)
    if (!open) {
      check(inputs.length === 0, 'bug', `${label}: sheet closed, its page inputs are hidden`, `${inputs.length} visible`)
      const tray = await this.tray()
      check(!tray.on, 'bug', `${label}: sheet closed, no tray keyboard is left up`, `tray=${JSON.stringify(tray)}`, tray.on ? await shot(this.page, 'stuck-tray') : null)
    } else {
      check(true, 'bug', `${label}: one sheet is open (${open})`, '')
    }
    return open
  }
  async checkErrors(label) {
    check(this.errors.length === 0, 'bug', `${label}: no Lua/script error in the console`, this.errors.slice(0, 3).join(' | '))
  }
  runTapHook(action) { return this.tapAction(action) }
  async monkey(seed, steps) {
    const rng = mulberry32(seed)
    let badShots = 0
    for (let i = 0; i < steps; i++) {
      const pick = rng()
      const info = await this.info()
      const card = this.card()
      const shift = await this.shiftCss(info)
      const view = this.view()
      try {
        if (pick < 0.26 && card) {
          // A random point on the card, mostly inside the body.
          const x = card.x + 10 + rng() * Math.max(1, card.w - 20)
          const y = card.y + 20 + rng() * Math.max(1, card.h - 40)
          const p = toPage(info, { x, y, w: 1, h: 1 })
          await this.tapPage(p.x, p.y - shift)
        } else if (pick < 0.44) {
          const stops = this.stops().filter((s) => s.action && s.action !== 'close')
          if (stops.length) {
            const s = stops[Math.floor(rng() * stops.length)]
            const p = toPage(info, s)
            await this.tapPage(p.x + p.w / 2, p.y + p.h / 2 - shift)
          } else {
            const p = toPage(info, { x: rng() * (info.canvas.w / (info.canvas.w / stageOf(info).W)), y: rng() * 500, w: 1, h: 1 })
            await this.tapPage(p.x, p.y)
          }
        } else if (pick < 0.56 && card) {
          await this.drag((rng() < 0.5 ? -1 : 1) * (30 + rng() * 140))
        } else if (pick < 0.68) {
          const keys = ['Tab', 'Enter', 'Escape', 'a', 'Backspace']
          await this.page.keyboard.press(keys[Math.floor(rng() * keys.length)]).catch(() => {})
          await sleep(60)
        } else if (pick < 0.76) {
          const tray = await this.tray()
          if (tray.on && tray.send) {
            const b = await this.page.locator('#tm-kb [data-k="send"]:visible').first().boundingBox().catch(() => null)
            if (b) await this.tapPage(b.x + b.width / 2, b.y + b.height / 2)
          } else {
            await this.page.keyboard.press('Escape').catch(() => {})
          }
        } else if (pick < 0.84) {
          // Tap outside the card / on the scrim.
          const p = toPage(info, { x: 20, y: 20, w: 1, h: 1 })
          await this.tapPage(p.x, p.y)
        } else if (pick < 0.9) {
          await this.page.keyboard.press('Escape').catch(() => {})
          await sleep(80)
        } else if (pick < 0.95) {
          await this.openHud(rng() < 0.5 ? 'account' : 'settings')
          await sleep(120)
        } else {
          await sleep(100)
        }
      } catch { /* a monkey step that could not be aimed is not a failure */ }
      await sleep(45)
      const tag = `monkey ${i + 1}/${steps} seed=${seed} view=${view}`
      const issues = await this.inputIssues()
      this.monkeyIssues = this.monkeyIssues || new Set()
      for (const issue of issues) {
        const sig = issue.replace(/\d+\.\d+/g, '#')
        if (this.monkeyIssues.has(sig)) continue
        this.monkeyIssues.add(sig)
        await shot(this.page, `monkey-input-${this.monkeyIssues.size}`)
        check(false, 'bug', `${tag}: ${issue}`, issue)
      }
      const inputs = (await this.visibleInputs()).filter((x) => x.display !== 'none' && x.w > 0)
      const open = this.sheetOpen()
      if (!open && inputs.length) {
        if (badShots++ < 4) await shot(this.page, `monkey-stray-input-${i}`)
        check(false, 'bug', `${tag}: no input with no sheet open`, `${inputs.length} visible`)
      }
      if (open === 'account') {
        const c = this.card()
        if (!c) {
          if (badShots++ < 4) await shot(this.page, `monkey-nocard-${i}`)
          check(false, 'bug', `${tag}: an open account sheet has a card`, `open=${open} last=${this.lines.filter((l) => /^TM_SHEET (open|close)/.test(l.text)).slice(-4).map((l) => l.text).join(' | ')}`)
        } else {
          const tray = await this.tray()
          if (this.size.touch && inputs.some((x) => x.focused) && !tray.on) {
            if (badShots++ < 4) await shot(this.page, `monkey-notray-${i}`)
            check(false, 'bug', `${tag}: a focused sheet field shows the tray`, JSON.stringify(tray))
          }
          if (!this.size.touch && inputs.length) {
            // desktop keeps the page's caret/selection; only the console state matters.
          }
        }
      }
      if (this.errors.length) {
        await shot(this.page, `monkey-error-${i}`)
        check(false, 'bug', `${tag}: no Lua/script error`, this.errors[0])
        break
      }
      const storm = stormCheck()
      if (storm) {
        this.storms = this.storms || new Set()
        if (!this.storms.has(storm)) {
          this.storms.add(storm)
          await shot(this.page, `monkey-storm-${i}`)
          check(false, 'jank', `${tag}: no request storm (first occurrence)`, storm)
        }
      }
    }
    await this.page.keyboard.press('Escape').catch(() => {})
    await sleep(250)
    await this.checkErrors(`monkey seed=${seed}`)
  }
}

// ---------------------------------------------------------------------------------------------------
// Request storm: more than three identical POSTs within two seconds.
// ---------------------------------------------------------------------------------------------------
function stormCheck() {
  const now = Date.now()
  const posts = seen.filter((r) => r.method !== 'GET' && now - r.t < 2000)
  const by = new Map()
  for (const r of posts) {
    const key = `${r.method} ${r.path} ${r.body}`
    const a = by.get(key) || []
    a.push(r.t)
    by.set(key, a)
    if (a.length > 3) return `${key} x${a.length}`
  }
  return null
}

// ---------------------------------------------------------------------------------------------------
// Seeded RNG
// ---------------------------------------------------------------------------------------------------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---------------------------------------------------------------------------------------------------
// Landing boxes (mirrors lua/landing.lua boxes()).
// ---------------------------------------------------------------------------------------------------
function landingBoxes(w, h) {
  if (w > h) {
    const u = Math.min(w / 100, h / 56.25)
    const cx = w / 2 - 1.75 * u
    const top = h / 2 - 17.4 * u
    let start = { x: cx - 8.6 * u, y: top + 17.673 * u, w: 17.2 * u, h: 4.64 * u }
    let create = { x: start.x, y: start.y + 5.77 * u, w: start.w, h: start.h }
    let login = { x: cx - 1.662 * u, y: create.y + 5.49 * u, w: 3.324 * u, h: 1.69 * u }
    if (h < 520) {
      const f = 1.38
      const scx = start.x + start.w / 2, scy = start.y + start.h / 2
      start = { x: scx - start.w * f / 2, y: scy - start.h * f / 2, w: start.w * f, h: start.h * f }
      const ccx = create.x + create.w / 2
      create = { x: ccx - create.w * f / 2, y: scy + start.h / 2 + 7, w: create.w * f, h: create.h * f }
      login = { x: ccx - Math.max(44, login.w * f) / 2, y: create.y + create.h + 6, w: Math.max(44, login.w * f), h: 44 }
    }
    return { wide: true, start, create, login }
  }
  const u = Math.min(w / 100, h * 0.005618)
  const slack = Math.max(0, h - 178 * u)
  const PHONE = {
    start: { x: 111.2 / 3.9, y: (415.6 - 0.4 * (844 - 178 * 3.9)) / 3.9, w: 167.7 / 3.9, h: 44.8 / 3.9 },
    create: { x: 111.2 / 3.9, y: (471.3 - 0.4 * (844 - 178 * 3.9)) / 3.9, w: 167.7 / 3.9, h: 44.8 / 3.9 },
    login: { x: 177.5 / 3.9, y: (529 - 0.4 * (844 - 178 * 3.9)) / 3.9, w: 35 / 3.9, h: 16.7 / 3.9 },
  }
  if (slack < 1) {
    const b = (r) => ({ x: r.x * u, y: r.y * u, w: r.w * u, h: r.h * u })
    return { short: true, start: b(PHONE.start), create: b(PHONE.create), login: b(PHONE.login) }
  }
  const k = Math.min(w / 390, h / 844)
  const ox = (w - 390 * k) / 2
  const t = (b) => ({ x: ox + b.x * k, y: b.y * k, w: b.w * k, h: b.h * k })
  return {
    start: t({ x: 111.2, y: 415.6, w: 167.7, h: 44.8 }),
    create: t({ x: 111.2, y: 471.3, w: 167.7, h: 44.8 }),
    login: t({ x: 177.5, y: 529, w: 35, h: 16.7 }),
  }
}

// ---------------------------------------------------------------------------------------------------
// Fixtures / server switches
// ---------------------------------------------------------------------------------------------------
function resetServer({ keepLog = true } = {}) {
  member = null
  signedOut = false
  resendCalls = 0
  currentPassword = PASSWORD
  NET.latency = 0; NET.failRoute = ''; NET.failLeft = 0; NET.netFailRoute = ''
  NET.me401 = false; NET.slowMe = 0; NET.homeOk = false; NET.resend409 = false
  if (!keepLog) seen.length = 0
}
function fixtureMember(extra = {}) {
  member = { id: MEMBER_ID, email: EMAIL, emailVerified: true, news: false, memberSince: '2026-12-08', ...extra }
  signedOut = false
  return member
}
async function newSession(size) {
  const ctx = await browser.newContext({
    viewport: { width: size.w, height: size.h },
    deviceScaleFactor: size.dpr,
    hasTouch: size.touch,
    isMobile: size.mobile === true,
    reducedMotion: 'no-preference',
  })
  await ctx.addInitScript(() => {
    try { sessionStorage.setItem('tiny-museum:swipe-hint', '1') } catch {}
    try { localStorage.setItem('tm.account.nudge', '1') } catch {}
  })
  const page = await ctx.newPage()
  const s = new Session(size, page, ctx)
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 120000 })
  const booted = await waitFor(() => s.any(/TM_HUD screen /), 40000, 120)
  if (!booted) return { s, page, ctx, booted: false }
  // Wait for a stable screen signature (the room finished loading).
  const start = Date.now()
  let sig = null, at = start
  while (Date.now() - start < 25000) {
    const line = s.last(/^TM_HUD screen /)
    const text = line && line.text
    if (text && text !== sig) { sig = text; at = Date.now() }
    else if (text && Date.now() - at >= 1200) break
    await sleep(150)
  }
  await sleep(400)
  return { s, page, ctx, booted: true }
}

// ---------------------------------------------------------------------------------------------------
// Entry points
// ---------------------------------------------------------------------------------------------------
async function entrySettings(s) {
  await s.page.keyboard.press('Escape').catch(() => {})
  await sleep(200)
  // A DOM click is the toolbar button's own click listener.
  await s.page.evaluate(() => document.getElementById('tm-toolbar-settings')?.click())
  const panel = await waitFor(() => s.any(/TM_HUD panel opened/), 5000)
  if (!panel) {
    check(false, 'bug', 'toolbar settings opens the panel', 'no TM_HUD panel opened')
    return false
  }
  // The settings rows' probes are drawn at the unscaled panel size; on a short stage the panel is
  // scaled by ScreenScale.fit, so probe coordinates miss. Walk the HUD's own focus stops instead.
  for (let i = 0; i < 18; i++) {
    await s.page.keyboard.press('Tab')
    await sleep(90)
    const f = s.lastMatch(/^TM_HUD focus (\S+)/)
    if (!f) continue
    if (f[1] === 'hud:account') {
      const mark = s.mark()
      await s.page.keyboard.press('Enter')
      if (!(await s.waitAccount(6000, mark))) return false
      // The card opens on its loading spinner until /api/me answers: wait for the real first view.
      return Boolean(await s.waitView('welcome', 6000))
    }
  }
  check(false, 'bug', 'toolbar settings exposes the Account row to the keyboard', 'hud:account not reached')
  return false
}

async function entryRoom(s) {
  await s.page.evaluate(() => document.getElementById('tm-toolbar-home')?.click())
  const sheet = await waitFor(() => s.sheetOpen(), 6000)
  if (!sheet) {
    check(false, 'bug', 'toolbar room button opens the guest home sheet', 'no sheet')
    return false
  }
  if (sheet === 'account') return Boolean(await s.waitAccount(4000))
  const tapOpen = async () => {
    if (s.sheetOpen() === 'home') {
      const open = s.lastMatch(/^TM_SHEET button 1 (\S+) ([\d.]+),([\d.]+)/)
      if (!open || open[1] !== 'open_account') return false
      const info = await s.info()
      const p = toPage(info, { x: +open[2], y: +open[3], w: 1, h: 1 })
      const mark = s.mark()
      await s.tapPage(p.x, p.y)
      return Boolean(await s.waitAccount(6000, mark))
    }
    const r = await s.ensure('open_account')
    if (!r) return false
    console.log(`TAPOPEN ${s.size.label} view=${s.view()} stop=${JSON.stringify(r)} button=${s.last(/^TM_SHEET button open_account/)?.text || 'none'}`)
    await s.tapStage(r)
    await sleep(300)
    console.log(`TAPOPEN ${s.size.label} after view=${s.view()} last=${s.last(/^TM_SHEET (account|open|close)/)?.text || 'none'}`)
    return Boolean(await s.waitAccount(6000))
  }
  if (!(await tapOpen())) return false
  await waitFor(() => s.view() === 'home' || s.view() === 'signin', 3000)
  if (s.view() === 'home') {
    // main/sheets opens Flow with home=true from the home sheet, and Flow.new starts at view "home";
    // m.from_home clears the home flag but not the view. The account card shows the home card again.
    check(false, 'bug', 'room Open account goes straight to Welcome back', `view=${s.view()} (a second home card)`, await shot(s.page, 'room-open-account-home'))
    if (!(await tapOpen())) return false
    await waitFor(() => s.view() === 'signin', 5000)
  }
  return s.view() === 'signin'
}

async function entryChat(s) {
  let box = await s.page.locator('#tm-toolbar-signin').boundingBox().catch(() => null)
  if (!box || box.width < 1) {
    await s.page.evaluate(() => document.getElementById('tm-toolbar-chat-open')?.click())
    await sleep(300)
    box = await s.page.locator('#tm-toolbar-signin').boundingBox().catch(() => null)
  }
  if (!box || box.width < 1) return false
  const mark = s.mark()
  await s.page.evaluate(() => document.getElementById('tm-toolbar-signin')?.click())
  await sleep(150)
  if (!(await s.waitAccount(6000, mark))) return false
  return Boolean(await s.waitView('signin', 6000))
}

async function entryLanding(s, which = 'create') {
  if (s.sheetOpen()) await s.closeSheet()
  const mark = s.mark()
  await s.page.evaluate(() => { window.__tmRoom = 'landing' })
  const opened = await waitFor(() => s.since(mark, /TM_LANDING open/), 10000)
  if (!opened) return false
  await sleep(2200) // the entrance's buttons rise in at 1.2-2.1 s
  const info = await s.info()
  const stage = stageOf(info)
  const B = landingBoxes(stage.W, stage.H)
  const b = which === 'login' ? B.login : B.create
  const bp = toPage(info, b)
  console.log(`LANDING ${s.size.label} ${which} stage=${stage.W}x${stage.H} boxes=${JSON.stringify(B)} tap=${(bp.x + bp.w / 2).toFixed(1)},${(bp.y + bp.h / 2).toFixed(1)}`)
  const tapMark = s.mark()
  await s.tapPage(bp.x + bp.w / 2, bp.y + bp.h / 2)
  const opened2 = Boolean(await s.waitAccount(6000, tapMark))
  if (opened2) await s.waitView(which === 'login' ? 'signin' : 'birthday', 6000)
  console.log(`LANDING ${s.size.label} ${which} -> ${s.last(/^TM_LANDING account .*/)?.text || 'no TM_LANDING account'} view=${s.view()}`)
  if (which === 'create' && opened2 && s.view() === 'signin') await shot(s.page, 'landing-create-became-signin')
  return opened2
}

async function backToHall(s) {
  await s.page.evaluate(() => { window.__tmRoom = 'hall' })
  await waitFor(() => s.last(/^TM_ROOM enter hall /), 8000)
  await sleep(600)
}

// ---------------------------------------------------------------------------------------------------
// Main per-size run
// ---------------------------------------------------------------------------------------------------
async function runSize(size) {
  currentSize = size.label
  resetServer({ keepLog: true })
  const { s, page, ctx, booted } = await newSession(size)
  if (!booted) {
    bad('bug', 'the hooks build boots', 'no TM_HUD screen', await shot(page, 'boot-failed'))
    await ctx.close()
    return
  }
  console.log(`--- ${size.label} ${size.w}x${size.h}@${size.dpr} touch=${size.touch}`)

  // The upright phone's turn-sideways card: it eats every touch, so the whole account flow is behind it.
  if (size.upright) {
    currentScenario = 'prompt'
    const on = s.any(/TM_TURN on/)
    check(on, 'bug', 'an upright touch phone gets the turn-sideways prompt', s.last(/TM_TURN /)?.text || 'no TM_TURN')
    if (on) {
      await waitFor(() => page.evaluate(() => document.documentElement.classList.contains('tm-turn-block')), 3000)
      const blocked = await page.evaluate(() => {
        const g = document.getElementById('tm-turn-guard')
        const tb = document.getElementById('tm-toolbar')
        return {
          class: document.documentElement.classList.contains('tm-turn-block'),
          guard: g ? getComputedStyle(g).display : 'missing',
          toolbar: tb ? getComputedStyle(tb).visibility : 'missing',
        }
      })
      check(blocked.class && blocked.guard === 'block', 'bug', 'upright: a page guard covers the toolbar and tray', JSON.stringify(blocked))
      check(blocked.toolbar === 'hidden', 'bug', 'upright: the toolbar is not reachable over the turn card', JSON.stringify(blocked))
      const before = s.mark()
      await s.tapPage(size.w / 2, size.h / 2)
      await sleep(300)
      const account = s.since(before, /^TM_SHEET open account/)
      check(!account, 'bug', 'tapping through the prompt cannot open the account sheet', account ? account.text : '')
      // A sheet opened by any other path (a queued toolbar press) closes while upright.
      await page.evaluate(() => { window.__tmHud = 'account' })
      await sleep(700)
      await page.evaluate(() => { window.__tmHud = null })
      await sleep(700)
      check(s.sheetOpen() === null, 'bug', 'upright: a sheet opened while upright closes instead of drawing under the turn card', `sheet=${s.sheetOpen()}`)
      await shot(page, 'prompt')
    }
    if (enabled('monkey')) {
      currentScenario = 'monkey'
      const seed = 20260401 + size.w * 100 + size.h
      console.log(`MONKEY ${size.label} seed=${seed} steps=${MONKEY_STEPS} (turn card)`)
      const rng = mulberry32(seed)
      for (let i = 0; i < MONKEY_STEPS; i++) {
        const x = 10 + rng() * (size.w - 20), y = 10 + rng() * (size.h - 20)
        await s.tapPage(x, y, 20)
        if (i % 4 === 0) await s.page.keyboard.press(['Tab', 'Enter', 'Escape'][Math.floor(rng() * 3)]).catch(() => {})
        await sleep(18)
        if (!s.any(/TM_TURN on/)) {
          check(false, 'bug', `monkey seed=${seed} step=${i}: the turn card stays on`, s.last(/TM_TURN /)?.text || '', await shot(page, `prompt-lost-${i}`))
          break
        }
        if (s.sheetOpen()) {
          check(false, 'bug', `monkey seed=${seed} step=${i}: no sheet opens through the turn card`, `${s.sheetOpen()} view=${s.view()}`, await shot(page, `prompt-sheet-${i}`))
          break
        }
        if (s.errors.length) {
          check(false, 'bug', `monkey seed=${seed} step=${i}: no Lua error`, s.errors[0])
          break
        }
      }
      await s.checkErrors(`monkey seed=${seed}`)
    }
    await ctx.close()
    return
  }

  // --- Entry points -------------------------------------------------------------------------------
  if (enabled('entries')) {
    currentScenario = 'entries'
    resetServer()
    if (await entrySettings(s)) {
      const v = s.view()
      check(v === 'welcome', 'bug', 'toolbar Account opens Keep your museum', `view=${v}`)
      await shot(page, 'entry-settings')
      check(await s.closeSheet(), 'bug', 'the account card closes from the settings entry')
      await s.checkSheet('settings entry closed')
    } else bad('bug', 'toolbar Account opens the account sheet')
    resetServer()
    if (await entryRoom(s)) {
      check(s.sheetOpen() === 'account' && s.view() === 'signin', 'bug', 'room button -> guest home -> Open account opens Welcome back', `sheet=${s.sheetOpen()} view=${s.view()}`, s.view() !== 'signin' ? await shot(page, 'entry-room') : null)
      await shot(page, 'entry-room')
      await s.closeSheet()
    } else {
      bad('bug', 'toolbar room button leads to the account card')
      if (s.sheetOpen()) await s.closeSheet()
    }
    resetServer()
    const chat = await entryChat(s)
    if (chat) {
      check(s.sheetOpen() === 'account' && s.view() === 'signin', 'bug', "chat's Sign in opens Welcome back", `view=${s.view()}`)
      await shot(page, 'entry-chat')
      await s.closeSheet()
    } else console.log(`SKIP ${size.label} chat sign-in not visible in this layout`)
    resetServer()
    if (await entryLanding(s, 'create')) {
      check(s.view() === 'birthday', 'bug', 'landing Create your account opens Step 1', `view=${s.view()}`, s.view() !== 'birthday' ? await shot(page, 'entry-landing-create') : null)
      await shot(page, 'entry-landing-create')
      await s.closeSheet()
    } else bad('bug', 'landing page loads')
    // A close leaves the landing up; log in from it as a guest.
    resetServer()
    if (s.any(/TM_LANDING open/) && s.sheetOpen() === null) {
      const info = await s.info()
      const stage = stageOf(info)
      const B = landingBoxes(stage.W, stage.H)
      const lp = toPage(info, B.login)
      const lmark = s.mark()
      await s.tapPage(lp.x + lp.w / 2, lp.y + lp.h / 2)
      if (await s.waitAccount(4000, lmark)) {
        check(s.view() === 'signin', 'bug', 'landing Log in opens Welcome back', `view=${s.view()}`)
        await shot(page, 'entry-landing-login')
        await s.closeSheet()
      } else bad('jank', 'landing Log in opens the account sheet')
    }
    await backToHall(s)
    await s.checkErrors('entries')
  }

  // --- Full flow ----------------------------------------------------------------------------------
  if (enabled('flow')) {
    currentScenario = 'flow'
    resetServer()
    try { await flowCreate(s) } catch (e) { bad('bug', 'create-account flow completes', String(e && e.message || e), await shot(page, 'flow-create-failed')) }
    await s.checkErrors('flow')
  }

  // --- Edges --------------------------------------------------------------------------------------
  if (enabled('edges')) {
    currentScenario = 'edges'
    try { await edgeSuite(s, size) } catch (e) { bad('bug', 'edge suite completes', String(e && e.message || e), await shot(page, 'edges-failed')) }
    await s.checkErrors('edges')
  }

  // --- Network switches ---------------------------------------------------------------------------
  if (enabled('network')) {
    currentScenario = 'network'
    try { await networkSuite(s, size) } catch (e) { bad('bug', 'network suite completes', String(e && e.message || e), await shot(page, 'network-failed')) }
    await s.checkErrors('network')
  }

  // --- UX capture ---------------------------------------------------------------------------------
  if (enabled('ux')) {
    currentScenario = 'ux'
    try { await uxSuite(s) } catch (e) { bad('bug', 'ux suite completes', String(e && e.message || e), await shot(s.page, 'ux-failed')) }
    await s.checkErrors('ux')
  }

  // --- Targeted regression checks for each fixed bug / UX item --------------------------------
  if (enabled('fixes')) {
    currentScenario = 'fixes'
    try { await fixSuite(s, size) } catch (e) { bad('bug', 'fixes suite completes', String(e && e.message || e), await shot(page, 'fixes-failed')) }
    await s.checkErrors('fixes')
  }

  // --- Responsive / room change -------------------------------------------------------------------
  if (enabled('responsive')) {
    currentScenario = 'responsive'
    try { await responsiveSuite(s, size) } catch (e) { bad('bug', 'responsive suite completes', String(e && e.message || e), await shot(page, 'responsive-failed')) }
    await s.checkErrors('responsive')
  }

  // --- Monkey -------------------------------------------------------------------------------------
  if (enabled('monkey')) {
    currentScenario = 'monkey'
    resetServer()
    const seed = 20260401 + size.w * 100 + size.h
    console.log(`MONKEY ${size.label} seed=${seed} steps=${MONKEY_STEPS}`)
    try { await s.monkey(seed, MONKEY_STEPS) } catch (e) { bad('bug', 'monkey completes', String(e && e.message || e), await shot(page, 'monkey-crash')) }
  }

  // A last screenshot of the resting state.
  await shot(page, 'end')
  await ctx.close()
}

// Placeholders filled by the scenario sections below.
let flowCreate, edgeSuite, networkSuite, responsiveSuite, uxSuite, fixSuite


// ---------------------------------------------------------------------------------------------------
// Full happy path: create, verify, change everything, sign out/in, forgot, delete.
// ---------------------------------------------------------------------------------------------------
flowCreate = async function (s) {
  const page = s.page
  let accountPassword = PASSWORD
  resetServer()
  await s.openHud('account')
  check(await s.waitView('welcome'), 'bug', 'create: Keep your museum opens', `view=${s.view()}`)
  await shot(page, 'flow-01-welcome')
  if (s.size.phone) await s.auditTargets('create welcome')
  await s.tapAction('begin_create')
  check(await s.waitView('birthday'), 'bug', 'create: Make an account opens Step 1')
  // The tray's own Next/Go, when the touch device raised it.
  if (s.size.touch) {
    const tray = await s.tray()
    if (tray.on) {
      check(tray.send === 'Next' || tray.send === 'Go', 'jank', 'create: the tray send key says Next/Go', `send=${tray.send}`, await shot(page, 'flow-02-tray'))
    }
  }
  const today = new Date()
  await s.pickMonth(3); await s.pickYear(2010)
  const nextStop = await s.ensure('birthday_next')
  const t0 = Date.now()
  await s.tapStage(nextStop)
  const details = await s.waitView('details')
  const tapMs = Date.now() - t0
  check(Boolean(details), 'bug', 'create: an adult birthday opens Step 2')
  if (tapMs > 600) bad('jank', 'create: tap -> visible change is under 600 ms', `${tapMs} ms`, await shot(page, 'flow-03-slow-details'))
  else ok('create: tap -> visible change', `${tapMs} ms`)
  await shot(page, 'flow-03-details')
  if (s.size.phone) await s.auditTargets('create details')
  await s.checkInputs('create details')
  await s.setValue('email', EMAIL)
  await s.setValue('password', PASSWORD)
  // Values survive a re-render (the news checkbox redraws the card).
  await s.tapAction('toggle_news_opt_in')
  const val = await page.evaluate(() => document.getElementById('tm-sheet-email')?.value)
  check(val === EMAIL, 'bug', 'create: the email survives the news re-render', `value=${val}`)
  await s.checkInputs('create details after re-render')
  const submitMark = await s.submit()
  check(await s.waitView('check_mail', 6000), 'bug', 'create: an adult account is made and Check your mail opens', `view=${s.view()}`)
  const signUp = seen.filter((r) => r.path === '/api/me/sign-up').at(-1)
  check(Boolean(signUp && JSON.parse(signUp.body).adult === true), 'bug', 'create: sign-up says adult: true')
  await shot(page, 'flow-04-check-mail')
  // Check your mail: the round close, the I've confirmed it button and the resend countdown, then the
  // focus re-check moves the card to the menu on its own once the address is verified.
  check(Boolean(s.chrome()?.close === 'true'), 'bug', 'check mail: the card has its round close', JSON.stringify(s.chrome()))
  check(Boolean(s.stop('recheck')), 'bug', "check mail: I've confirmed it is offered")
  check((s.linkLabel('resend') || '') === 'Send it again', 'jank', 'check mail: a fresh card offers Send it again', s.linkLabel('resend') || 'no link label')
  resendCalls = 1 // the next resend answers 204
  await s.tapAction('resend')
  check(Boolean(await waitFor(() => s.any(/Sent! Give it a minute\./), 4000)), 'jank', 'check mail: a successful resend says Sent!')
  check(/^Resend in \d+ s$/.test(s.linkLabel('resend') || ''), 'jank', 'check mail: the resend cooldown shows a countdown', s.linkLabel('resend') || 'no link label')
  if (member) member.emailVerified = true
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  const auto = await s.waitView('menu', 6000)
  check(Boolean(auto), 'bug', 'check mail: a focus re-check moves on once verified', `view=${s.view()}`)
  check(Boolean(s.last(/^TM_SHEET note Email confirmed\./)), 'bug', 'check mail: the confirmation is shown after verifying', s.last(/^TM_SHEET note /)?.text || '')
  await shot(page, 'flow-05-menu')
  check(Boolean(s.last(/^TM_SHEET pass .* confirmed/)), 'bug', 'create: the pass shows a confirmed email', s.last(/^TM_SHEET pass /)?.text || '')

  // Name: open, save, then reroll.
  await s.tapAction('view_name')
  check(await s.waitView('name'), 'bug', 'name: the pass opens Your name')
  await s.setValue('name', '  Mossy  ')
  const nameMark = await s.submit()
  check(Boolean(await waitFor(() => /Name saved\./.test(s.last(/^TM_SHEET note /)?.text || ''), 5000)), 'bug', 'name: Save returns to Your account with a note', s.last(/^TM_SHEET note /)?.text || '')
  const nameReq = seen.filter((r) => r.path === '/api/me/name' && r.method === 'PUT').at(-1)
  check(Boolean(nameReq && JSON.parse(nameReq.body).name === 'Mossy'), 'jank', 'name: Save trims leading/trailing spaces', nameReq?.body || 'no request')
  await s.tapAction('view_name')
  await s.waitView('name')
  const rr = await s.tapAction('reroll')
  check(Boolean(await waitFor(() => /Mossy Duckling|Name saved|TM_SHEET account menu/.test(s.last(/^TM_SHEET (pass|note|account)/)?.text || ''), 5000)), 'jank', 'name: Pick a name for me answers', s.last(/^TM_SHEET (pass|note|account)/)?.text || '')
  if (s.view() === 'name') { await s.tapAction('menu'); await s.waitView('menu') }
  await shot(page, 'flow-06-name')

  // Email and password.
  await s.tapAction('open_details')
  await s.waitView('account_details')
  await s.tapAction('change_email')
  check(Boolean(await waitFor(() => s.stop('submit'))), 'bug', 'email: Change email opens the inline form')
  await s.setValue('new_email', TAKEN)
  await s.setValue('email_password', PASSWORD)
  await s.submit()
  check(Boolean(await waitFor(() => s.any(/That email already has an account\./), 5000)), 'bug', 'email: a taken new email gets its inline line')
  await shot(page, 'flow-07-email-taken')
  await s.setValue('new_email', NEW_EMAIL)
  await s.submit()
  check(Boolean(await waitFor(() => s.any(/Check your new inbox\./), 5000)), 'bug', 'email: a new address says check the new inbox')
  await s.tapAction('change_password')
  await s.setValue('current', PASSWORD)
  await s.setValue('next', 'password')
  await s.submit()
  check(Boolean(await waitFor(() => s.any(/That password is too common\./), 5000)), 'bug', 'password: weak_password gets its own line')
  await s.setValue('next', 'a-better-password-2')
  await s.submit()
  accountPassword = 'a-better-password-2'
  check(Boolean(await waitFor(() => /Password changed\./.test(s.last(/^TM_SHEET note /)?.text || ''), 5000)), 'bug', 'password: a good password changes')
  await shot(page, 'flow-08-password')
  await s.tapAction('menu')
  await s.waitView('menu')

  // Sign out from the menu, then back in with the changed email.
  await s.tapAction('sign_out')
  check(await s.waitView('signin'), 'bug', 'sign out: Sign out returns to Welcome back', `view=${s.view()}`)
  await s.setValue('email', NEW_EMAIL)
  await s.setValue('password', accountPassword)
  const sm = await s.submit()
  check(await s.waitView('menu', 7000), 'bug', 'sign in: the changed email and password open Your account', `view=${s.view()}`)
  check(Boolean(s.last(/^TM_SHEET pass .*confirmed/)), 'bug', 'sign in: the pass is confirmed')
  await shot(page, 'flow-09-signed-in')

  // Forgot password from the signed-out card.
  await s.tapAction('sign_out')
  await s.waitView('signin')
  await s.tapAction('view_forgot')
  check(await s.waitView('forgot'), 'bug', 'forgot: Forgot your password opens its card')
  await s.setValue('email', NEW_EMAIL)
  await s.submit()
  check(await s.waitView('forgot_sent'), 'bug', 'forgot: the request opens Check your mail')
  check(forgot.at(-1) === NEW_EMAIL, 'bug', 'forgot: POST carries the email', String(forgot.at(-1)))
  await s.tapAction('sign_in')
  await s.waitView('signin')
  await s.setValue('email', NEW_EMAIL)
  await s.setValue('password', accountPassword)
  await s.submit()
  check(await s.waitView('menu', 7000), 'bug', 'sign in: signing back in after forgot opens Your account')
  await shot(page, 'flow-10-forgot')

  // Data + delete.
  await s.tapAction('open_data')
  check(await s.waitView('data'), 'bug', 'delete: Your data opens')
  const exportMark = s.mark()
  await s.tapAction('export')
  check(Boolean(await waitFor(() => s.since(exportMark, /^TM_EXPORT saved/), 5000)), 'bug', 'data: Download my data reads the export')
  await s.tapAction('view_delete')
  check(await s.waitView('delete'), 'bug', 'delete: Delete my account opens the confirmation')
  await s.setValue('delete', 'not-my-password')
  await s.submit()
  check(Boolean(await waitFor(() => s.any(/That password doesn't match\./), 5000)), 'bug', 'delete: a wrong password is refused')
  await shot(page, 'flow-11-delete-error')
  await s.setValue('delete', accountPassword)
  await s.submit()
  await sleep(500)
  if (!(await s.waitView('deleted', 2000)) && s.stop('continue_pending')) {
    check(false, 'jank', 'delete: an unrelated in-flight write does not block Delete behind Not saved yet', `view=${s.view()}`, await shot(page, 'delete-pending'))
    await s.tapAction('continue_pending')
  }
  check(await s.waitView('deleted', 7000), 'bug', 'delete: the right password deletes the account', `view=${s.view()}`)
  await shot(page, 'flow-12-deleted')
  check(member === null, 'bug', 'delete: the fixture account is gone')
  await s.closeSheet()
  await s.checkSheet('flow closed')
}

// ---------------------------------------------------------------------------------------------------
// Edges: birthday bounds, validation, name/email edges, close/reopen, back buttons, focus/caret.
// ---------------------------------------------------------------------------------------------------
edgeSuite = async function (s, size) {
  const page = s.page
  const today = new Date()
  // The birthday step is chips + a wheel, so only real dates are offered. The age rule itself is
  // unchanged (a same-month 13th birthday is still refused on purpose).
  const cases = [
    { name: 'adult 2010', month: 3, year: 2010, expect: 'details' },
    { name: '13 this month (age rule unchanged)', month: today.getMonth() + 1, year: today.getFullYear() - 13, expect: 'too_young' },
    { name: '12 years old', month: 1, year: today.getFullYear() - 12, expect: 'too_young' },
    { name: '14 years old last month', month: today.getMonth() === 0 ? 1 : today.getMonth(), year: today.getFullYear() - 14, expect: 'details' },
  ]
  for (const c of cases) {
    resetServer()
    await s.ensureClosed('birthday cases')
    await s.openHud('account')
    await s.waitView('welcome')
    await s.tapAction('begin_create')
    await s.waitView('birthday')
    await s.pickMonth(c.month)
    const pickedYear = await s.pickYear(c.year)
    check(pickedYear, 'bug', `birthday: the year wheel reaches ${c.year}`, `wheel=${JSON.stringify(s.yearWheel())}`)
    await s.tapAction('birthday_next')
    await sleep(350)
    const v = s.view()
    check(v === c.expect, 'bug', `birthday: ${c.name} -> ${c.expect}`, `actual=${v}`, v !== c.expect ? await shot(page, `birthday-${c.month}-${c.year}`) : null)
    if (v === 'too_young') await shot(page, `too-young-${c.month}-${c.year}`)
    await s.ensureClosed(`birthday ${c.name}`)
  }

  // No number fields at all: 12 month chips and a year wheel, and Next only appears once both exist.
  resetServer()
  await s.openHud('account'); await s.waitView('welcome')
  await s.tapAction('begin_create'); await s.waitView('birthday')
  const numberFields = await page.evaluate(() => document.querySelectorAll('#tm-sheet-month,#tm-sheet-year').length)
  check(numberFields === 0, 'bug', 'birthday: there is no month/year number field (no keyboard)', `${numberFields} field(s)`)
  check(!s.stop('birthday_next'), 'bug', 'birthday: Next is disabled until month and year are chosen')
  await s.pickMonth(4)
  check(!s.stop('birthday_next'), 'bug', 'birthday: a month alone leaves Next disabled')
  await s.pickYear(2010)
  check(Boolean(s.stop('birthday_next')), 'bug', 'birthday: both choices enable Next')
  await shot(page, 'birthday-chips-wheel')
  await s.ensureClosed('birthday picker')

  // Empty and invalid email/password on Step 2.
  resetServer()
  await s.openHud('account'); await s.waitView('welcome')
  await s.tapAction('begin_create'); await s.waitView('birthday')
  await s.pickMonth(4); await s.pickYear(2010)
  await s.tapAction('birthday_next'); await s.waitView('details')
  await s.submit()
  const emptyMail = await waitFor(() => s.any(/Use a real email address\./), 4000)
  const emptyPass = await waitFor(() => s.any(/Use at least 8 characters\./), 4000)
  check(Boolean(emptyMail && emptyPass), 'bug', 'details: an empty form names the email and the password field', `mail=${Boolean(emptyMail)} pass=${Boolean(emptyPass)}`)
  await shot(page, 'edges-empty')
  await s.setValue('email', 'not-an-email')
  await s.setValue('password', 'short')
  await s.submit()
  const badMail = await waitFor(() => s.any(/Use a real email address\./), 4000)
  const badPass = await waitFor(() => s.any(/Use at least 8 characters\./), 4000)
  check(Boolean(badMail && badPass), 'bug', 'details: an invalid email and a short password each get their own line', `mail=${Boolean(badMail)} pass=${Boolean(badPass)}`)
  await shot(page, 'edges-invalid')
  // Taken email (the flow's M.EMAIL_TAKEN_BASE bug should surface here).
  await s.setValue('email', TAKEN)
  await s.setValue('password', PASSWORD)
  await s.submit()
  const taken = await waitFor(() => s.any(/That email already has an account\./), 5000)
  check(Boolean(taken), 'bug', 'details: a taken email shows "That email already has an account"', 'no error line appeared', !taken ? await shot(page, 'edges-taken-email') : null)
  await s.closeSheet()

  // Close mid-flow and reopen: state should reset sensibly (fresh welcome, no values).
  resetServer()
  await s.openHud('account'); await s.waitView('welcome')
  await s.tapAction('begin_create'); await s.waitView('birthday')
  await s.pickMonth(6); await s.pickYear(2010)
  await s.closeSheet()
  await s.openHud('account')
  const reopened = await s.waitView('welcome') || await s.waitAccount()
  check(Boolean(reopened), 'bug', 'close/reopen: opening the card again shows a fresh screen', `view=${s.view()}`)
  await s.tapAction('begin_create'); await s.waitView('birthday')
  const keptChip = s.last(/^TM_SHEET month 6 /)?.text || ''
  check(Boolean(s.last(/^TM_SHEET month 6 off/)), 'jank', 'close/reopen: a closed draft does not keep its birthday', keptChip, / on/.test(keptChip) ? await shot(page, 'edges-reopen-stale') : null)
  await shot(page, 'edges-reopen')
  await s.ensureClosed('close/reopen')

  // Very long email (near the 320 max), long name (40), emoji, paste.
  resetServer(); fixtureMember({ email: 'a'.repeat(300) + '@example.test' })
  await s.openHud('account'); await s.waitView('menu')
  await s.tapAction('view_name'); await s.waitView('name')
  await s.setValue('name', 'M'.repeat(40))
  await s.submit()
  check(Boolean(await waitFor(() => s.any(/Use 2.20 characters\./), 4000)), 'bug', 'name: 40 characters is refused as too long', s.last(/^TM_SHEET error /)?.text || '')
  await shot(page, 'edges-long-name')
  await s.setValue('name', 'Mossy 🦊')
  await s.submit()
  check(Boolean(await waitFor(() => s.any(/Use letters, numbers, spaces/), 4000)), 'bug', 'name: an emoji is refused', s.last(/^TM_SHEET error /)?.text || '')
  await s.setValue('name', 'Mossy Fox')
  await s.submit()
  await waitFor(() => s.view() === 'menu', 5000)
  await s.tapAction('open_details'); await s.waitView('account_details')
  await s.tapAction('change_email')
  await s.setValue('new_email', 'b'.repeat(400) + '@example.test', { paste: true })
  await s.setValue('email_password', PASSWORD)
  const longVal = await page.evaluate(() => document.getElementById('tm-sheet-new_email')?.value.length)
  // insertText bypasses maxlength in Chromium; a real paste is truncated. Record it, do not fail.
  if (longVal !== 320) console.log(`LABONLY ${size.label} paste length=${longVal} (Playwright insertText bypasses maxlength)`)
  await s.checkInputs('long email')
  await s.closeSheet()

  // Back on every view that has one.
  resetServer()
  await s.openHud('account'); await s.waitView('welcome')
  await s.tapAction('begin_create'); await s.waitView('birthday')
  const b1 = await s.tapAction('back_welcome')
  check(Boolean(await waitFor(() => s.view() === 'welcome', 4000)), 'bug', 'back: birthday Back returns to Keep your museum')
  await s.tapAction('begin_create'); await s.waitView('birthday')
  await s.pickMonth(5); await s.pickYear(2010)
  await s.tapAction('birthday_next'); await s.waitView('details')
  await s.tapAction('back_birthday')
  check(Boolean(await waitFor(() => s.view() === 'birthday', 4000)), 'bug', 'back: details Back returns to Step 1')
  await s.tapAction('birthday_next'); await s.waitView('details')
  await s.tapAction('back_birthday'); await s.waitView('birthday')
  await s.closeSheet()

  await s.openHud('account'); await s.waitView('welcome')
  await s.tapAction('sign_in'); await s.waitView('signin')
  await s.tapAction('view_forgot'); await s.waitView('forgot')
  await s.tapAction('back_to_signin')
  check(Boolean(await waitFor(() => s.view() === 'signin', 4000)), 'bug', 'back: forgot Back returns to Welcome back')
  await s.closeSheet()

  fixtureMember()
  await s.openHud('account'); await s.waitView('menu')
  await s.tapAction('open_details'); await s.waitView('account_details')
  await s.tapAction('menu'); await s.waitView('menu')
  await s.tapAction('open_emails'); await s.waitView('emails')
  await s.tapAction('menu'); await s.waitView('menu')
  await s.tapAction('open_data'); await s.waitView('data')
  await s.tapAction('view_delete'); await s.waitView('delete')
  await s.tapAction('back_data')
  const backData = await waitFor(() => s.view() === 'data', 4000)
  check(Boolean(backData), 'bug', 'back: delete Back returns to Your data', `view=${s.view()}`)
  if (backData) { await s.tapAction('menu'); await s.waitView('menu') }
  else {
    // The fixed header can be lifted off the screen by the field focus (kb_shift); recover for the
    // rest of the suite and let the finding stand.
    await s.ensureClosed('delete back stuck')
    await s.openHud('account'); await s.waitView('menu')
  }
  await s.tapAction('view_name'); await s.waitView('name')
  await s.tapAction('menu'); await s.waitView('menu')
  await s.closeSheet()

  // Focus, caret and value survival on desktop and touch.
  resetServer(); fixtureMember({ name: 'Mossy Fox' })
  await s.openHud('account'); await s.waitView('menu')
  await s.tapAction('view_name'); await s.waitView('name')
  await s.setValue('name', 'Mossy Fox')
  await s.focusField('name')
  const caret0 = await page.evaluate(() => { const e = document.getElementById('tm-sheet-name'); e.selectionStart = e.selectionEnd = 3; return e.selectionStart })
  check(caret0 === 3, 'jank', 'caret: the page field keeps a mid-text caret', `caret=${caret0}`)
  await page.keyboard.type('XY')
  const typed = await page.evaluate(() => document.getElementById('tm-sheet-name').value)
  check(typed === 'MosXYsy Fox', 'bug', 'caret: typing lands at the caret', `value=${typed}`)
  await s.closeSheet()
  await s.openHud('account'); await s.waitView('menu')
  await s.tapAction('view_name'); await s.waitView('name')
  const nameVisible = () => page.evaluate(() => {
    const e = document.getElementById('tm-sheet-name')
    return Boolean(e) && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0
  })
  await waitFor(nameVisible, 4000)
  const kept = await page.evaluate(() => document.getElementById('tm-sheet-name')?.value || '')
  check(kept === 'Mossy Fox', 'jank', 'focus: reopening Your name starts from the saved name, not unsaved typing', `value=${kept}`)
  await s.closeSheet()

  // The values survive a re-render on details (news toggle).
  resetServer()
  await s.openHud('account'); await s.waitView('welcome')
  await s.tapAction('begin_create'); await s.waitView('birthday')
  await s.pickMonth(9); await s.pickYear(2010)
  await s.tapAction('birthday_next'); await s.waitView('details')
  await s.setValue('email', 'render@example.test')
  await s.tapAction('toggle_news_opt_in')
  const survived = await page.evaluate(() => document.getElementById('tm-sheet-email')?.value)
  check(survived === 'render@example.test', 'bug', 'focus: a field value survives a redraw', `value=${survived}`)
  await s.closeSheet()
}

// ---------------------------------------------------------------------------------------------------
// Network: latency, 500, network failure, 401 mid-flow, slow boot, double taps, open in flight.
// ---------------------------------------------------------------------------------------------------
networkSuite = async function (s, size) {
  const page = s.page
  const today = new Date()
  // 1. Latency 400 ms on sign-in, then 2500 ms with a triple tap: still one POST.
  for (const latency of [400, 2500]) {
    resetServer(); fixtureMember()
    await s.openHud('account'); await s.waitView('menu')
    await s.tapAction('sign_out'); await s.waitView('signin')
    await s.setValue('email', EMAIL)
    await s.setValue('password', PASSWORD)
    NET.latency = latency
    const before = seen.filter((r) => r.path === '/api/me/sign-in').length
    const t0 = Date.now()
    await s.submit(3)
    const menu = await s.waitView('menu', latency + 7000)
    const ms = Date.now() - t0
    check(Boolean(menu), 'bug', `network: sign-in with ${latency} ms latency reaches Your account`, `${ms} ms`, !menu ? await shot(page, `latency-${latency}`) : null)
    const made = seen.filter((r) => r.path === '/api/me/sign-in').length - before
    check(made === 1, 'bug', `network: ${latency} ms latency + triple tap sends one POST`, `sent ${made}`, made > 1 ? await shot(page, `double-submit-${latency}`) : null)
    // Sign in is three sequential requests (sign-in, /api/me, the name read), so ~3x the latency.
    if (ms > latency * 3 + 2000) bad('jank', `network: ${latency} ms latency answers promptly`, `${ms} ms for three ${latency} ms requests`)
    else ok(`network: ${latency} ms latency`, `${ms} ms`)
    NET.latency = 0
    if (s.view() === 'menu') { await s.tapAction('sign_out'); await s.waitView('signin') }
    await s.closeSheet()
  }

  // 2. Sign-in during a request: close and reopen before the answer.
  resetServer(); fixtureMember()
  await s.openHud('account'); await s.waitView('menu')
  await s.tapAction('sign_out'); await s.waitView('signin')
  await s.setValue('email', EMAIL); await s.setValue('password', PASSWORD)
  NET.latency = 2500
  await s.submit()
  await sleep(120)
  await s.closeSheet()
  await s.openHud('account')
  const during = await waitFor(() => s.sheetOpen() === 'account' && Boolean(s.view()), 3000)
  check(Boolean(during), 'jank', 'network: reopening while a request is in flight shows a card', `sheet=${s.sheetOpen()} view=${s.view()}`)
  await sleep(3000)
  check(s.view() === 'menu' || s.view() === 'signin', 'bug', 'network: a late answer lands without a stuck card', `view=${s.view()}`, await shot(page, 'inflight-answer'))
  NET.latency = 0
  await s.closeSheet()

  // 3. 500 on sign-in: the generic message, no crash.
  resetServer(); fixtureMember()
  await s.openHud('account'); await s.waitView('menu')
  await s.tapAction('sign_out'); await s.waitView('signin')
  await s.setValue('email', EMAIL); await s.setValue('password', PASSWORD)
  NET.failRoute = 'api/me/sign-in'; NET.failStatus = 500; NET.failLeft = 1
  await s.submit()
  const e500 = await waitFor(() => s.any(/Something went wrong, try again\./), 5000)
  const tail = seen.slice(-5).map((r) => `${r.method} ${r.path} ${r.status}`).join(' | ')
  check(Boolean(e500), 'bug', 'network: a 500 says "Something went wrong, try again"', `${s.last(/^TM_SHEET error /)?.text || 'no error'} reqs=${tail} recent=${s.lines.slice(-10).map((l) => l.text).join(' || ')}`, !e500 ? await shot(page, 'network-500') : null)
  await shot(page, 'network-500')
  await s.closeSheet()

  // 4. Network failure (socket destroyed) on sign-in.
  resetServer(); fixtureMember()
  await s.openHud('account'); await s.waitView('menu')
  await s.tapAction('sign_out'); await s.waitView('signin')
  await s.setValue('email', EMAIL); await s.setValue('password', PASSWORD)
  NET.netFailRoute = 'api/me/sign-in'
  await s.submit()
  const enet = await waitFor(() => s.any(/You seem to be offline\./), 8000)
  const tail2 = seen.slice(-5).map((r) => `${r.method} ${r.path} ${r.status}`).join(' | ')
  check(Boolean(enet), 'bug', 'network: a dead socket says "You seem to be offline"', `${s.last(/^TM_SHEET error /)?.text || 'no error'} reqs=${tail2}`, !enet ? await shot(page, 'network-dead') : null)
  await shot(page, 'network-dead')
  NET.netFailRoute = ''
  await s.closeSheet()

  // 5. 401 mid-flow: a refresh after 409 resend finds /api/me signed out -> Welcome back.
  resetServer()
  await s.openHud('account'); await s.waitView('welcome')
  await s.tapAction('begin_create'); await s.waitView('birthday')
  await s.pickMonth(7); await s.pickYear(2010)
  await s.tapAction('birthday_next'); await s.waitView('details')
  await s.setValue('email', 'mid401@example.test'); await s.setValue('password', PASSWORD)
  await s.submit(); await s.waitView('check_mail')
  NET.resend409 = true
  NET.me401 = true
  await s.tapAction('resend')
  const back = await s.waitView('signin', 6000)
  check(Boolean(back), 'bug', 'network: a 401 mid-flow returns to Welcome back', `view=${s.view()}`, !back ? await shot(page, 'network-401') : null)
  await shot(page, 'network-401')
  NET.me401 = false
  await s.closeSheet()

  // 6. Slow /api/me at boot: the loading card shows, then the member.
  resetServer(); fixtureMember()
  NET.slowMe = 6000
  await s.page.reload({ waitUntil: 'domcontentloaded' })
  await waitFor(() => s.any(/TM_HUD screen /), 30000, 100)
  await sleep(1200)
  await s.openHud('account')
  const loading = await s.waitView('loading', 2500)
  check(Boolean(loading), 'jank', 'network: slow /api/me shows the loading card', `view=${s.view()}`, !loading ? await shot(page, 'slow-me-loading') : null)
  check(Boolean(s.last(/^TM_SHEET spinner/)), 'jank', 'loading: the empty account card shows a spinner', s.last(/^TM_SHEET /)?.text || '')
  if (loading) await shot(page, 'slow-me-loading')
  const menu = await s.waitView('menu', 12000)
  check(Boolean(menu), 'bug', 'network: slow /api/me resolves to Your account', `view=${s.view()}`, !menu ? await shot(page, 'slow-me-done') : null)
  NET.slowMe = 0
  await s.closeSheet()
}

// ---------------------------------------------------------------------------------------------------
// UX capture: the ordinary screens at their default state (with the tray if it auto-opens), plus the
// return-key/primary-button measurements the UX review needs.
// ---------------------------------------------------------------------------------------------------
uxSuite = async function (s) {
  const page = s.page
  const today = new Date()
  resetServer()
  await s.openHud('account')
  await s.waitView('welcome')
  await shot(page, 'ux-01-welcome')
  await s.auditTargets('ux welcome')
  await s.tapAction('begin_create'); await s.waitView('birthday')
  await shot(page, 'ux-02-birthday')
  await s.auditTargets('ux birthday')
  const trayB = await s.tray()
  console.log(`UXMETRIC ${s.size.label} birthday tray=${trayB.on ? trayB.send : 'off'} button=${(s.stop('birthday_next')?.h || 0) * (await s.info()).canvas.h / stageOf(await s.info()).H}`)
  await s.pickMonth(3); await s.pickYear(2010)
  await s.tapAction('birthday_next'); await s.waitView('details')
  await shot(page, 'ux-03-details')
  await s.auditTargets('ux details')
  // The owner's option A: on a sideways phone the idle card is a full-height sheet; typing in a
  // field stops it above the tray and hides the other fields (which come back when the tray closes).
  if (s.size.phone && !s.size.upright) {
    const stage = stageOf(await s.info())
    const c = s.card()
    check(Boolean(c) && Math.abs(c.y - 12) < 1 && Math.abs(c.h - (stage.H - 24)) < 1, 'jank',
      'sideways details: the card fills the stage height', `card=${JSON.stringify(c)} stageH=${stage.H}`)
  }
  await s.focusField('email'); await sleep(250)
  await shot(page, 'ux-03b-details-typing')
  if (s.size.phone && !s.size.upright) {
    const stage = stageOf(await s.info())
    const c = s.card()
    check(Boolean(c) && c.h < stage.H - 24, 'jank', 'sideways details typing: the card stops above the tray', `card=${JSON.stringify(c)}`)
    check(s.field('password') === null, 'jank', 'sideways details typing: the other field is hidden')
    check((await s.tray()).pillOn === false, 'jank', 'sideways details typing: the tray pill does not duplicate the visible field')
    await s.dismissTray(); await sleep(250)
    check(s.field('password') !== null, 'jank', 'sideways details: the other field returns when the tray closes')
  }
  console.log(`UXMETRIC ${s.size.label} details tray=${(await s.tray()).send} submitH=${((s.stop('submit')?.h || 0) * (await s.info()).canvas.h / stageOf(await s.info()).H).toFixed(1)}`)
  await s.setValue('email', EMAIL); await s.setValue('password', PASSWORD)
  await shot(page, 'ux-04-details-filled')
  await s.submit(); await s.waitView('check_mail')
  await shot(page, 'ux-05-check-mail')
  await s.auditTargets('ux check mail')
  if (member) member.emailVerified = true
  NET.resend409 = true
  await s.tapAction('resend'); await s.waitView('menu')
  await shot(page, 'ux-06-menu')
  await s.auditTargets('ux menu')
  await s.tapAction('open_details'); await s.waitView('account_details')
  await shot(page, 'ux-07-account-details')
  await s.tapAction('change_email'); await shot(page, 'ux-08-email-form')
  await s.tapAction('cancel_form')
  await s.tapAction('menu'); await s.waitView('menu')
  await s.tapAction('open_emails'); await s.waitView('emails'); await shot(page, 'ux-09-emails')
  await s.tapAction('menu'); await s.waitView('menu')
  await s.tapAction('open_data'); await s.waitView('data'); await shot(page, 'ux-10-data')
  await s.tapAction('view_delete'); await s.waitView('delete'); await shot(page, 'ux-11-delete')
  await s.auditTargets('ux delete')
  await s.ensureClosed('ux delete')
  await s.openHud('account'); await s.waitView('menu')
  await s.tapAction('sign_out'); await s.waitView('signin')
  await shot(page, 'ux-12-signin')
  await s.focusField('email'); await sleep(250)
  await shot(page, 'ux-12b-signin-typing')
  if (s.size.phone && !s.size.upright) {
    check(s.field('password') === null, 'jank', 'sideways sign-in typing: the other field is hidden')
    check((await s.tray()).pillOn === false, 'jank', 'sideways sign-in typing: the tray pill does not duplicate the visible field')
    await s.dismissTray(); await sleep(250)
    check(s.field('password') !== null, 'jank', 'sideways sign-in: the other field returns when the tray closes')
  }
  await s.tapAction('view_forgot'); await s.waitView('forgot')
  await shot(page, 'ux-13-forgot')
  await s.setValue('email', EMAIL); await s.submit(); await s.waitView('forgot_sent')
  await shot(page, 'ux-14-forgot-sent')
  await s.tapAction('sign_in'); await s.waitView('signin')
  fixtureMember()
  await s.setValue('email', EMAIL); await s.setValue('password', PASSWORD); await s.submit()
  await s.waitView('menu', 7000)
  await shot(page, 'ux-15-signed-in')
  await s.tapAction('view_name'); await s.waitView('name'); await shot(page, 'ux-16-name')
  await s.ensureClosed('ux name')
  // The guest-of-any-age view, so the screenshot set covers it too.
  resetServer()
  await s.openHud('account'); await s.waitView('welcome')
  await s.tapAction('begin_create'); await s.waitView('birthday')
  await s.pickMonth(today.getMonth() + 1); await s.pickYear(today.getFullYear() - 13)
  await s.tapAction('birthday_next'); await s.waitView('too_young')
  await shot(page, 'ux-17-too-young')
  await s.ensureClosed('ux too young')
}

// ---------------------------------------------------------------------------------------------------
// Targeted regression checks: each fixed bug and UX item gets a check that failed before the fix.
// ---------------------------------------------------------------------------------------------------
fixSuite = async function (s, size) {
  const page = s.page
  // Menu scroll cue (only when the content is taller than the card).
  resetServer(); fixtureMember()
  await s.openHud('account'); await s.waitView('menu')
  const sm = s.scrollMax()
  if (sm > 0) {
    check(Boolean(s.last(/^TM_SHEET scrollcue /)), 'jank', 'menu: a scroll cue marks content below the fold', `scroll=${sm}`, await shot(page, 'fix-menu-cue'))
  } else {
    ok('menu: the card fits, so no scroll cue is needed')
  }
  await s.tapAction('sign_out'); await s.waitView('signin')

  // No keyboard until a field is tapped, and the sign-in copy is the returning player's.
  const tray0 = await s.tray()
  check(!tray0.on, 'bug', 'tray: opening a view with fields does not open the keyboard', JSON.stringify(tray0), tray0.on ? await shot(page, 'fix-tray-auto') : null)
  const placeholder = await page.evaluate(() => document.getElementById('tm-sheet-password')?.placeholder || '')
  check(placeholder === 'Your password', 'quick', 'copy: the sign-in password placeholder is Your password', placeholder)
  const phColor = await page.evaluate(() => {
    const e = document.getElementById('tm-sheet-email')
    return e ? getComputedStyle(e, '::placeholder').color : ''
  })
  check(phColor === 'rgb(107, 107, 107)', 'quick', 'contrast: placeholder text is #6b6b6b on the cream card', phColor)
  const first = s.stops()[0]
  check(Boolean(first) && first.action !== 'close', 'quick', 'desktop: the first Tab stop is a control in the card, not the scrim close', JSON.stringify(first))
  check((s.buttonLabel('submit') || '').includes('Sign in'), 'quick', 'copy: the sign-in CTA is Sign in', s.buttonLabel('submit') || '')

  if (size.touch) {
    // Next / Go: tapping the email field opens the tray on Next; Next moves to password, Go submits.
    await s.focusField('email')
    let tray = await s.tray()
    check(tray.on, 'bug', 'tray: tapping a field opens the keyboard', JSON.stringify(tray))
    check(tray.send === 'Next', 'bug', 'focus: the first field key says Next', tray.send)
    await page.locator('#tm-kb [data-k="send"]:visible').first().click({ force: true }).catch(() => {})
    await sleep(250)
    tray = await s.tray()
    check(tray.send === 'Go', 'bug', 'focus: the last field key says Go', tray.send)
    const active = await page.evaluate(() => (document.activeElement || {}).id || '')
    check(active === 'tm-sheet-password', 'bug', 'focus: Next moves to the next field', active)
    check(!tray.pillOn, 'jank', 'tray: the docked pill is hidden for a sheet field so it cannot cover it', JSON.stringify(tray.pill))
    await s.checkInputs('fix: focused field stays above the tray')

    // A tap on the card while the tray is up closes the tray AND performs the tap: one tap on the round
    // close closes the card (before the fix the scrim only dismissed the keyboard).
    const round = s.lastMatch(/^TM_SHEET round close ([\d.]+) ([\d.]+)/)
    check(Boolean(round), 'bug', 'tray: the card still shows its round close while a field is focused')
    if (round) {
      const info = await s.info()
      const shift = await s.shiftCss(info)
      const p = toPage(info, { x: +round[1] - 22, y: +round[2] - 22, w: 44, h: 44 })
      await s.tapPage(p.x + p.w / 2, p.y + p.h / 2 - shift)
      const closed = await waitFor(() => s.sheetOpen() === null, 2500)
      check(Boolean(closed), 'bug', 'tray: one tap on the card closes the tray and acts (no swallowed tap)', `sheet=${s.sheetOpen()} tray=${(await s.tray()).on}`, !closed ? await shot(page, 'fix-scrim-swallow') : null)
      if (!closed) await s.ensureClosed('fixes scrim')
    }
  }

  // Error next to its field, clearing as soon as it is edited.
  resetServer(); fixtureMember()
  await s.openHud('account'); await s.waitView('menu')
  await s.tapAction('sign_out'); await s.waitView('signin')
  await s.setValue('email', EMAIL); await s.setValue('password', 'wrong-password')
  await s.submit()
  const wrong = await waitFor(() => s.any(/That email and password don't match\./), 5000)
  check(Boolean(wrong), 'bug', 'errors: a wrong password gets its specific line next to the field', s.last(/^TM_SHEET error /)?.text || '')
  if (s.size.phone && s.size.touch && !s.size.upright) {
    // The focused field's error line lives inside the same field block the typing card keeps.
    await shot(page, 'fix-typing-error')
    await s.checkInputs('fix: the error field stays above the tray')
  }
  await s.setValue('password', PASSWORD)
  await sleep(150)
  check(!s.block().some((l) => l.startsWith('TM_SHEET error ')), 'bug', 'errors: editing the field clears its error at once')
  // A submitting button says so and cannot be pressed twice.
  NET.latency = 1500; NET.latencyRoute = 'api/me/sign-in'
  const beforeSign = seen.filter((r) => r.path === '/api/me/sign-in').length
  await s.submit()
  await sleep(200)
  // A sideways typing card hides the submit button with the other blocks, so bring the idle card back
  // (the request keeps running) before reading the busy label; the longer latency leaves it in flight.
  if (s.size.touch && (await s.tray()).on) { await s.dismissTray(); await sleep(180) }
  const busy = s.buttonLabel('submit') || ''
  check(busy.includes('Signing in'), 'quick', 'loading: the submit button says Signing in while it waits', busy)
  const menu = await s.waitView('menu', 7000)
  check(Boolean(menu), 'bug', 'loading: the busy sign-in still lands on Your account', `view=${s.view()}`)
  const sent = seen.filter((r) => r.path === '/api/me/sign-in').length - beforeSign
  check(sent === 1, 'bug', 'loading: a busy button cannot submit twice', `sent ${sent}`)
  NET.latency = 0; NET.latencyRoute = ''

  // Your name waits for the saved value (no generated default flashing, no late overwrite).
  resetServer(); fixtureMember({ name: 'Mossy Fox' })
  NET.latency = 1200; NET.latencyRoute = 'api/me/name'
  await s.openHud('account'); await s.waitView('menu')
  await s.tapAction('view_name')
  await sleep(300)
  const nameShown = () => page.evaluate(() => {
    const e = document.getElementById('tm-sheet-name')
    return Boolean(e) && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0
  })
  const fieldShown = await nameShown()
  check(!fieldShown, 'bug', 'name: no editable generated default before the saved name arrives', `field shown=${fieldShown}`)
  check(Boolean(s.last(/^TM_SHEET note Loading your name/)), 'jank', 'name: a neutral loading line stands in for the default')
  const appeared = await waitFor(nameShown, 5000)
  check(Boolean(appeared), 'bug', 'name: the field appears when the saved name arrives')
  const nameValue = appeared ? await page.evaluate(() => document.getElementById('tm-sheet-name')?.value || '') : ''
  check(nameValue === 'Mossy Fox', 'bug', 'name: the field shows the saved name, not the generated default', nameValue)
  NET.latency = 0; NET.latencyRoute = ''
  await s.closeSheet()

  // Four rapid room-button presses send one POST /api/rooms/home.
  resetServer()
  const beforeHome = seen.filter((r) => r.method === 'POST' && r.path === '/api/rooms/home').length
  for (let i = 0; i < 4; i++) {
    await page.evaluate(() => document.getElementById('tm-toolbar-home')?.click())
    await sleep(120)
  }
  await sleep(2200)
  const homes = seen.filter((r) => r.method === 'POST' && r.path === '/api/rooms/home').length - beforeHome
  check(homes <= 1, 'bug', 'room button: four rapid taps send one POST /api/rooms/home (debounce)', `sent ${homes}`, homes > 1 ? await shot(page, 'fix-home-storm') : null)
  if (s.sheetOpen()) await s.closeSheet()

  if (s.size.phone && !s.size.upright) {
    // Two invalid fields at once are taller than the card above the tray; the focused field and its
    // own error must stay whole (the other field comes back when the tray closes).
    resetServer()
    await s.openHud('account'); await s.waitView('welcome')
    await s.tapAction('begin_create'); await s.waitView('birthday')
    await s.pickMonth(3); await s.pickYear(2010)
    await s.tapAction('birthday_next'); await s.waitView('details')
    await s.setValue('email', 'bad'); await s.setValue('password', 'short')
    await s.submit()
    await sleep(350)
    check(s.field('password') === null, 'jank', 'typing: two invalid fields keep only the focused field on the tray card')
    check(Boolean(s.field('email')), 'jank', 'typing: two invalid fields focus the first error')
    await s.checkInputs('fix: two invalid fields keep the focused field above the tray')
    await shot(page, 'fix-two-field-errors')
    await s.dismissTray(); await sleep(250)
    check(Boolean(s.field('email')) && Boolean(s.field('password')), 'jank', 'typing: closing the tray brings both error fields back')
    await s.closeSheet()
  }

  // The create-account entry and final submit use the agreed labels.
  resetServer()
  await s.openHud('account'); await s.waitView('welcome')
  check((s.buttonLabel('begin_create') || '').includes('Make an account'), 'quick', 'copy: the entry CTA is Make an account', s.buttonLabel('begin_create') || '')
  await s.tapAction('begin_create'); await s.waitView('birthday')
  await s.pickMonth(3); await s.pickYear(2010)
  await s.tapAction('birthday_next'); await s.waitView('details')
  check((s.buttonLabel('submit') || '').includes('Create my account'), 'quick', 'copy: the final create CTA is Create my account', s.buttonLabel('submit') || '')
  await s.closeSheet()

  if (size.desktop) {
    // Birthday is keyboard accessible: Tab to a month chip, arrows move, Enter picks; Tab on to the
    // year wheel and the up/down arrows change the year (no page field and no keyboard).
    resetServer()
    await s.openHud('account'); await s.waitView('welcome')
    await s.tapAction('begin_create'); await s.waitView('birthday')
    await page.keyboard.press('Tab'); await sleep(150)
    await page.keyboard.press('ArrowRight'); await sleep(150)
    await page.keyboard.press('Enter'); await sleep(250)
    check(Boolean(s.last(/^TM_SHEET month 2 on/)), 'quick', 'birthday: Tab + arrow + Enter picks a month chip', s.last(/^TM_SHEET month /)?.text || '')
    for (let i = 0; i < 11; i++) { await page.keyboard.press('Tab'); await sleep(60) }
    await page.keyboard.press('ArrowDown'); await sleep(250)
    const wheel = s.yearWheel()
    check(Boolean(wheel && wheel.selected === 2007), 'quick', 'birthday: arrows move the year wheel', JSON.stringify(wheel))
    await s.closeSheet()
  }
}

// ---------------------------------------------------------------------------------------------------
// Responsive: rotate, Safari-bar change, sheet over a room change, sign-in tidying the toolbar/room.
// ---------------------------------------------------------------------------------------------------
responsiveSuite = async function (s, size) {
  const page = s.page
  const today = new Date()
  // Rotate / resize with Step 2 open, then put it back.
  resetServer()
  await s.openHud('account'); await s.waitView('welcome')
  await s.tapAction('begin_create'); await s.waitView('birthday')
  await s.pickMonth(8); await s.pickYear(2010)
  await s.tapAction('birthday_next'); await s.waitView('details')
  await sleep(300)
  const other = size.w > size.h ? { width: size.h, height: size.w } : { width: Math.min(1024, size.w + 100), height: size.h }
  // Only a viewport change: a real device rotates in place.
  await page.setViewportSize(other)
  await sleepFrames(page, 4)
  await sleep(500)
  await s.checkInputs(`resize ${size.w}x${size.h} -> ${other.width}x${other.height}`, { strict: true })
  await page.setViewportSize({ width: size.w, height: size.h })
  await sleepFrames(page, 4)
  await sleep(500)
  await s.checkInputs('resize back', { strict: true })
  await shot(page, 'responsive-rotate')
  // Safari bar change: same width, 40 px shorter, then back.
  await page.setViewportSize({ width: size.w, height: Math.max(240, size.h - 40) })
  await sleepFrames(page, 4)
  await sleep(500)
  await s.checkInputs('Safari bar height change', { strict: true })
  await shot(page, 'responsive-bars')
  await page.setViewportSize({ width: size.w, height: size.h })
  await sleepFrames(page, 4)
  await sleep(500)
  await s.checkInputs('Safari bars restored', { strict: true })
  // Back on birthday -> welcome via the drawn back, then close.
  await s.closeSheet()

  // The guest home sheet goes away with a room change.
  resetServer()
  await s.page.evaluate(() => document.getElementById('tm-toolbar-home')?.click())
  const home = await waitFor(() => s.sheetOpen(), 6000)
  if (home === 'home') {
    await s.page.evaluate(() => { window.__tmRoom = 'pond' })
    const closed = await waitFor(() => s.sheetOpen() === null, 12000)
    check(Boolean(closed), 'bug', 'room change: the guest home sheet closes with the room', `sheet=${s.sheetOpen()}`, !closed ? await shot(page, 'home-over-room') : null)
    await waitFor(() => s.any(/TM_ROOM enter pond /), 8000)
    await backToHall(s)
  } else {
    console.log(`SKIP ${size.label} home sheet: ${home}`)
    if (home) await s.closeSheet()
  }

  // Sign in from the room card and check the toolbar/room follow.
  resetServer(); fixtureMember()
  await s.page.evaluate(() => document.getElementById('tm-toolbar-home')?.click())
  const hs = await waitFor(() => s.sheetOpen(), 6000)
  if (hs === 'home') {
    const open = s.lastMatch(/^TM_SHEET button 1 (\S+) ([\d.]+),([\d.]+)/)
    if (open && open[1] === 'open_account') {
      const info = await s.info()
      const p = toPage(info, { x: +open[2], y: +open[3], w: 1, h: 1 })
      const mark = s.mark()
      await s.tapPage(p.x, p.y)
      await s.waitAccount(4000, mark)
    }
    if (s.view() === 'signin') {
      NET.homeOk = true
      await s.setValue('email', EMAIL)
      await s.setValue('password', PASSWORD)
      await s.submit()
      const room = await waitFor(() => s.any(/TM_ROOM enter personal /), 10000)
      check(Boolean(room), 'bug', 'sign-in from home enters the member room', 'no TM_ROOM enter personal', !room ? await shot(page, 'home-signin-room') : null)
      const closed = await waitFor(() => s.sheetOpen() === null, 6000)
      check(Boolean(closed), 'bug', 'sign-in from home closes the card', `sheet=${s.sheetOpen()}`)
      const cls = await page.evaluate(() => document.getElementById('tm-toolbar')?.className || '')
      check(!/\btm-guest\b/.test(cls), 'bug', 'sign-in updates the toolbar out of guest mode', `class=${cls}`, /\btm-guest\b/.test(cls) ? await shot(page, 'toolbar-guest') : null)
      await shot(page, 'home-signed-in')
      await backToHall(s)
    }
  }
  await s.checkSheet('responsive closed')
}


// ---------------------------------------------------------------------------------------------------
// Driver / summary
// ---------------------------------------------------------------------------------------------------
for (const size of SIZES) {
  try { await runSize(size) } catch (e) {
    currentSize = size.label
    bad('lab', 'the size run completes', String(e && e.stack || e))
  }
}

const summary = {
  generated: new Date().toISOString(),
  bundle: root,
  sizes: SIZES.map((s) => s.label),
  monkeySteps: MONKEY_STEPS,
  results: [...results.values()],
  findings,
}
writeFileSync(join(out, 'summary.json'), JSON.stringify(summary, null, 2))
for (const r of summary.results) console.log(`SUMMARY ${r.size} ${r.scenario} ${r.fail ? 'FAIL' : 'pass'} ${r.pass}/${r.pass + r.fail}`)
for (const f of findings) console.log(`FINDING ${f.kind} ${f.size} ${f.scenario} | ${f.what} | ${f.detail} | ${f.shot || ''}`)
console.log(passed ? `ok: screenshots in ${out}` : `FAILED: ${findings.length} findings; screenshots in ${out}`)
await browser.close()
server.close()
process.exit(passed ? 0 : 1)

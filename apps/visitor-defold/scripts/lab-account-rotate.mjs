// Rotation / rough-use lab for the in-game account flow (apps/visitor-defold).
//
// The bug: main/sheets/sheets.gui_script's poll_turn closed ANY open sheet as soon as the phone turned
// upright, so rotating mid sign-up threw away the step and everything typed. This lab rotates on every
// account step and checks the sheet keeps its view and values upright and after turning back. Phones
// play upright (B1-B3): only a landscape-only screen (fishing) shows the turn card, never the account
// card. The phone's own keyboard is faked by shrinking the visual viewport (as the
// other labs do) so the card is also checked against the strip left above it. It also
// covers resize/Safari-bar changes, tab hidden/shown, reload, double taps, close/reopen, offline/500/
// taken/401, very long input, paste and a monkey with random rotations.
//
// Usage (through the machine gate):
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-account-rotate.mjs \
//     dist/html5-hooks/TinyMuseums out/lab-account-rotate
//   LAB_SIZE=844x390 LAB_SCENARIOS=core ./scripts/lab-account-rotate.mjs
//   LAB_MONKEY=80 LAB_SHOT=0 ./scripts/lab-account-rotate.mjs
//
// The stand-in API is local to this lab; the real-API sign-up is a separate one-shot script.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { mkdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-account-rotate')
mkdirSync(out, { recursive: true })
const ONLY = process.env.LAB_SIZE ? process.env.LAB_SIZE.split(',') : null
const SCENARIOS = process.env.LAB_SCENARIOS ? process.env.LAB_SCENARIOS.split(',') : null
const MONKEY_STEPS = Number(process.env.LAB_MONKEY ?? 60)
const SHOT = process.env.SHOT !== '0'

const CODE = '123456'
const EMAIL = 'grown@example.test'
const MEMBER_ID = '11111111-2222-4333-8444-555555555555'
const RESEND_SECONDS = 0 // no resend throttle in this lab: it only rotates, it never asks for a resend
const FAKE_KB = 0.45 // a phone keyboard leaves roughly 45% of the window visible

// The owner's sizes plus their upright twins. `turn` marks a coarse phone the turn card applies to.
const SIZES = [
  { label: '828x309', w: 828, h: 309, dpr: 3, touch: true, mobile: true, phone: true, twin: { w: 309, h: 828 } },
  { label: '757x283', w: 757, h: 283, dpr: 3, touch: true, mobile: true, phone: true, twin: { w: 283, h: 757 } },
  { label: '844x390', w: 844, h: 390, dpr: 3, touch: true, mobile: true, phone: true, twin: { w: 390, h: 844 } },
  { label: '1024x768', w: 1024, h: 768, dpr: 2, touch: true, mobile: true, tablet: true, twin: { w: 768, h: 1024 } },
  { label: '1366x768', w: 1366, h: 768, dpr: 1, touch: false, desktop: true, twin: { w: 768, h: 1366 } },
].filter((s) => !ONLY || ONLY.includes(s.label))
// No turn card on the account card any more: phones rotate like a tablet resize.
const TURN = (_size) => false

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json',
  '.png': 'image/png', '.css': 'text/css', '.ogg': 'audio/ogg', '.svg': 'image/svg+xml', '.ttf': 'font/ttf',
  '.otf': 'font/otf', '.webp': 'image/webp', '.mp3': 'audio/mpeg',
}

// ---------------------------------------------------------------------------------------------------
// Stand-in API with failure switches
// ---------------------------------------------------------------------------------------------------
let member = null
let signedOut = false
let codes = new Map() // `${purpose}|${email}` -> { code, attemptsLeft, expiresAt, adult, news, purpose }
let resendAt = new Map()
let lastCode = null
const seen = []
const NET = { latency: 0, latencyRoute: '', failRoute: '', failStatus: 500, failLeft: 0, netFailRoute: '', me401: false }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const routeOf = (path) => path.replace(/^\//, '')
const keyOf = (email, purpose) => `${purpose}|${email}`
const validEmail = (email) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
const now = () => Date.now()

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
    if (NET.latency > 0 && (!NET.latencyRoute || NET.latencyRoute === route)) await sleep(NET.latency)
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
    if (route === 'api/me/code' && req.method === 'POST') {
      const purpose = input.purpose
      if (purpose !== 'sign_in' && purpose !== 'sign_up' && purpose !== 'delete') {
        rec.status = 400; return send(400, { error: 'invalid' })
      }
      if (purpose === 'delete') {
        if (!member || signedOut) { rec.status = 401; return send(401, { error: 'unauthorized' }) }
      } else if (!validEmail(email)) {
        rec.status = 400; return send(400, { error: 'invalid' })
      }
      if (purpose === 'sign_up' && input.adult !== true) { rec.status = 400; return send(400, { error: 'age' }) }
      const target = purpose === 'delete' ? member.email : email
      const key = keyOf(target, purpose)
      const until = resendAt.get(key) ?? 0
      if (now() < until) {
        rec.status = 429
        return send(429, { error: 'limited', retryAfterSeconds: Math.ceil((until - now()) / 1000) })
      }
      resendAt.set(key, now() + RESEND_SECONDS * 1000)
      const hasMember = Boolean(member && member.email === target)
      // sign_in for an address with no member gets no code (no account enumeration) but the same 200.
      if (hasMember || (purpose === 'sign_up' && input.adult === true) || purpose === 'delete') {
        codes.set(key, { code: CODE, attemptsLeft: 5, expiresAt: now() + 10 * 60 * 1000,
          adult: input.adult === true, news: input.news === true, purpose })
        lastCode = { email: target, purpose, code: CODE }
      }
      rec.status = 200
      return send(200, { sent: true, resendAfterSeconds: RESEND_SECONDS })
    }
    if (route === 'api/me/code/verify' && req.method === 'POST') {
      if (!validEmail(email) || typeof input.code !== 'string') { rec.status = 400; return send(400, { error: 'invalid' }) }
      const upKey = keyOf(email, 'sign_up')
      const inKey = keyOf(email, 'sign_in')
      const entry = codes.get(upKey) ?? codes.get(inKey)
      const entryKey = codes.has(upKey) ? upKey : inKey
      const purpose = codes.has(upKey) ? 'sign_up' : 'sign_in'
      if (!entry || entry.expiresAt <= now()) {
        if (entry) codes.delete(entryKey)
        rec.status = 400; return send(400, { error: 'expired' })
      }
      if (input.code !== entry.code) {
        entry.attemptsLeft -= 1
        if (entry.attemptsLeft <= 0) {
          codes.delete(entryKey)
          rec.status = 400; return send(400, { error: 'expired' })
        }
        rec.status = 400
        return send(400, { error: 'wrong_code', attemptsLeft: entry.attemptsLeft })
      }
      codes.delete(entryKey)
      let created = false
      if (!member || member.email !== email) {
        if (purpose !== 'sign_up' || entry.adult !== true) { rec.status = 400; return send(400, { error: 'expired' }) }
        member = { id: MEMBER_ID, email, emailVerified: true, news: entry.news === true, memberSince: '2026-12-08', name: 'Mossy Duckling' }
        created = true
      }
      member.emailVerified = true
      signedOut = false
      rec.status = 200
      return send(200, { member, created })
    }
    if (route === 'api/me/sign-out') { signedOut = true; rec.status = 204; return send(204) }
    if (route === 'api/me/news') {
      if (!member || signedOut) { rec.status = 401; return send(401, { error: 'unauthorized' }) }
      member.news = input.on === true
      rec.status = 200
      return send(200, { news: member.news })
    }
    if (route === 'api/me/delete') { member = null; signedOut = true; rec.status = 204; return send(204) }
    if (route === 'api/me/export') { rec.status = 200; return send(200, { member: { id: 'm', email: EMAIL } }) }
    if (route === 'api/me/name') {
      if (req.method === 'PUT' && typeof input.name === 'string') {
        member.name = input.name
        rec.status = 200
        return send(200, { name: input.name, chosen: true })
      }
      rec.status = 200
      return send(200, { name: member?.name ?? 'Mossy Duckling', chosen: Boolean(member?.name) })
    }
    if (route === 'api/wallet') {
      rec.status = 200
      return send(200, { is_member: Boolean(member), balance: 7, items: {}, bait: {}, today: { coin: 0, games: 0, note: 0 } })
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
const results = new Map()
const findings = []
let currentSize = '', currentScenario = ''
let checks = 0
let passed = true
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

async function shot(page, name) {
  if (!SHOT) return null
  const file = `${out}/${currentSize}-${name}.png`
  try { await page.screenshot({ path: file, scale: 'css' }) } catch {}
  return file
}

const evalSafe = async (page, fn, arg) => { try { return await page.evaluate(fn, arg) } catch { return null } }

async function screenInfo(page) {
  return evalSafe(page, () => {
    const c = document.getElementById('canvas')
    if (!c) return null
    const r = c.getBoundingClientRect()
    return {
      canvas: { x: r.x, y: r.y, w: r.width, h: r.height },
      screen: window.__tmScreen ? { ...window.__tmScreen } : null,
      vp: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio },
    }
  })
}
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

// The phone's own keyboard shrinks only the visual viewport (iOS); the stable stage does not move. The
// sheet polls visualViewport.height and re-places the card, and reads the visible strip from
// window.__tmView, so fake both and keep the fake through the page's own view() writes.
async function setKeyboardView(page, frac = FAKE_KB) {
  await page.evaluate((frac) => {
    const real = window.__tmViewUpdate ? window.__tmViewUpdate() : (window.__tmView || {})
    const h = window.innerHeight || document.documentElement.clientHeight || 1
    const visBottom = h * frac
    const fake = { ...real, visBottom, keyboard: Math.max(0, (real.stageH || h) - visBottom) }
    Object.defineProperty(window, '__tmView', {
      configurable: true,
      get() { return fake },
      set() {}, // the page's view() writes here; the fake is what the sheet reads
    })
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: { width: innerWidth, height: visBottom, offsetTop: 0, pageTop: 0, scale: 1 },
    })
    window.dispatchEvent(new Event('resize'))
  }, frac)
  await sleep(600)
}

async function clearKeyboardView(page) {
  await page.evaluate(() => {
    delete window.visualViewport
    delete window.__tmView
    if (window.__tmViewUpdate) window.__tmViewUpdate()
    window.dispatchEvent(new Event('resize'))
  })
  await sleep(400)
}

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function resetServer() {
  member = null
  signedOut = false
  codes = new Map()
  resendAt = new Map()
  lastCode = null
  seen.length = 0
  NET.latency = 0; NET.latencyRoute = ''; NET.failRoute = ''; NET.failLeft = 0; NET.netFailRoute = ''; NET.me401 = false
}
function fixtureMember(extra = {}) {
  member = { id: MEMBER_ID, email: EMAIL, emailVerified: true, news: false, memberSince: '2026-12-08', name: 'Mossy Duckling', ...extra }
  signedOut = false
  return member
}
// The server has a member, but this browser is signed out: opening the card shows the welcome views.
function guestMember(extra = {}) { fixtureMember(extra); signedOut = true }

class Session {
  constructor(size, page, ctx) {
    this.size = size
    this.page = page
    this.ctx = ctx
    this.lines = []
    this.errors = []
    this.inputChecks = 0
    page.on('console', (m) => {
      const text = m.text().trim()
      this.lines.push({ t: Date.now(), text })
      if (/^ERROR:SCRIPT|^ERROR:GUI|Lua Error|stack traceback|attempt to (index|call|compare|perform)/.test(text)) this.errors.push(text)
    })
    page.on('pageerror', (e) => { this.errors.push(String(e)); this.lines.push({ t: Date.now(), text: 'pageerror ' + e }) })
  }
  mark() { return this.lines.length }
  last(re, from = 0) { for (let i = this.lines.length - 1; i >= from; i--) if (re.test(this.lines[i].text)) return this.lines[i]; return null }
  lastMatch(re, from = 0) { const l = this.last(re, from); return l && re.exec(l.text) }
  any(re, from = 0) { return Boolean(this.last(re, from)) }
  since(mark, re) { for (let i = this.lines.length - 1; i >= mark; i--) if (re.test(this.lines[i].text)) return this.lines[i]; return null }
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
  buttonLabel(action) {
    const m = this.lastMatch(new RegExp('^TM_SHEET buttonlabel ' + action + ' (.*)$'))
    return m && m[1]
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
  async visibleInputs() {
    return evalSafe(this.page, () => [...document.querySelectorAll('[id^="tm-sheet-"]')]
      .filter((e) => e.tagName === 'INPUT' || e.tagName === 'TEXTAREA')
      .map((e) => {
        const cs = getComputedStyle(e), r = e.getBoundingClientRect()
        return {
          id: e.id, name: e.id.replace(/^tm-sheet-/, ''), display: cs.display, visibility: cs.visibility,
          pointerEvents: cs.pointerEvents, x: r.x, y: r.y, w: r.width, h: r.height,
          inputmode: e.getAttribute('inputmode'), type: e.type, value: e.value, maxLength: e.maxLength,
          focused: document.activeElement === e, scrollWidth: e.scrollWidth, clientWidth: e.clientWidth,
        }
      })) || []
  }
  async interactiveInputs() {
    return (await this.visibleInputs()).filter((i) => i.display !== 'none' && i.visibility !== 'hidden' && i.pointerEvents !== 'none')
  }
  async values() {
    const out = {}
    for (const i of await this.visibleInputs()) if (i.display !== 'none') out[i.name] = i.value
    return out
  }
  async pageView() {
    return evalSafe(this.page, () => {
      const v = window.__tmView || {}
      const a = document.activeElement
      return { stageW: v.stageW, stageH: v.stageH, landscape: v.landscape,
        visTop: Number(v.visTop) || 0, visBottom: Number(v.visBottom) || 0,
        keyboard: Number(v.keyboard) || 0, active: a && a.id ? a.id : '' }
    }) || {}
  }
  async activeInput() {
    const active = (await this.pageView()).active || ''
    return active.startsWith('tm-sheet-') ? active : ''
  }
  async info() { return screenInfo(this.page) }
  async shiftCss(info = null) {
    info = info || await this.info()
    const inputs = (await this.interactiveInputs())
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
  async tapPage(x, y, hold = 50) {
    if (this.size.touch) await this.page.touchscreen.tap(x, y)
    else {
      await this.page.mouse.move(x, y)
      await this.page.mouse.down()
      await sleep(hold)
      await this.page.mouse.up()
    }
    await sleepFrames(this.page, 2)
  }
  async tapStage(r, info = null) {
    info = info || await this.info()
    const shift = await this.shiftCss(info)
    const p = toPage(info, r)
    await this.tapPage(p.x + p.w / 2, p.y + p.h / 2 - shift)
  }
  async waitView(view, ms = 8000) {
    return waitFor(() => this.view() === view, ms)
  }
  async waitAccount(ms = 8000, from = null) {
    const at = from ?? this.mark()
    return waitFor(() => this.since(at, /^TM_SHEET open account/) && Boolean(this.view()), ms)
  }
  async openCard(mode = 'welcome') {
    if (this.sheetOpen()) await this.closeSheet()
    const mark = this.mark()
    await this.page.evaluate(() => { window.__tmHud = 'account' })
    if (!(await this.waitAccount(8000, mark))) return false
    return Boolean(await this.waitView(mode, 8000))
  }
  async closeSheet() {
    for (let attempt = 0; attempt < 3; attempt++) {
      const mark = this.mark()
      const round = this.lastMatch(/^TM_SHEET round close ([\d.]+) ([\d.]+)/)
      if (round) await this.tapStage({ x: +round[1] - 22, y: +round[2] - 22, w: 44, h: 44 })
      else {
        const s = this.stop('close')
        if (s) await this.tapStage(s)
        else await this.page.keyboard.press('Escape')
      }
      if (await waitFor(() => this.since(mark, /^TM_SHEET close$/), 4000)) return true
      await this.page.keyboard.press('Escape').catch(() => {})
      await sleep(200)
      if (!this.sheetOpen()) return true
    }
    return !this.sheetOpen()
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
    await sleep(150)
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
  async tapAction(action) {
    const r = await this.ensure(action)
    if (!r) throw new Error(`${currentSize}: no stop for ${action}`)
    const mark = this.mark()
    await this.tapStage(r)
    return mark
  }
  // Submit the way a phone player does: the keyboard's Go key is Enter in the focused page <input>.
  // With no field focused (e.g. after a turn released it), use the card's own Submit stop.
  async submit() {
    const mark = this.mark()
    if (this.size.touch && (await this.activeInput())) {
      await this.page.keyboard.press('Enter')
      await sleep(150)
      return mark
    }
    await this.tapAction('submit')
    return mark
  }
  async setValue(name, text, { paste = false } = {}) {
    await this.ensureField(name)
    const sel = `#tm-sheet-${name}`
    const loc = this.page.locator(sel).first()
    if (!(await loc.count().catch(() => 0))) throw new Error(`${currentSize}: no input ${name}`)
    if (paste) {
      await loc.focus({ force: true }).catch(() => {})
      await this.page.evaluate(({ sel, text }) => {
        const e = document.querySelector(sel)
        // A real paste is capped by maxlength; the DOM value set from the lab is not, so cap it here.
        const capped = e.maxLength > 0 ? text.slice(0, e.maxLength) : text
        e.value = ''
        e.dispatchEvent(new Event('input', { bubbles: true }))
        e.value = capped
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
    await this.ensureField(name)
    await this.page.evaluate((sel) => { const e = document.querySelector(sel); if (e) e.focus() }, `#tm-sheet-${name}`)
    await sleep(200)
  }
  async pickMonth(n) { await this.tapAction('month_' + n); await sleep(100) }
  yearWheel() {
    const m = this.lastMatch(/^TM_SHEET yearwheel (\S+) (\S+) (\S+) (\S+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
    return m && { first: +m[1], last: +m[2], selected: +m[3], top: +m[4], x: +m[5], y: +m[6], w: +m[7], h: +m[8] }
  }
  async pickYear(year) {
    for (let i = 0; i < 25; i++) {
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
      await sleep(130)
    }
    return false
  }
  // Every visible page input lies over its drawn field box and shares the card lift.
  async checkInputs(label) {
    this.inputChecks++
    const info = await this.info()
    const inputs = await this.interactiveInputs()
    if (!this.sheetOpen()) {
      check(inputs.length === 0, 'bug', `${label}: no page input is visible with no sheet open`, `${inputs.length} visible`)
      return { inputs: 0 }
    }
    if (!inputs.length) return { inputs: 0 }
    const pairs = []
    for (const inp of inputs) {
      const f = this.field(inp.name)
      if (!f) {
        check(false, 'bug', `${label}: ${inp.name} input has a drawn field box`, 'no TM_SHEET field probe')
        continue
      }
      const p = toPage(info, f)
      pairs.push({ inp, p, dy: p.y - inp.y, dx: inp.x - p.x })
    }
    if (!pairs.length) return { inputs: inputs.length }
    const dys = pairs.map((q) => q.dy).sort((a, b) => a - b)
    const shift = dys[Math.floor(dys.length / 2)]
    let worstDx = 0, worstDy = 0, contained = true
    for (const q of pairs) {
      worstDx = Math.max(worstDx, Math.abs(q.dx - 14 * q.p.fx))
      worstDy = Math.max(worstDy, Math.abs(q.dy - shift))
      if (q.inp.x < q.p.x - 0.6 || q.inp.x + q.inp.w > q.p.x + q.p.w + 0.6 ||
        q.inp.y < q.p.y - shift - 0.6 || q.inp.y + q.inp.h > q.p.y + q.p.h - shift + 0.6) contained = false
    }
    check(contained, 'bug', `${label}: page inputs lie inside the drawn field boxes`, `inputs=${inputs.length}`)
    check(worstDx <= 3, 'bug', `${label}: page input x matches its field box`, `dx=${worstDx.toFixed(1)}`)
    check(worstDy <= 1.5, 'bug', `${label}: page inputs share one card offset`, `spread=${worstDy.toFixed(1)}px`)
    const c = this.card()
    if (c) {
      const pc = toPage(info, c)
      const off = pc.x < -1 || pc.y < -1 || pc.x + pc.w > info.canvas.x + info.canvas.w + 1 || pc.y + pc.h > info.canvas.y + info.canvas.h + 1
      check(!off, 'jank', `${label}: the card stays on screen`, `card=${pc.x.toFixed(0)},${pc.y.toFixed(0)} ${pc.w.toFixed(0)}x${pc.h.toFixed(0)} canvas=${info.canvas.w.toFixed(0)}x${info.canvas.h.toFixed(0)}`)
    }
    return { inputs: inputs.length, shift }
  }
  // The phone's own keyboard leaves only the visual viewport. With a field focused, the card must cap
  // itself above that strip and its body must scroll the focused <input> (and any error line) into it.
  async checkKeyboardLift(label, action = 'submit') {
    await setKeyboardView(this.page)
    const vis = await this.pageView()
    const info = await this.info()
    const focused = (await this.interactiveInputs()).find((i) => i.focused) || null
    const c = this.card()
    const pc = c && toPage(info, c)
    const r = this.stop(action)
    const pr = r && toPage(info, r)
    if (process.env.LAB_VERBOSE) {
      console.log(`     keyboard ${label}: input=${focused && focused.name} ` +
        `${focused ? `${focused.y.toFixed(1)}..${(focused.y + focused.h).toFixed(1)}` : 'none'} ` +
        `button=${pr ? `${pr.y.toFixed(1)}..${(pr.y + pr.h).toFixed(1)}` : 'none'} ` +
        `vis=${vis.visTop}..${vis.visBottom} card=${pc ? `${pc.y.toFixed(1)}..${(pc.y + pc.h).toFixed(1)}` : 'none'}`)
    }
    check(vis.keyboard > 0, 'bug', `${label}: the phone keyboard shrinks the visible strip`, JSON.stringify(vis))
    check(Boolean(focused), 'bug', `${label}: the focused field stays the focused page input`, focused ? focused.name : vis.active || 'none')
    check(Boolean(focused) && focused.y >= vis.visTop - 0.75 && focused.y + focused.h <= vis.visBottom + 0.75,
      'bug', `${label}: the focused field is above the phone keyboard`,
      `input=${focused ? `${focused.y.toFixed(1)}..${(focused.y + focused.h).toFixed(1)}` : 'none'} vis=${vis.visTop}..${vis.visBottom}`)
    check(Boolean(pc) && pc.y >= vis.visTop - 0.75, 'bug', `${label}: the card top stays inside the visible strip`,
      `card=${pc ? `${pc.y.toFixed(1)}..${(pc.y + pc.h).toFixed(1)}` : 'none'} vis=${vis.visTop}..${vis.visBottom}`)
    await shot(this.page, `${label}-keyboard`)
    return vis
  }
  async checkErrors(label) {
    check(this.errors.length === 0, 'bug', `${label}: no Lua/script error in the console`, this.errors.slice(0, 3).join(' | '))
  }
  // Turn upright and back, changing nothing but the window; the request-count checks use this so a
  // lab tap or key press cannot be blamed for a submit.
  async rotateOnly() {
    const t = this.size.twin
    if (!t) return false
    const mark = this.mark()
    await this.page.setViewportSize({ width: t.w, height: t.h })
    if (TURN(this.size)) {
      await waitFor(() => this.any(/TM_TURN on/, mark), 5000)
      await waitFor(() => evalSafe(this.page, () => document.documentElement.classList.contains('tm-turn-block')), 3000)
    }
    await sleep(350)
    await this.page.setViewportSize({ width: this.size.w, height: this.size.h })
    if (TURN(this.size)) {
      await waitFor(() => evalSafe(this.page, () => !document.documentElement.classList.contains('tm-turn-block')), 5000)
    }
    await sleep(350)
    return true
  }
  // Rotate to the upright twin (if any), then back; assert the card state survives.
  async rotateStep(label, { values = null, allowBusy = false, keyboard = false } = {}) {
    const beforeView = this.view()
    const beforeValues = values || await this.values()
    await shot(this.page, `${label}-before`)
    const before = await this.checkInputs(`${label} before`)
    check(beforeView !== null, 'bug', `${label}: a card is on screen before rotating`, `view=${beforeView}`)

    if (!this.size.twin) return
    const t = this.size.twin
    const mark = this.mark()
    // Drop the lab's fake keyboard before rotating: the browser restores the visual viewport, while
    // the focused field stays focused until the product's turn handling releases it (checked below).
    if (keyboard) await clearKeyboardView(this.page)
    await this.page.setViewportSize({ width: t.w, height: t.h })
    await sleep(350)
    if (TURN(this.size)) {
      await waitFor(() => this.any(/TM_TURN on/, mark), 5000)
      const blocked = await waitFor(() => evalSafe(this.page, () => document.documentElement.classList.contains('tm-turn-block')), 4000)
      check(Boolean(blocked), 'bug', `${label}: upright sets the page turn guard`, 'tm-turn-block missing')
      const guard = await evalSafe(this.page, () => {
        const g = document.getElementById('tm-turn-guard')
        return { display: g ? getComputedStyle(g).display : 'missing', guard: g ? getComputedStyle(g).zIndex : '' }
      })
      check(guard?.display === 'block', 'bug', `${label}: upright shows the page turn guard`, JSON.stringify(guard))
      check(this.sheetOpen() === 'account', 'bug', `${label}: the open account card survives the turn`, `sheet=${this.sheetOpen()}`, await shot(this.page, `${label}-upright`))
      check(this.view() === beforeView, 'bug', `${label}: the step survives the turn`, `${beforeView} -> ${this.view()}`, await shot(this.page, `${label}-upright`))
      if (!allowBusy) check(!this.lastMatch(/^TM_SHEET account \S+ card=.*loading/), 'jank', `${label}: the step is not blanked to loading by the turn`, this.view() || '')
      const live = await this.interactiveInputs()
      check(live.length === 0, 'bug', `${label}: no page input is interactive under the turn card`, live.map((i) => i.name).join(', '))
      const active = await this.activeInput()
      check(!active, 'bug', `${label}: the turn card releases the focused page field (the phone keyboard closes)`, active || 'none')
      const vals = await this.values()
      check(JSON.stringify(vals) === JSON.stringify(beforeValues), 'bug', `${label}: values stay under the turn card`, `${JSON.stringify(beforeValues)} -> ${JSON.stringify(vals)}`)
      // Tapping and typing at the card while upright must change nothing. Presence traffic
      // (POST /api/visit) is the page's own heartbeat, not the card, so only account routes count.
      const openMark = this.mark()
      const accountRequests = () => seen.filter((r) => r.path.startsWith('/api/me')).length
      const requests = accountRequests()
      const info = await this.info()
      await this.tapPage(info.canvas.x + info.canvas.w / 2, info.canvas.y + info.canvas.h / 2)
      await this.page.keyboard.press('Tab')
      await this.page.keyboard.type('xyz')
      await sleep(300)
      check(this.view() === beforeView && this.sheetOpen() === 'account', 'bug', `${label}: taps/typing/Tab under the turn card do nothing`, `view=${this.view()} sheet=${this.sheetOpen()}`)
      check(accountRequests() === requests, 'bug', `${label}: taps under the turn card send no account request`, `${requests} -> ${accountRequests()}${accountRequests() > requests ? ' ' + seen.filter((r) => r.path.startsWith('/api/me')).slice(requests).map((r) => `${r.method} ${r.path}`).join(', ') : ''}`)
      check(!this.any(/^TM_SHEET close$/, openMark), 'bug', `${label}: the turn card does not close the sheet`, 'close probe')
      await shot(this.page, `${label}-upright`)
    } else {
      // Tablet/desktop: the same sheet survives a resize with no turn card.
      check(this.sheetOpen() === 'account', 'bug', `${label}: the open account card survives the resize`, `sheet=${this.sheetOpen()}`)
      check(this.view() === beforeView, 'bug', `${label}: the step survives the resize`, `${beforeView} -> ${this.view()}`)
      await shot(this.page, `${label}-upright`)
    }

    // Back sideways / to the original size.
    const backMark = this.mark()
    await this.page.setViewportSize({ width: this.size.w, height: this.size.h })
    await sleep(350)
    if (TURN(this.size)) {
      await waitFor(() => this.any(/TM_TURN off/, backMark) || evalSafe(this.page, () => !document.documentElement.classList.contains('tm-turn-block')), 5000)
      const blocked = await evalSafe(this.page, () => document.documentElement.classList.contains('tm-turn-block'))
      check(!blocked, 'bug', `${label}: the turn guard clears when sideways again`, 'tm-turn-block still set')
    }
    check(this.sheetOpen() === 'account', 'bug', `${label}: the card is still open after turning back`, `sheet=${this.sheetOpen()}`, await shot(this.page, `${label}-after`))
    check(this.view() === beforeView, 'bug', `${label}: the same step is restored after turning back`, `${beforeView} -> ${this.view()}`, await shot(this.page, `${label}-after`))
    const vals = await this.values()
    check(JSON.stringify(vals) === JSON.stringify(beforeValues), 'bug', `${label}: typed values are restored after turning back`, `${JSON.stringify(beforeValues)} -> ${JSON.stringify(vals)}`)
    const restored = await this.pageView()
    // The phone turn card released the field, so its keyboard stays closed after turning back. A
    // tablet/desktop resize has no turn card and no reason to drop a field the visitor is editing.
    if (TURN(this.size)) {
      const active = await this.activeInput()
      check(restored.keyboard === 0 && !active, 'bug', `${label}: the phone keyboard is closed cleanly after turning back`,
        `keyboard=${restored.keyboard} active=${restored.active || 'none'}`, await shot(this.page, `${label}-after`))
    }
    await this.checkInputs(`${label} after`)
    await shot(this.page, `${label}-after`)
  }
  async monkey(seed, steps, { rotations = true } = {}) {
    const rng = mulberry32(seed)
    for (let i = 0; i < steps; i++) {
      const pick = rng()
      const info = await this.info()
      const card = this.card()
      const shift = await this.shiftCss(info)
      try {
        if (pick < 0.30 && card) {
          const x = card.x + 10 + rng() * Math.max(1, card.w - 20)
          const y = card.y + 20 + rng() * Math.max(1, card.h - 40)
          const p = toPage(info, { x, y, w: 1, h: 1 })
          await this.tapPage(p.x, p.y - shift)
        } else if (pick < 0.50) {
          const stops = this.block()
            .map((l) => /^TM_SHEET stop \S+ (\S+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(l))
            .filter(Boolean).filter((m) => m[1] !== 'close')
          if (stops.length) {
            const s = stops[Math.floor(rng() * stops.length)]
            const p = toPage(info, { x: +s[2], y: +s[3], w: +s[4], h: +s[5] })
            await this.tapPage(p.x + p.w / 2, p.y + p.h / 2 - shift)
          }
        } else if (pick < 0.60 && card) {
          await this.drag((rng() < 0.5 ? -1 : 1) * (30 + rng() * 140))
        } else if (pick < 0.74) {
          const keys = ['Tab', 'Enter', 'Escape', 'a', 'Backspace']
          await this.page.keyboard.press(keys[Math.floor(rng() * keys.length)]).catch(() => {})
        } else if (pick < 0.86 && rotations && this.size.twin) {
          const t = this.size.twin
          let before = this.sheetOpen(), beforeView = this.view()
          // Rotate with a card on screen: random keys may have closed it, and a turn with no card
          // would not test the bug this lab exists for.
          if (before !== 'account') {
            await this.openCard('welcome')
            before, beforeView = this.sheetOpen(), this.view()
          }
          this.monkeyTurns = (this.monkeyTurns || 0) + 1
          await this.page.setViewportSize({ width: t.w, height: t.h })
          await sleep(rng() < 0.5 ? 80 : 350)
          if (TURN(this.size)) {
            const on = await waitFor(() => evalSafe(this.page, () => document.documentElement.classList.contains('tm-turn-block')), 3000)
            if (on && before === 'account') {
              check(this.sheetOpen() === 'account' && this.view() === beforeView, 'bug', `monkey ${i + 1}/${steps}: a random turn keeps the card and step`, `sheet=${this.sheetOpen()} view=${beforeView} -> ${this.view()}`)
              check((await this.interactiveInputs()).length === 0, 'bug', `monkey ${i + 1}/${steps}: a random turn blocks every page input`, (await this.interactiveInputs()).map((x) => x.name).join(', '))
            }
          }
          await this.page.setViewportSize({ width: this.size.w, height: this.size.h })
          await sleep(200)
          if (before === 'account') check(this.sheetOpen() === 'account' && this.view() === beforeView, 'bug', `monkey ${i + 1}/${steps}: turning back restores the card and step`, `sheet=${this.sheetOpen()} view=${beforeView} -> ${this.view()}`)
        } else {
          await sleep(80)
        }
      } catch {}
      await sleep(40)
      if (this.errors.length) {
        check(false, 'bug', `monkey ${i + 1}/${steps}: no Lua/script error`, this.errors[0], await shot(this.page, `monkey-error-${i}`))
        break
      }
      const turnOn = await evalSafe(this.page, () => document.documentElement.classList.contains('tm-turn-block'))
      if (turnOn) {
        const live = await this.interactiveInputs()
        if (live.length) check(false, 'bug', `monkey ${i + 1}/${steps}: an upright turn card blocks every page input`, live.map((x) => x.name).join(', '))
      }
    }
    await this.page.keyboard.press('Escape').catch(() => {})
    await sleep(200)
    check((this.monkeyTurns || 0) >= 4, 'monkey: random rotations actually turned the phone', `${this.monkeyTurns || 0} turns in ${steps} steps`)
    await this.checkErrors(`monkey seed=${seed}`)
  }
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
    // Phones play upright now; a sideways phone gets the dismissible "turn upright" card unless kept.
    try { sessionStorage.setItem('tiny-museum:keep-sideways', '1') } catch {}
    try { localStorage.setItem('tm.account.nudge', '1') } catch {}
  })
  const page = await ctx.newPage()
  const s = new Session(size, page, ctx)
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 120000 })
  const booted = await waitFor(() => s.any(/TM_HUD screen /), 40000, 120)
  if (booted) {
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
  }
  return { s, page, ctx, booted }
}

// ---------------------------------------------------------------------------------------------------
// Core: rotate on welcome, birthday, the email step (native keyboard + focus), a slow code send, the code step,
// then sign-in and the rotation-never-submits checks.
// ---------------------------------------------------------------------------------------------------
async function coreSuite(s, size) {
  const page = s.page
  currentScenario = 'core'
  const codePosts = () => seen.filter((r) => r.path === '/api/me/code' && r.method === 'POST').length
  const verifyPosts = () => seen.filter((r) => r.path === '/api/me/code/verify' && r.method === 'POST').length
  resetServer()
  if (!(await s.openCard('welcome'))) return check(false, 'bug', 'account card opens on Keep your museum', `view=${s.view()}`)
  check(s.view() === 'welcome', 'bug', 'welcome: Keep your museum opens', `view=${s.view()}`)
  await s.rotateStep('welcome')

  await s.tapAction('begin_create')
  check(await s.waitView('birthday'), 'bug', 'welcome: Make an account opens Step 1', `view=${s.view()}`)
  await s.pickMonth(3)
  check(await s.pickYear(2010), 'bug', 'birthday: the year wheel picks 2010', JSON.stringify(s.yearWheel()))
  await s.rotateStep('birthday')

  await s.tapAction('birthday_next')
  check(await s.waitView('details'), 'bug', 'birthday: Next opens the email step', `view=${s.view()}`)
  await s.setValue('email', EMAIL)
  await s.focusField('email')
  if (s.size.touch) {
    await s.checkKeyboardLift('details')
    await s.rotateStep('details', { values: { email: EMAIL }, keyboard: true })
  } else {
    await s.rotateStep('details', { values: { email: EMAIL } })
  }

  // A slow request: rotate while it is in flight, and let it finish while upright.
  NET.latency = 2500
  NET.latencyRoute = 'api/me/code'
  await s.submit()
  check(Boolean(await waitFor(() => (s.buttonLabel('submit') || '').includes('Sending'), 3000)), 'jank', 'submit: the busy label says what it is doing', s.buttonLabel('submit'))
  await s.rotateStep('details-busy', { values: { email: EMAIL }, allowBusy: true })
  // rotateStep returned to landscape, but the request is still in flight; go upright again and let it land.
  const t = size.twin
  const mark = s.mark()
  if (t) {
    await page.setViewportSize({ width: t.w, height: t.h })
    if (TURN(size)) await waitFor(() => s.any(/TM_TURN on/, mark), 5000)
  }
  const done = await waitFor(() => s.view() === 'code' && s.sheetOpen() === 'account', 8000)
  check(Boolean(done), 'bug', 'submit: the answer lands while upright and moves to Enter your code', `sheet=${s.sheetOpen()} view=${s.view()}`, await shot(page, 'submit-finished-upright'))
  check(s.sheetOpen() === 'account', 'bug', 'submit: finishing upright does not close the card', `sheet=${s.sheetOpen()}`)
  NET.latency = 0; NET.latencyRoute = ''
  // Back to landscape: the code view must be the same screen, with the resend line intact.
  await page.setViewportSize({ width: size.w, height: size.h })
  await sleep(400)
  check(s.sheetOpen() === 'account' && s.view() === 'code', 'bug', 'code: turning back keeps the Enter your code view', `sheet=${s.sheetOpen()} view=${s.view()}`, await shot(page, 'code-after'))
  await s.checkInputs('code after turning back')
  await s.rotateStep('code')
  check(s.view() === 'code', 'bug', 'code: still on Enter your code after rotating', `view=${s.view()}`)

  // Sign-in: a fresh card, a typed email, rotate.
  await s.closeSheet()
  resetServer()
  guestMember({ emailVerified: true })
  if (!(await s.openCard('welcome'))) return check(false, 'bug', 'sign-in: card reopens after closing', `view=${s.view()}`)
  await s.tapAction('sign_in')
  check(await s.waitView('signin'), 'bug', 'sign-in: I already have one opens Welcome back', `view=${s.view()}`)
  const emailPosts = codePosts()
  await s.setValue('email', EMAIL)
  await s.focusField('email')
  await s.rotateStep('signin', { values: { email: EMAIL } })
  // Turning the email step upright must not act like a submit.
  check(codePosts() === emailPosts, 'bug', 'never submit: rotating the email step sends no code', `${emailPosts} -> ${codePosts()} POST /api/me/code`)
  check((await s.values()).email === EMAIL, 'bug', 'never submit: the typed email is still in the field after turning back', JSON.stringify(await s.values()))
  check(s.sheetOpen() === 'account' && s.view() === 'signin', 'bug', 'never submit: the email step is still open after turning back', `sheet=${s.sheetOpen()} view=${s.view()}`)

  // The code step: five typed digits survive a turn without a verify; the sixth sends one.
  await s.submit()
  check(await s.waitView('code'), 'bug', 'sign-in: Email me a code opens Enter your code', `view=${s.view()}`)
  const beforeFive = verifyPosts()
  await s.setValue('code', '12345')
  await s.rotateOnly()
  check(verifyPosts() === beforeFive, 'bug', 'never verify: five typed digits are not sent by turning', `${beforeFive} -> ${verifyPosts()} POST /api/me/code/verify`)
  check((await s.values()).code === '12345', 'bug', 'never verify: the five typed digits are still in the field after turning back', JSON.stringify(await s.values()))
  check(s.sheetOpen() === 'account' && s.view() === 'code', 'bug', 'never verify: the code step is still open after turning back', `sheet=${s.sheetOpen()} view=${s.view()}`)
  await s.setValue('code', '123456')
  check(await s.waitView('menu', 8000), 'bug', 'never verify: the sixth digit after turning back signs in', `view=${s.view()}`)
  check(verifyPosts() === beforeFive + 1, 'bug', 'never verify: five digits then the sixth sends exactly one verify', `${verifyPosts() - beforeFive} POST(s)`)

  // A verify already in flight: turning must not send a second one.
  await s.tapAction('sign_out')
  check(await s.waitView('signin'), 'bug', 'never verify: signing out returns to Welcome back', `view=${s.view()}`)
  await s.setValue('email', EMAIL)
  await s.submit()
  check(await s.waitView('code'), 'bug', 'never verify: a fresh code screen opens', `view=${s.view()}`)
  const beforeHang = verifyPosts()
  NET.latency = 4000; NET.latencyRoute = 'api/me/code/verify'
  await s.setValue('code', '123456')
  check(Boolean(await waitFor(() => verifyPosts() === beforeHang + 1, 3000)), 'bug', 'never verify: the sixth digit sends the code while the answer is pending', `${verifyPosts() - beforeHang} POST(s)`)
  await s.rotateOnly()
  check(verifyPosts() === beforeHang + 1, 'bug', 'never verify: turning with a verify in flight sends no second verify', `${verifyPosts() - beforeHang} POST(s)`)
  NET.latency = 0; NET.latencyRoute = ''
  check(await s.waitView('menu', 8000), 'bug', 'never verify: the pending verify still lands after turning', `view=${s.view()}`)
  await s.checkErrors('core rotations')
}

// ---------------------------------------------------------------------------------------------------
// Edges: resize/Safari bar, tab hidden/shown, reload, double taps, close/reopen, offline/500/wrong
// code/401, long input + paste, rapid rotations and a monkey with random rotations.
// ---------------------------------------------------------------------------------------------------
async function edgeSuite(s, size) {
  const page = s.page
  currentScenario = 'edges'
  resetServer()
  if (!(await s.openCard('welcome'))) return check(false, 'bug', 'edges: card opens', `view=${s.view()}`)
  await s.tapAction('begin_create')
  await s.waitView('birthday')
  await s.pickMonth(7); await s.pickYear(2010)

  // Safari bar / window resize mid-flow: a shorter window then the original height.
  await s.rotateStep('birthday-resize')
  await s.tapAction('birthday_next')
  await s.waitView('details')
  await s.setValue('email', EMAIL)
  await s.focusField('email')
  const values = { email: EMAIL }
  for (const dh of [-70, -34, 0]) {
    const h = Math.max(240, size.h + dh)
    const mark = s.mark()
    await page.setViewportSize({ width: size.w, height: h })
    await waitFor(() => s.since(mark, /^TM_SHEET account \S+ card=/), 4000)
    check(s.sheetOpen() === 'account' && s.view() === 'details', 'bug', `resize ${size.h}->${h}: the step survives`, `sheet=${s.sheetOpen()} view=${s.view()}`, await shot(page, `resize-${h}`))
    await s.checkInputs(`resize ${size.h}->${h}`)
  }
  check(s.view() === 'details', 'bug', 'resize: the details step is still showing', `view=${s.view()}`)
  check(JSON.stringify(await s.values()) === JSON.stringify(values), 'bug', 'resize: typed values survive the Safari bar change', JSON.stringify(await s.values()))

  // Tab hidden/shown: freeze/background the page and bring it back on the code step.
  resetServer()
  await page.setViewportSize({ width: size.w, height: size.h })
  await s.closeSheet()
  resetServer(); guestMember({ emailVerified: false })
  if (await s.openCard('welcome')) {
    // Reach the code step through a real sign-up (member is unverified on the stand-in).
    await s.tapAction('begin_create'); await s.waitView('birthday')
    await s.pickMonth(5); await s.pickYear(2010)
    await s.tapAction('birthday_next'); await s.waitView('details')
    await s.setValue('email', EMAIL)
    await s.submit()
    const atCode = await s.waitView('code', 8000)
    check(Boolean(atCode), 'bug', 'tab: Enter your code is showing before hiding the tab', `view=${s.view()}`)
    if (atCode) {
      const cdp = await s.ctx.newCDPSession(page)
      const before = s.view()
      let hiddenOk = true
      try {
        await cdp.send('Page.setWebLifecycleState', { state: 'frozen' })
        await sleep(600)
        await cdp.send('Page.setWebLifecycleState', { state: 'active' })
      } catch (e) { hiddenOk = false }
      await page.evaluate(() => {
        try { window.dispatchEvent(new Event('blur')) } catch {}
        try { window.dispatchEvent(new Event('focus')) } catch {}
        try { document.dispatchEvent(new Event('visibilitychange')) } catch {}
      })
      await sleep(700)
      check(s.sheetOpen() === 'account' && s.view() === before, 'bug', 'tab hidden/shown: Enter your code survives', `sheet=${s.sheetOpen()} view=${s.view()} frozen=${hiddenOk}`, await shot(page, 'tab-hidden-shown'))
    }
  }

  // Reload mid-flow: no stale card, input or phone keyboard after the page comes back.
  resetServer(); guestMember({ emailVerified: true })
  await s.closeSheet()
  if (await s.openCard('welcome')) {
    await s.tapAction('sign_in'); await s.waitView('signin')
    await s.setValue('email', EMAIL)
    await s.focusField('email')
    const reloadMark = s.mark()
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 })
    // The page's probes start over: the old card's open must not count against the fresh page.
    s.lines.length = 0
    s.errors.length = 0
    const booted = await waitFor(() => s.any(/TM_HUD screen /), 40000, 120)
    check(Boolean(booted), 'bug', 'reload: the hooks build boots again', 'no TM_HUD screen')
    await sleep(1500)
    check(s.sheetOpen() === null, 'bug', 'reload mid-flow: no old card is left open', `sheet=${s.sheetOpen()}`)
    check((await s.interactiveInputs()).length === 0, 'bug', 'reload mid-flow: no stale page input is left', `${(await s.interactiveInputs()).length} visible`)
    const fresh = await s.pageView()
    check((await s.interactiveInputs()).length === 0 && fresh.keyboard === 0 && !(await s.activeInput()),
      'bug', 'reload mid-flow: no stale page input or phone keyboard is left', JSON.stringify(fresh))
    check(await s.openCard('welcome'), 'bug', 'reload mid-flow: the account card opens cleanly afterwards', `view=${s.view()}`)
  }

  // Double taps: one code request, even when Submit is hit twice before the answer.
  resetServer()
  await s.closeSheet()
  if (await s.openCard('welcome')) {
    await s.tapAction('begin_create'); await s.waitView('birthday')
    await s.pickMonth(2); await s.pickYear(2010)
    await s.tapAction('birthday_next'); await s.waitView('details')
    await s.setValue('email', EMAIL)
    NET.latency = 700; NET.latencyRoute = 'api/me/code'
    const posts = () => seen.filter((r) => r.path === '/api/me/code').length
    const before = posts()
    await s.submit()
    await sleep(80)
    await s.submit().catch(() => {})
    await waitFor(() => s.view() === 'code', 8000)
    NET.latency = 0; NET.latencyRoute = ''
    check(posts() - before === 1, 'bug', 'double tap: Email me a code sends one code request', `${posts() - before} POSTs`, await shot(page, 'double-tap'))
    check(s.view() === 'code', 'bug', 'double tap: the flow lands on Enter your code once', `view=${s.view()}`)
  }

  // Close then reopen: a fresh card, not the discarded step.
  resetServer(); guestMember({ emailVerified: true })
  await s.closeSheet()
  if (await s.openCard('welcome')) {
    await s.tapAction('sign_in'); await s.waitView('signin')
    await s.setValue('email', EMAIL)
    check(await s.closeSheet(), 'bug', 'close/reopen: the card closes from sign-in', `sheet=${s.sheetOpen()}`)
    const closed = await s.pageView()
    check((await s.interactiveInputs()).length === 0 && closed.keyboard === 0 && !(await s.activeInput()),
      'bug', 'close/reopen: closing puts the inputs and phone keyboard away', JSON.stringify(closed))
    check(await s.openCard('welcome'), 'bug', 'close/reopen: the card opens again on Keep your museum', `view=${s.view()}`)
    await s.tapAction('sign_in'); await s.waitView('signin')
    check((await s.values()).email === '', 'bug', 'close/reopen: the discarded sign-in email is not kept', JSON.stringify(await s.values()))
  }

  // Network errors: offline, 500, wrong code, and 401 on /api/me.
  // offline (destroyed socket)
  resetServer()
  await s.closeSheet()
  if (await s.openCard('welcome')) {
    await s.tapAction('begin_create'); await s.waitView('birthday')
    await s.pickMonth(9); await s.pickYear(2010); await s.tapAction('birthday_next'); await s.waitView('details')
    await s.setValue('email', 'offline@example.test')
    NET.netFailRoute = 'api/me/code'
    await s.submit()
    await shot(page, 'offline-submit')
    const offline = await waitFor(() => s.any(/You seem to be offline|Couldn't do that/), 4000)
    check(Boolean(offline), 'bug', 'offline: sending a code says the visitor is offline', s.last(/You seem to be offline|Couldn't do that/)?.text || '')
    check(s.sheetOpen() === 'account' && s.view() === 'details', 'bug', 'offline: the card stays on the email step', `view=${s.view()}`)
    await s.rotateStep('offline', { values: { email: 'offline@example.test' }, allowBusy: true })
    NET.netFailRoute = ''
    await s.submit()
    check(await s.waitView('code', 8000), 'bug', 'offline: retrying after coming back reaches Enter your code', `view=${s.view()}`)
  }
  // 500
  resetServer(); guestMember({ emailVerified: true })
  await s.closeSheet()
  if (await s.openCard('welcome')) {
    await s.tapAction('sign_in'); await s.waitView('signin')
    await s.setValue('email', EMAIL)
    NET.failRoute = 'api/me/code'; NET.failLeft = 1; NET.failStatus = 500
    await s.submit()
    const failed = await waitFor(() => s.any(/Something went wrong/), 4000)
    check(Boolean(failed), 'bug', '500: sending a code says something went wrong', s.last(/Something went wrong/)?.text || '')
    check(s.sheetOpen() === 'account' && s.view() === 'signin', 'bug', '500: the card stays on Welcome back', `view=${s.view()}`)
    await s.rotateStep('500', { values: { email: EMAIL } })
    await s.submit()
    check(await s.waitView('code', 8000), 'bug', '500: retrying sends the code', `view=${s.view()}`)
  }
  // wrong code: the server's 400 is shown next to the code field and the step stays put.
  resetServer(); guestMember({ emailVerified: true })
  await s.closeSheet()
  if (await s.openCard('welcome')) {
    await s.tapAction('sign_in'); await s.waitView('signin')
    await s.setValue('email', EMAIL)
    await s.submit()
    check(await s.waitView('code', 8000), 'bug', 'wrong code: the code step opens', `view=${s.view()}`)
    await s.setValue('code', '000000')
    const wrong = await waitFor(() => s.any(/That code doesn't match\. 4 tries left\./), 5000)
    check(Boolean(wrong), 'bug', 'wrong code: the card says four tries are left', s.last(/^TM_SHEET error /)?.text || '')
    check(s.sheetOpen() === 'account' && s.view() === 'code', 'bug', 'wrong code: the card stays on Enter your code', `view=${s.view()}`)
    await s.rotateStep('wrong-code')
  }
  // 401 on /api/me when opening
  resetServer()
  await s.closeSheet()
  NET.me401 = true
  const mark401 = s.mark()
  await page.evaluate(() => { window.__tmHud = 'account' })
  await s.waitAccount(6000, mark401)
  await sleep(600)
  check(s.sheetOpen() === 'account', 'bug', '401: /api/me 401 still leaves a usable card', `sheet=${s.sheetOpen()} view=${s.view()}`, await shot(page, '401'))
  NET.me401 = false
  if (s.twin) {
    await page.setViewportSize({ width: s.twin.w, height: s.twin.h }); await sleep(300)
    await page.setViewportSize({ width: size.w, height: size.h }); await sleep(400)
  }
  await s.checkErrors('401 rotation')

  // Very long input and paste: the values survive a turn and the DOM stays capped.
  resetServer()
  await s.closeSheet()
  if (await s.openCard('welcome')) {
    await s.tapAction('begin_create'); await s.waitView('birthday')
    await s.pickMonth(1); await s.pickYear(2010); await s.tapAction('birthday_next'); await s.waitView('details')
    const longEmail = 'a'.repeat(400) + '@example.test'
    await s.setValue('email', longEmail, { paste: true })
    const inputs = (await s.visibleInputs()).filter((i) => i.display !== 'none')
    check(inputs.every((i) => i.value.length <= i.maxLength), 'bug', 'long input: the page fields respect their max length', inputs.map((i) => `${i.name}=${i.value.length}/${i.maxLength}`).join(' '))
    await s.rotateStep('long-paste', { values: Object.fromEntries(inputs.map((i) => [i.name, i.value])) })
  }

  // Rapid rotations: 20 turns on a typed step, ending landscape.
  resetServer(); guestMember({ emailVerified: true })
  await s.closeSheet()
  if (await s.openCard('welcome')) {
    await s.tapAction('sign_in'); await s.waitView('signin')
    await s.setValue('email', EMAIL)
    await s.focusField('email')
    const values = { email: EMAIL }
    for (let i = 0; i < 20; i++) {
      const t = i % 2 === 0 ? s.size.twin : { w: size.w, h: size.h }
      await page.setViewportSize({ width: t.w, height: t.h })
      await sleep(i % 4 === 0 ? 60 : 20)
    }
    await page.setViewportSize({ width: size.w, height: size.h })
    await sleep(700)
    check(s.sheetOpen() === 'account' && s.view() === 'signin', 'bug', 'rapid rotate x20: the sign-in step survives', `sheet=${s.sheetOpen()} view=${s.view()}`, await shot(page, 'rapid-rotate'))
    const vals = await s.values()
    check(vals.email === values.email, 'bug', 'rapid rotate x20: typed values survive', JSON.stringify(vals))
    await s.checkInputs('rapid rotate x20')
    if (TURN(size)) {
      const v = await s.pageView()
      check(v.keyboard === 0 && !(await s.activeInput()), 'bug', 'rapid rotate x20: the phone keyboard ends closed',
        `keyboard=${v.keyboard} active=${v.active || 'none'}`)
    }
    await s.checkErrors('rapid rotate x20')
  }

}

// Random taps, keys and rotations on the card: no Lua error, no stray input under the turn card.
async function monkeySuite(s, size) {
  currentScenario = 'monkey'
  resetServer(); guestMember({ emailVerified: true })
  await s.closeSheet()
  if (await s.openCard('welcome')) {
    const seed = 20260701 + size.w * 100 + size.h
    console.log(`MONKEY ${size.label} seed=${seed} steps=${MONKEY_STEPS}`)
    await s.monkey(seed, MONKEY_STEPS)
  }
}

async function runSize(size) {
  currentSize = size.label
  resetServer()
  const { s, page, ctx, booted } = await newSession(size)
  if (!booted) {
    bad('bug', 'the hooks build boots', 'no TM_HUD screen', await shot(page, 'boot-failed'))
    await ctx.close()
    return
  }
  console.log(`--- ${size.label} ${size.w}x${size.h}@${size.dpr} touch=${size.touch} turn=${TURN(size)} twin=${size.twin ? size.twin.w + 'x' + size.twin.h : '-'}`)
  // No card yet: opening a NEW sheet while upright is impossible. (A card already on screen is kept,
  // which every rotateStep below checks.)
  if (!SCENARIOS || SCENARIOS.includes('guard')) {
    currentScenario = 'guard'
    if (TURN(size)) {
      const t = size.twin
      await page.setViewportSize({ width: t.w, height: t.h })
      const on = await waitFor(() => s.any(/TM_TURN on/), 6000)
      check(Boolean(on), 'guard: an upright phone shows the turn card', s.last(/TM_TURN /)?.text || '')
      // The sheets learn of the turn on their own 0.2 s poll (poll_turn), a beat after the turn card;
      // ask for a sheet once their guard is up. (B1 replaces this poll with one orientation owner.)
      await waitFor(() => evalSafe(page, () => document.documentElement.classList.contains('tm-turn-block')), 5000)
      const mark = s.mark()
      await page.evaluate(() => { window.__tmHud = 'account' })
      await sleep(900)
      check(s.sheetOpen() === null, 'guard: a sheet requested while upright does not open', `sheet=${s.sheetOpen()}`, await shot(page, 'guard-upright'))
      check(Boolean(s.since(mark, /^TM_SHEET refuse turn account/)), 'guard: the sheet is refused under the turn card', s.since(mark, /^TM_SHEET refuse turn/)?.text || 'no refuse probe')
      check(!s.any(/^TM_SHEET open account/, mark), 'guard: no account sheet draws under the turn card', '')
      await page.setViewportSize({ width: size.w, height: size.h })
      await waitFor(() => evalSafe(page, () => !document.documentElement.classList.contains('tm-turn-block')), 5000)
    } else {
      if (size.phone && size.twin) {
        // Upright play: the phone turned upright shows no turn card and opens the card normally.
        await page.setViewportSize({ width: size.twin.w, height: size.twin.h })
        await sleep(700)
        const blocked = await evalSafe(page, () => document.documentElement.classList.contains('tm-turn-block'))
        check(!blocked && !s.any(/TM_TURN on/), 'guard: an upright phone shows no turn card over the museum', s.last(/TM_TURN /)?.text || '')
        const um = s.mark()
        await page.evaluate(() => { window.__tmHud = 'account' })
        check(Boolean(await s.waitAccount(8000, um)), 'guard: an upright phone opens the account sheet', `sheet=${s.sheetOpen()} view=${s.view()}`, await shot(page, 'guard-upright'))
        await s.closeSheet()
        await page.setViewportSize({ width: size.w, height: size.h })
        await sleep(700)
      }
      // Tablet/desktop (and the phone again sideways): an account sheet opens normally.
      const mark = s.mark()
      await page.evaluate(() => { window.__tmHud = 'account' })
      check(Boolean(await s.waitAccount(8000, mark)), 'guard: a tablet/desktop still opens the account sheet', `sheet=${s.sheetOpen()} view=${s.view()}`)
      await s.closeSheet()
    }
    await s.checkErrors('guard')
  }
  if (!SCENARIOS || SCENARIOS.includes('core')) {
    try { await coreSuite(s, size) } catch (e) { bad('bug', 'core suite completes', String(e && e.message || e), await shot(page, 'core-failed')) }
    await s.checkErrors('core')
  }
  if (!SCENARIOS || SCENARIOS.includes('edges')) {
    try { await edgeSuite(s, size) } catch (e) { if (process.env.LAB_DEBUG) console.log(e.stack); bad('bug', 'edge suite completes', String(e && e.message || e), await shot(page, 'edges-failed')) }
    await s.checkErrors('edges')
  }
  if (!SCENARIOS || SCENARIOS.includes('monkey')) {
    try { await monkeySuite(s, size) } catch (e) { if (process.env.LAB_DEBUG) console.log(e.stack); bad('bug', 'monkey suite completes', String(e && e.message || e), await shot(page, 'monkey-failed')) }
    await s.checkErrors('monkey')
  }
  await ctx.close()
}

for (const size of SIZES) await runSize(size)

// ---------------------------------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------------------------------
const summary = {
  checks,
  passed,
  results: [...results.values()],
  findings,
}
console.log(`\nCHECKS ${checks} ${passed ? 'PASS' : 'FAIL'}`)
for (const r of summary.results) console.log(`SUMMARY ${r.size} ${r.scenario} ${r.fail ? 'FAIL' : 'pass'} ${r.pass}/${r.pass + r.fail}`)
for (const f of findings) console.log(`FINDING ${f.kind} ${f.size} ${f.scenario} | ${f.what} | ${f.detail} | ${f.shot || ''}`)
await browser.close()
server.close()
process.exit(passed ? 0 : 1)

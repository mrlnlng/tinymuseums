// Stress lab for the in-game account flow (apps/visitor-defold): the passwordless email-code card at
// the sizes the owner's players use. It runs a stand-in API for the email-code contract, exercises both
// flows (Make an account, I already have one), wrong / expired / limited codes, paste, auto-submit and
// delete-by-code, and captures every view idle and while typing.
//
// Usage:
//   node scripts/lab-account-stress.mjs [bundle-dir] [out-dir]
//   LAB_SIZE=828x309 node scripts/lab-account-stress.mjs
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { mkdirSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/account-code')
mkdirSync(out, { recursive: true })
for (const f of readdirSync(out)) {
  if (f.endsWith('.png') || f === 'summary.json') { try { unlinkSync(join(out, f)) } catch {} }
}
const ONLY = process.env.LAB_SIZE ? process.env.LAB_SIZE.split(',') : null
const SCENARIOS = process.env.LAB_SCENARIOS ? process.env.LAB_SCENARIOS.split(',') : null
const SHOT = process.env.SHOT !== '0'

const CODE = '123456'
const EMAIL = 'grown@example.test'
const MEMBER_ID = '11111111-2222-4333-8444-555555555555'
const RESEND_SECONDS = 5 // the game reads the server's resendAfterSeconds; 5 leaves three countdown redraws inside the typing check

const SIZES = [
  { label: '828x309', w: 828, h: 309, dpr: 3, touch: true, mobile: true, phone: true, keyboard: true },
  { label: '757x283', w: 757, h: 283, dpr: 3, touch: true, mobile: true, phone: true },
  { label: '844x390', w: 844, h: 390, dpr: 3, touch: true, mobile: true, phone: true, keyboard: true },
  { label: '1366x768', w: 1366, h: 768, dpr: 1, touch: false, desktop: true },
].filter((s) => !ONLY || ONLY.includes(s.label))

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json',
  '.png': 'image/png', '.css': 'text/css', '.ogg': 'audio/ogg', '.svg': 'image/svg+xml', '.ttf': 'font/ttf',
  '.otf': 'font/otf', '.webp': 'image/webp', '.mp3': 'audio/mpeg',
}

// ---------------------------------------------------------------------------------------------------
// The stand-in email-code API (the contract's routes only; no password routes exist here).
// ---------------------------------------------------------------------------------------------------
let member = null
let signedOut = false
let codes = new Map() // `${purpose}|${email}` -> { code, attemptsLeft, expiresAt, adult, news, purpose }
let resendAt = new Map()
let limitedOnce = null // { route, retryAfterSeconds }
let lastCode = null
const seen = []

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
    const rec = { t: now(), method: req.method, path, body, status: 0 }
    seen.push(rec)
    const input = body ? JSON.parse(body) : {}
    const email = typeof input.email === 'string' ? input.email.trim() : ''
    if (limitedOnce && limitedOnce.route === route) {
      const wait = limitedOnce.retryAfterSeconds ?? 2
      limitedOnce = null
      rec.status = 429
      return send(429, { error: 'limited', retryAfterSeconds: wait })
    }
    if (route === 'api/me' && req.method === 'GET') {
      rec.status = 200
      return send(200, { member: signedOut ? null : member })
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
      if (purpose === 'sign_up' && input.adult !== true) {
        rec.status = 400; return send(400, { error: 'age' })
      }
      const target = purpose === 'delete' ? member.email : email
      const key = keyOf(target, purpose)
      const until = resendAt.get(key) ?? 0
      if (now() < until) {
        rec.status = 429
        return send(429, { error: 'limited', retryAfterSeconds: Math.ceil((until - now()) / 1000) })
      }
      resendAt.set(key, now() + RESEND_SECONDS * 1000)
      const hasMember = member && member.email === target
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
      if (!validEmail(email) || typeof input.code !== 'string') {
        rec.status = 400; return send(400, { error: 'invalid' })
      }
      const key = keyOf(email, 'sign_up')
      const signInKey = keyOf(email, 'sign_in')
      const entry = codes.get(key) ?? codes.get(signInKey)
      const purpose = codes.has(key) ? 'sign_up' : 'sign_in'
      const entryKey = codes.has(key) ? key : signInKey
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
        if (purpose !== 'sign_up' || entry.adult !== true) {
          rec.status = 400; return send(400, { error: 'expired' })
        }
        member = { id: MEMBER_ID, email, emailVerified: true, news: entry.news === true, memberSince: '2026-12-08', name: 'Mossy Duckling' }
        created = true
      }
      member.emailVerified = true
      signedOut = false
      rec.status = 200
      return send(200, { member, created })
    }
    if (route === 'api/me/delete' && req.method === 'POST') {
      if (!member || signedOut) { rec.status = 401; return send(401, { error: 'unauthorized' }) }
      if (typeof input.code !== 'string') { rec.status = 400; return send(400, { error: 'invalid' }) }
      const key = keyOf(member.email, 'delete')
      const entry = codes.get(key)
      if (!entry || entry.expiresAt <= now()) {
        if (entry) codes.delete(key)
        rec.status = 400; return send(400, { error: 'expired' })
      }
      if (input.code !== entry.code) {
        entry.attemptsLeft -= 1
        if (entry.attemptsLeft <= 0) {
          codes.delete(key)
          rec.status = 400; return send(400, { error: 'expired' })
        }
        rec.status = 400
        return send(400, { error: 'wrong_code', attemptsLeft: entry.attemptsLeft })
      }
      codes.delete(key)
      member = null
      signedOut = true
      rec.status = 204
      return send(204)
    }
    if (route === 'api/me/sign-out') { signedOut = true; rec.status = 204; return send(204) }
    if (route === 'api/me/news') {
      if (!member || signedOut) { rec.status = 401; return send(401, { error: 'unauthorized' }) }
      member.news = input.on === true
      rec.status = 200
      return send(200, { news: member.news })
    }
    if (route === 'api/me/name') {
      if (!member) { rec.status = 401; return send(401, { error: 'unauthorized' }) }
      if (req.method === 'PUT' && typeof input.name === 'string') {
        if (input.name.length < 2 || input.name.length > 20) { rec.status = 400; return send(400, { error: 'length' }) }
        if (/[^A-Za-z0-9 '\-._]/.test(input.name)) { rec.status = 400; return send(400, { error: 'characters' }) }
        if (/https?:|www\.|@|\d{3}/i.test(input.name)) { rec.status = 400; return send(400, { error: 'contact' }) }
        if (/museum/i.test(input.name)) { rec.status = 400; return send(400, { error: 'reserved' }) }
        member.name = input.name
        rec.status = 200
        return send(200, { name: input.name, chosen: true })
      }
      rec.status = 200
      return send(200, { name: member.name ?? 'Mossy Duckling', chosen: Boolean(member.name) })
    }
    if (route === 'api/me/export') { rec.status = 200; return send(200, { member: { id: MEMBER_ID, email: member?.email ?? EMAIL } }) }
    if (route === 'api/wallet') {
      rec.status = 200
      return send(200, { is_member: Boolean(member) && !signedOut, balance: 7, items: {}, bait: {}, today: { coin: 0, games: 0, note: 0 } })
    }
    if (route === 'api/rooms/home' && req.method === 'POST') {
      rec.status = 200
      return send(200, { slug: 'cozy', kind: 'personal' })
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
const findings = []
let currentSize = ''
let currentScenario = ''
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
function bad(kind, what, detail = '', file = null) {
  checks++; passed = false
  scenarioResults(currentSize, currentScenario).fail++
  findings.push({ kind, size: currentSize, scenario: currentScenario, what, detail, shot: file })
  console.log(`FAIL ${kind} ${currentSize} [${currentScenario}] ${what}${detail ? ' — ' + detail : ''}${file ? ` (${file})` : ''}`)
}
const check = (cond, kind, what, detail = '', file = null) => cond ? ok(what, detail) : bad(kind, what, detail, file)

async function shot(page, name) {
  if (!SHOT) return null
  const file = `${out}/${currentSize}-${name}.png`
  try { await page.screenshot({ path: file, scale: 'css' }) } catch {}
  return file
}

// ---------------------------------------------------------------------------------------------------
// Page-side probes and helpers (mirrors lua/screen_scale.lua / the earlier account labs).
// ---------------------------------------------------------------------------------------------------
const evalSafe = async (page, fn, arg) => { try { return await page.evaluate(fn, arg) } catch { return null } }

async function screenInfo(page) {
  return evalSafe(page, () => {
    const c = document.getElementById('canvas')
    if (!c) return null
    const r = c.getBoundingClientRect()
    return {
      canvas: { x: r.x, y: r.y, w: r.width, h: r.height, bw: c.width, bh: c.height },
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

class Session {
  constructor(size, page) {
    this.size = size
    this.page = page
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
    const list = []
    for (const line of this.block()) {
      const m = /^TM_SHEET stop (\S+) (\S+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(line)
      if (m) list.push({ id: m[1], action: m[2], x: +m[3], y: +m[4], w: +m[5], h: +m[6] })
    }
    return list
  }
  chrome() {
    let c = null
    for (const line of this.block()) {
      const m = /^TM_SHEET chrome peek=(\S+) back=(\S+) close=(\S+)/.exec(line)
      if (m) c = { peek: m[1], back: m[2], close: m[3] }
    }
    return c
  }
  buttonLabel(action) {
    const m = this.lastMatch(new RegExp('^TM_SHEET buttonlabel ' + action + ' (.*)$'))
    return m && m[1]
  }
  linkLabel(action) {
    const m = this.lastMatch(new RegExp('^TM_SHEET link ' + action + ' (.*?)(?: disabled)?$'))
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
        }
      })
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
      const numeric = document.getElementById('tm-kb-numeric')
      const letters = document.getElementById('tm-kb-letters')
      const send = t && [...t.querySelectorAll('[data-k="send"]')].map((k) => k.textContent)
      return {
        on, pillOn, x: r?.x ?? 0, y: r?.y ?? 0, w: r?.width ?? 0, h: r?.height ?? 0,
        pill: pr ? { x: pr.x, y: pr.y, w: pr.width, h: pr.height } : null,
        send: send && send[0] || '', active: (document.activeElement || {}).id || '',
        numericShown: Boolean(numeric && !numeric.hidden),
        lettersShown: Boolean(letters && !letters.hidden),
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
    if (this.size.touch) await this.page.touchscreen.tap(x, y)
    else {
      await this.page.mouse.move(x, y)
      await this.page.mouse.down()
      await sleep(hold)
      await this.page.mouse.up()
    }
    await sleepFrames(this.page, 2)
  }
  async dismissTray() {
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
    if (this.size.touch && tray.on) {
      await this.dismissTray()
      info = await this.info()
      shift = await this.shiftCss(info)
      p = toPage(info, r)
      tx = p.x + p.w / 2
      ty = p.y + p.h / 2 - shift
    }
    await this.tapPage(tx, ty)
  }
  async waitView(view, ms = 6000) { return waitFor(() => this.view() === view, ms) }
  async waitAccount(ms = 6000, from = null) {
    const at = from ?? this.mark()
    return waitFor(() => this.since(at, /^TM_SHEET open account/) && Boolean(this.view()), ms)
  }
  async openHud() {
    if (this.sheetOpen()) await this.ensureClosed('before opening the card')
    const mark = this.mark()
    await this.page.evaluate(() => { window.__tmHud = 'account' })
    const v = await waitFor(() => this.since(mark, /^TM_SHEET open account/), 6000)
    if (v) await sleep(250)
    return Boolean(v)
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
      if (await waitFor(() => this.since(mark, /^TM_SHEET close$/), 3000)) return true
      await this.page.keyboard.press('Escape').catch(() => {})
      await sleep(250)
      if (!this.sheetOpen()) return true
    }
    return !this.sheetOpen()
  }
  async ensureClosed(label) {
    if (!this.sheetOpen()) return true
    const closed = await this.closeSheet()
    if (!closed) check(false, 'bug', `${label}: the card can be closed`, `sheet=${this.sheetOpen()}`, await shot(this.page, 'close-stuck'))
    return closed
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
  async tapAction(action) {
    let r = await this.ensure(action)
    if (!r && this.size.touch && (await this.tray()).on) {
      await this.dismissTray()
      r = await this.ensure(action)
    }
    if (!r) throw new Error(`${currentSize}: no stop for ${action}`)
    const mark = this.mark()
    await this.tapStage(r)
    return mark
  }
  async setValue(name, text, { paste = false } = {}) {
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
    await sleep(150)
    return sel
  }
  async focusField(name) {
    const tray = await this.tray()
    if (this.size.touch && tray.on && !(tray.active || '').endsWith('-' + name)) await this.dismissTray()
    await this.ensureField(name)
    await this.page.evaluate((sel) => { const e = document.querySelector(sel); if (e) e.focus() }, `#tm-sheet-${name}`)
    await sleep(180)
  }
  async pickMonth(n) { await this.tapAction('month_' + n); await sleep(120) }
  yearWheel() {
    const m = this.lastMatch(/^TM_SHEET yearwheel (\S+) (\S+) (\S+) (\S+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
    return m && { first: +m[1], last: +m[2], selected: +m[3], top: +m[4], x: +m[5], y: +m[6], w: +m[7], h: +m[8] }
  }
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
  async typeOnTray(digits) {
    const shown = await this.tray()
    if (!shown.numericShown) return false
    for (const d of digits) {
      const key = this.page.locator(`#tm-kb-numeric [data-k="${d}"]`).first()
      const box = await key.boundingBox().catch(() => null)
      if (!box) return false
      await this.tapPage(box.x + box.width / 2, box.y + box.height / 2)
      await sleep(140)
    }
    return true
  }
  async checkInputs(label) {
    this.inputChecks++
    const info = await this.info()
    const inputs = (await this.visibleInputs()).filter((i) => i.display !== 'none' && i.w > 0)
    if (!this.sheetOpen()) {
      check(inputs.length === 0, 'bug', `${label}: no page input is visible with no sheet open`, `${inputs.length} visible`)
      return
    }
    if (!inputs.length) return
    const pairs = []
    for (const inp of inputs) {
      const f = this.field(inp.name)
      if (!f) { check(false, 'bug', `${label}: ${inp.name} input has a drawn field box`, 'no TM_SHEET field probe'); continue }
      const p = toPage(info, f)
      pairs.push({ inp, p, dy: p.y - inp.y, dx: inp.x - p.x, dw: inp.w - (p.w - 28 * p.fx) })
    }
    if (!pairs.length) return
    const shift = pairs.map((q) => q.dy).sort((a, b) => a - b)[Math.floor(pairs.length / 2)]
    let worstDx = 0, worstDw = 0, worstDy = 0, contained = true
    for (const q of pairs) {
      const { inp, p } = q
      worstDx = Math.max(worstDx, Math.abs(q.dx - 14 * p.fx))
      worstDw = Math.max(worstDw, Math.abs(q.dw))
      worstDy = Math.max(worstDy, Math.abs(q.dy - shift))
      if (inp.x < p.x - 0.6 || inp.x + inp.w > p.x + p.w + 0.6 || inp.y < p.y - shift - 0.6 || inp.y + inp.h > p.y + p.h - shift + 0.6) contained = false
    }
    check(contained, 'bug', `${label}: page inputs lie inside the drawn field boxes`, `inputs=${inputs.length}`)
    check(worstDx <= 3 && worstDw <= 3, 'bug', `${label}: page input x/width matches the field box within 3 px`, `dx=${worstDx.toFixed(1)} dw=${worstDw.toFixed(1)}`)
    check(worstDy <= 1.5, 'bug', `${label}: page inputs share one card offset`, `spread=${worstDy.toFixed(1)}px`)
    if (this.size.touch) {
      const stray = inputs.filter((i) => i.inputmode !== 'none')
      check(stray.length === 0, 'bug', `${label}: no touch input can raise the system keyboard`, stray.map((i) => i.id).join(', '))
    }
  }
  async checkErrors(label) {
    check(this.errors.length === 0, 'bug', `${label}: no Lua/script error in the console`, this.errors.slice(0, 3).join(' | '))
  }
}

// ---------------------------------------------------------------------------------------------------
// Fixtures / server switches
// ---------------------------------------------------------------------------------------------------
function resetServer() {
  member = null
  signedOut = false
  codes = new Map()
  resendAt = new Map()
  limitedOnce = null
  lastCode = null
  seen.length = 0
}
function fixtureMember(extra = {}) {
  member = { id: MEMBER_ID, email: EMAIL, emailVerified: true, news: false, memberSince: '2026-12-08', name: 'Mossy Duckling', ...extra }
  signedOut = false
  return member
}
function requests(route, method = null) {
  return seen.filter((r) => r.path === '/' + route && (!method || r.method === method))
}
async function newSession(size) {
  const ctx = await browser.newContext({
    viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr,
    hasTouch: size.touch, isMobile: size.mobile === true, reducedMotion: 'no-preference',
  })
  await ctx.addInitScript(() => {
    try { sessionStorage.setItem('tiny-museum:swipe-hint', '1') } catch {}
    try { localStorage.setItem('tm.account.nudge', '1') } catch {}
  })
  const page = await ctx.newPage()
  const s = new Session(size, page)
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 120000 })
  const booted = await waitFor(() => s.any(/TM_HUD screen /), 40000, 120)
  if (!booted) return { s, page, ctx, booted: false }
  await sleep(1200)
  return { s, page, ctx, booted: true }
}

async function openCard(s) {
  await s.ensureClosed('before the flow')
  return s.openHud()
}

async function openWelcome(s) {
  const opened = await openCard(s)
  return opened && Boolean(await s.waitView('welcome'))
}

async function pickAdultBirthday(s) {
  await s.tapAction('begin_create')
  await s.waitView('birthday')
  await s.pickMonth(3)
  const picked = await s.pickYear(2010)
  await s.tapAction('birthday_next')
  return Boolean(picked && await s.waitView('details'))
}

async function sendCodeFrom(s, email) {
  await s.setValue('email', email)
  await s.tapAction('submit')
}

// ---------------------------------------------------------------------------------------------------
// The phone keyboard: the page contract's visible strip shrinks to 45% of the window, while the
// stable stage (innerHeight) does not move. The sheet poll sees the visual-viewport height change and
// redraws; window.__tmView keeps the fake visBottom through the page's own __tmViewUpdate writes.
// ---------------------------------------------------------------------------------------------------
const FAKE_KB = 0.45

async function setKeyboardView(page, frac = FAKE_KB) {
  await page.evaluate((frac) => {
    const real = window.__tmViewUpdate ? window.__tmViewUpdate() : (window.__tmView || {})
    const h = window.innerHeight || document.documentElement.clientHeight || 1
    const visBottom = h * frac
    const fake = { ...real, visBottom, keyboard: Math.max(0, (real.stageH || h) - visBottom) }
    Object.defineProperty(window, '__tmView', {
      configurable: true,
      get() { return fake },
      set() {}, // the page's view() writes here; the fake is what Lua reads
    })
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: { width: innerWidth, height: visBottom, offsetTop: 0, pageTop: 0, scale: 1 },
    })
    window.dispatchEvent(new Event('resize'))
  }, frac)
  await sleep(500)
}

async function clearKeyboardView(page) {
  await page.evaluate(() => {
    delete window.visualViewport
    delete window.__tmView
    if (window.__tmViewUpdate) window.__tmViewUpdate()
    for (const e of document.querySelectorAll('[id^="tm-sheet-"]')) {
      if (e.tagName === 'INPUT' || e.tagName === 'TEXTAREA') e.disabled = false
    }
    window.dispatchEvent(new Event('resize'))
  })
  await sleep(350)
}

// The page's own <input> opens the tray on focus; this branch still has the tray. Put the tray away
// as the phone's own keyboard would be (the tray is deleted by the next task) and make the sheet's
// place_js unable to focus the input again: a disabled element gets no focusin, so the tray cannot
// come back during the body drags. The rect and the drawn card geometry are unchanged.
async function quietKeyboard(s) {
  await s.dismissTray()
  await s.page.evaluate(() => {
    for (const e of document.querySelectorAll('[id^="tm-sheet-"]')) {
      if (e.tagName === 'INPUT' || e.tagName === 'TEXTAREA') e.disabled = true
    }
    for (const id of ['tm-kb-scrim', 'tm-kb', 'tm-kb-pill']) {
      const el = document.getElementById(id)
      if (el) el.classList.remove('tm-on')
    }
    window.__tmKbOpen = false
  })
  await sleep(250)
}

function tmView(page) {
  return page.evaluate(() => {
    const v = window.__tmView || {}
    return { visTop: Number(v.visTop) || 0, visBottom: Number(v.visBottom) || 0,
      stageW: v.stageW, stageH: v.stageH, keyboard: v.keyboard }
  })
}

const insideView = (r, vis, pad = 0.75) =>
  Boolean(r) && r.y >= vis.visTop - pad && r.y + r.h <= vis.visBottom + pad

// The account card draws a field's error line 8 px under its input, one 14 px line (Sheet.measure).
const errorBottom = (f) => ({ x: f.x, y: f.y + f.h + 8, w: f.w, h: 14 * 1.45 })

function bugCard(s) {
  const m = s.lastMatch(/^TM_SHEET bug \S+ card=([\d.]+),([\d.]+),([\d.]+),([\d.]+)/)
  return m && { x: +m[1], y: +m[2], w: +m[3], h: +m[4] }
}

async function inputRect(s, name) {
  const inputs = (await s.visibleInputs()).filter((i) => i.display !== 'none' && i.w > 0)
  return inputs.find((i) => i.name === name) || null
}

// s.drag() is bound to the last account card; the bug report's card is its own probe. Drag the same
// way from a given card (a press inside it, then a vertical move) so both bodies scroll. The touch
// sizes need a real touch drag: Playwright's mouse does not move the sheet's drag state on a touch
// page (the lab's body-drag helper has the same limitation, so it is only used where the body fits).
const CDP = new WeakMap()
async function cdp(s) {
  let c = CDP.get(s)
  if (!c) { c = await s.page.context().newCDPSession(s.page); CDP.set(s, c) }
  return c
}
async function dragCard(s, card, dy) {
  if (!card) return
  const info = await s.info()
  const shift = await s.shiftCss(info)
  const p = toPage(info, { x: card.x + 8, y: card.y + card.h / 2, w: 1, h: 1 })
  const x = p.x, y = p.y - shift
  if (s.size.touch) {
    const c = await cdp(s)
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] })
    for (let i = 1; i <= 8; i++) {
      await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + dy * i / 8, id: 1 }] })
      await sleep(16)
    }
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  } else {
    await s.page.mouse.move(x, y)
    await s.page.mouse.down()
    await sleep(40)
    await s.page.mouse.move(x, y + dy, { steps: 8 })
    await sleepFrames(s.page, 2)
    await s.page.mouse.up()
  }
  await sleep(200)
  if (process.env.LAB_DEBUG_DRAG) console.log('AFTER', s.lines.slice(-10).map((l) => l.text)
    .filter((t) => /TM_SHEET (press|dragmove|scrollcue)/.test(t)).join(' | '))
}

async function dragUntilStageInside(s, cardOf, rectOf) {
  for (let i = 0; i < 18; i++) {
    const vis = await tmView(s.page)
    const info = await s.info()
    const r = rectOf()
    if (!r) return null
    const p = toPage(info, r)
    if (insideView(p, vis)) return r
    const card = cardOf()
    if (!card) return r
    await dragCard(s, card, p.y + p.h > vis.visBottom ? -35 : 35)
  }
  return rectOf()
}

async function dragActionInto(s, action, cardOf, topOf, bottomOf) {
  for (let i = 0; i < 18; i++) {
    const r = s.stop(action)
    if (!r) return null
    const card = cardOf()
    if (!card) return r
    const top = topOf ? topOf(card) : card.y + 4
    const bottom = bottomOf ? bottomOf(card) : card.y + card.h - 4
    if (r.y >= top + 2 && r.y + r.h <= bottom - 2) return r
    await dragCard(s, card, r.y + r.h > bottom - 2 ? -35 : 35)
  }
  return s.stop(action)
}

function cardTopCheck(s, card, vis, info, label) {
  check(Boolean(card) && card.y >= -0.5, 'bug', `${label}: the card's top stays at or below the stage top`,
    `card=${JSON.stringify(card)}`)
  if (!card) return
  const p = toPage(info, card)
  check(p.y >= vis.visTop - 0.75, 'bug', `${label}: the card's top is inside the visible strip`,
    `top=${p.y.toFixed(1)} visTop=${vis.visTop}`)
}

async function keyboardAccountStep(s, o) {
  const vis = await tmView(s.page)
  const info = await s.info()
  const card = s.card()
  cardTopCheck(s, card, vis, info, o.label)
  // The render already scrolls the focused field into the body; if the fake strip still cuts it, drag.
  await dragUntilStageInside(s, () => s.card(),
    () => { const f = s.field(o.name); return f && { x: f.x, y: f.y, w: f.w, h: f.h + 8 + 14 * 1.45 } })
  const field = s.field(o.name)
  const input = await inputRect(s, o.name)
  check(input && insideView(input, vis), 'bug', `${o.label}: the focused ${o.name} input is above the keyboard`,
    `input=${JSON.stringify(input)} vis=${vis.visTop}..${vis.visBottom}`)
  check(Boolean(s.last(new RegExp('^TM_SHEET error ' + o.errorText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))), 'bug',
    `${o.label}: the error line is on the card`, s.last(/^TM_SHEET error /)?.text || 'no error probe')
  const err = field && errorBottom(field)
  const errPage = err && toPage(info, err)
  check(errPage && insideView(errPage, vis), 'bug', `${o.label}: the error line is above the keyboard`,
    `error=${errPage && `${errPage.y.toFixed(1)}..${(errPage.y + errPage.h).toFixed(1)}`} vis=${vis.visTop}..${vis.visBottom}`)
  await shot(s.page, `${o.shot}-field`)
  const body = s.body()
  const action = await dragActionInto(s, o.action, () => s.card(),
    body ? () => body.top : null, body ? () => body.bottom : null)
  const actionPage = action && toPage(await s.info(), action)
  const cardLine = s.last(/^TM_SHEET account \S+ card=/)?.text || ''
  const cue = s.last(/^TM_SHEET scrollcue/)?.text || ''
  check(action && insideView(actionPage, vis), 'bug', `${o.label}: the main button is above the keyboard`,
    `button=${JSON.stringify(action)} vis=${vis.visTop}..${vis.visBottom} ${cardLine} cue="${cue}"`)
  check(!body || (action && action.y >= body.top - 0.75 && action.y + action.h <= body.bottom + 0.75), 'bug',
    `${o.label}: the main button is inside the scrollable body`,
    `button=${JSON.stringify(action)} body=${JSON.stringify(body)}`)
  await shot(s.page, `${o.shot}-action`)
}

async function openBugReport(s) {
  if (s.sheetOpen()) await s.closeSheet()
  const mark = s.mark()
  await s.page.evaluate(() => { window.__tmHud = 'settings' })
  if (!(await waitFor(() => s.since(mark, /^TM_HUD panel opened/), 4000))) return false
  await sleep(250)
  const row = s.lastMatch(/^TM_HUD rows account [\d.]+ [\d.]+ [\d.]+ [\d.]+ bug ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
  if (!row) return false
  const info = await s.info()
  const p = toPage(info, { x: +row[1], y: +row[2], w: +row[3], h: +row[4] })
  await s.tapPage(p.x + p.w / 2, p.y + p.h / 2)
  return Boolean(await waitFor(() => s.any(/^TM_SHEET open bug/), 5000))
}

async function keyboardSuite(s) {
  resetServer(); fixtureMember()
  check(await openCard(s), 'bug', 'keyboard: the account card opens', `sheet=${s.sheetOpen()}`)
  await s.waitView('menu')
  await s.tapAction('sign_out'); await s.waitView('signin')
  await s.focusField('email')
  await s.setValue('email', 'not-an-email')
  await s.tapAction('submit')
  check(Boolean(await waitFor(() => s.any(/^TM_SHEET error Use a real email address\./), 4000)), 'bug',
    'keyboard: an invalid email shows its error line', s.last(/^TM_SHEET error /)?.text || 'no error probe')
  await s.focusField('email')
  await quietKeyboard(s)
  await setKeyboardView(s.page)
  await keyboardAccountStep(s, { label: 'keyboard email', name: 'email', errorText: 'Use a real email address.',
    action: 'submit', shot: 'keyboard-01-email' })
  await clearKeyboardView(s.page)
  await s.closeSheet()

  // The code step, with a wrong code's inline message and the Continue button.
  resetServer(); fixtureMember()
  check(await openCard(s), 'bug', 'keyboard: the account card opens for the code step', `sheet=${s.sheetOpen()}`)
  await s.waitView('menu')
  await s.tapAction('sign_out'); await s.waitView('signin')
  await sendCodeFrom(s, EMAIL)
  check(await s.waitView('code'), 'bug', 'keyboard: the code step opens', `view=${s.view()}`)
  await s.setValue('code', '000000')
  check(Boolean(await waitFor(() => s.any(/That code doesn't match\. 4 tries left\./), 5000)), 'bug',
    'keyboard: a wrong code shows its inline error', s.last(/^TM_SHEET error /)?.text || 'no error probe')
  await s.focusField('code')
  await quietKeyboard(s)
  await setKeyboardView(s.page)
  await keyboardAccountStep(s, { label: 'keyboard code', name: 'code',
    errorText: "That code doesn't match. 4 tries left.", action: 'submit', shot: 'keyboard-02-code' })
  await clearKeyboardView(s.page)
  await s.closeSheet()

  // The bug report: the message textarea and Send above the keyboard.
  resetServer()
  check(await openBugReport(s), 'bug', 'keyboard: the bug report opens', `sheet=${s.sheetOpen()}`)
  await sleep(350)
  await s.setValue('message', 'keyboard lab message')
  await quietKeyboard(s)
  await setKeyboardView(s.page)
  await sleep(350)
  const vis = await tmView(s.page)
  const info = await s.info()
  const card = bugCard(s)
  cardTopCheck(s, card, vis, info, 'keyboard bug')
  let message = await inputRect(s, 'message')
  for (let i = 0; message && !insideView(message, vis) && i < 18; i++) {
    await dragCard(s, card, message.y + message.h > vis.visBottom ? -35 : 35)
    message = await inputRect(s, 'message')
  }
  check(message && insideView(message, vis), 'bug', 'keyboard bug: the focused message input is above the keyboard',
    `input=${JSON.stringify(message)} vis=${vis.visTop}..${vis.visBottom}`)
  await shot(s.page, 'keyboard-03-bug-field')
  const send = await dragActionInto(s, 'submit', () => bugCard(s),
    (c) => c.y + 4, (c) => c.y + c.h - 4)
  const sendPage = send && toPage(await s.info(), send)
  check(send && insideView(sendPage, vis), 'bug', 'keyboard bug: Send is above the keyboard',
    `button=${JSON.stringify(send)} vis=${vis.visTop}..${vis.visBottom}`)
  await shot(s.page, 'keyboard-03-bug-send')
  await clearKeyboardView(s.page)
  await s.page.keyboard.press('Escape')
  await waitFor(() => !s.sheetOpen(), 3000)
}

// The code card's resend link counts down once a second, redrawing the card under the field being
// typed in. The exact <input> must stay mounted, visible and focused, with its value and caret.
async function codeFieldRedrawCheck(s) {
  if (s.size.label !== '828x309' && s.size.label !== '1366x768') return
  await s.focusField('code')
  const seeded = await s.page.evaluate(() => {
    const e = document.getElementById('tm-sheet-code')
    if (!e) return false
    e.focus()
    try { e.setSelectionRange(e.value.length, e.value.length) } catch {}
    window.__labCodeEl = e
    return document.activeElement === e
  })
  const mark = s.mark()
  await s.page.keyboard.type('123')
  const started = Date.now()
  let same = true, hidden = false, value = '', caret = -1
  while (Date.now() - started < 3500) {
    const st = await evalSafe(s.page, () => {
      const e = window.__labCodeEl
      if (!e || !document.body.contains(e)) return { gone: true }
      return { same: document.activeElement === e, display: getComputedStyle(e).display,
        value: e.value, caret: e.selectionStart }
    })
    if (!st || st.gone || st.display === 'none') hidden = true
    if (!st || !st.same) same = false
    if (st && typeof st.value === 'string') value = st.value
    if (st && typeof st.caret === 'number') caret = st.caret
    await sleep(100)
  }
  const redraws = s.lines.slice(mark).filter((l) => /^TM_SHEET account code card=/.test(l.text)).length
  check(seeded && same && !hidden && value === '123' && caret === 3 && redraws >= 3, 'bug',
    'redraw: the focused code input keeps its node, focus, value and caret through the countdown',
    `seeded=${seeded} same=${same} hidden=${hidden} value=${JSON.stringify(value)} caret=${caret} redraws=${redraws}`)
}

// ---------------------------------------------------------------------------------------------------
// The flows
// ---------------------------------------------------------------------------------------------------
async function signUpFlow(s) {
  resetServer()
  check(await openWelcome(s), 'bug', 'settings: the account card opens on Keep your museum', `view=${s.view()}`)
  await shot(s.page, 'flow-01-welcome')
  check(await pickAdultBirthday(s), 'bug', 'create: an adult birthday opens the email step', `view=${s.view()}`)
  await shot(s.page, 'flow-02-signup-email-idle')
  if (s.size.touch) {
    check(!(await s.tray()).on, 'bug', 'create: the email step does not open the tray by itself', JSON.stringify(await s.tray()))
  }
  await s.focusField('email')
  await sleep(220)
  await shot(s.page, 'flow-03-signup-email-typing')
  if (s.size.touch) {
    const tray = await s.tray()
    check(tray.on, 'bug', 'create: tapping the email field opens the tray', JSON.stringify(tray))
    check(tray.send === 'Go', 'jank', 'create: the one-field email step says Go', `send=${tray.send}`)
  }
  await s.checkInputs('create: email typing')
  await s.setValue('email', EMAIL)
  await s.dismissTray()
  await s.tapAction('toggle_news_opt_in')
  check(Boolean(s.last(/^TM_SHEET check on/)), 'quick', 'create: the news checkbox turns on', s.last(/^TM_SHEET check /)?.text || '')
  await s.tapAction('submit')
  check(await s.waitView('code'), 'bug', 'create: the code screen opens', `view=${s.view()}`)
  const sent = requests('api/me/code', 'POST').at(-1)
  let sentBody = null
  try { sentBody = sent && JSON.parse(sent.body) } catch {}
  check(Boolean(sentBody && sentBody.purpose === 'sign_up' && sentBody.adult === true && sentBody.news === true),
    'bug', 'create: POST /api/me/code asks for a sign-up code as an adult with news', sent?.body || 'no request')
  check(Boolean(s.last(/^TM_SHEET note_runs Sent to grown@example\.test/)), 'bug', 'create: the code screen names the address', s.last(/^TM_SHEET note_runs /)?.text || '')
  check(Boolean(s.last(/^TM_SHEET link change_email_step\s+Change/)), 'bug', 'create: the code screen offers Change', s.last(/^TM_SHEET link /)?.text || '')
  check(s.chrome()?.peek === 'percy', 'jank', 'create: Percy peeks over the code screen', JSON.stringify(s.chrome()))
  check(/^Send a new code in \d+ s$/.test(s.linkLabel('resend') || ''), 'jank', 'create: the resend counts down from resendAfterSeconds', s.linkLabel('resend') || 'no link')
  await shot(s.page, 'flow-04-code-idle')
  await s.focusField('code')
  await sleep(220)
  await shot(s.page, 'flow-05-code-typing')
  if (s.size.touch) {
    const tray = await s.tray()
    check(tray.on && tray.numericShown && !tray.lettersShown, 'bug', 'create: the code field opens the digits-only tray', JSON.stringify(tray))
  }
  await s.checkInputs('create: code typing')
  await codeFieldRedrawCheck(s)
  // Wrong code: the sixth digit submits by itself, and the line says how many tries are left.
  await s.setValue('code', '000000')
  check(Boolean(await waitFor(() => s.any(/That code doesn't match\. 4 tries left\./), 5000)), 'bug',
    'create: a wrong code says 4 tries left', s.last(/^TM_SHEET error /)?.text || '')
  await shot(s.page, 'flow-06-code-wrong')
  check(requests('api/me/code/verify', 'POST').length === 1, 'bug', 'create: the sixth digit auto-submits without a button',
    `${requests('api/me/code/verify', 'POST').length} verify request(s)`)
  // The right code: paste on a computer (with a space), digits on the tray on touch.
  if (s.size.desktop) {
    await s.setValue('code', '123 456', { paste: true })
  } else {
    check(await s.typeOnTray('123456'), 'bug', 'create: the tray digits can be tapped')
  }
  check(await s.waitView('menu', 7000), 'bug', 'create: the right code opens Your account', `view=${s.view()}`)
  check(Boolean(s.last(/^TM_SHEET note Your account is ready\./)), 'quick', 'create: created=true takes the sign-up path', s.last(/^TM_SHEET note /)?.text || '')
  check(Boolean(s.last(/^TM_SHEET pass .* confirmed/)), 'bug', 'create: the pass shows a confirmed email', s.last(/^TM_SHEET pass /)?.text || '')
  check(Boolean(member && member.email === EMAIL && member.emailVerified), 'bug', 'create: the server created a verified member', JSON.stringify(member))
  await shot(s.page, 'flow-07-menu')
  await s.closeSheet()
}

async function signInFlow(s) {
  resetServer(); fixtureMember()
  await openCard(s)
  check(await s.waitView('menu'), 'bug', 'sign in: a signed-in member sees Your account', `view=${s.view()}`)
  await s.tapAction('sign_out')
  check(await s.waitView('signin'), 'bug', 'sign in: Sign out returns to Welcome back', `view=${s.view()}`)
  await shot(s.page, 'flow-08-signin-idle')
  if (s.size.touch) check(!(await s.tray()).on, 'bug', 'sign in: the email step does not open the tray by itself', JSON.stringify(await s.tray()))
  await s.focusField('email')
  await sleep(220)
  await shot(s.page, 'flow-09-signin-typing')
  await s.checkInputs('sign in: email typing')
  await sendCodeFrom(s, EMAIL)
  check(await s.waitView('code'), 'bug', 'sign in: the code screen opens', `view=${s.view()}`)
  const sent = requests('api/me/code', 'POST').at(-1)
  let sentBody = null
  try { sentBody = sent && JSON.parse(sent.body) } catch {}
  check(Boolean(sentBody && sentBody.purpose === 'sign_in' && sentBody.email === EMAIL),
    'bug', 'sign in: POST /api/me/code asks for a sign-in code', sent?.body || 'no request')
  await shot(s.page, 'flow-10-signin-code-idle')
  await s.focusField('code')
  await sleep(220)
  await shot(s.page, 'flow-11-signin-code-typing')
  if (s.size.touch) {
    await s.typeOnTray('123456')
  } else {
    await s.setValue('code', '123 456', { paste: true })
  }
  check(await s.waitView('menu', 7000), 'bug', 'sign in: the right code opens Your account', `view=${s.view()}`)
  check(requests('api/me/code/verify', 'POST').length === 1, 'bug', 'sign in: paste/auto-submit sends one verify',
    `${requests('api/me/code/verify', 'POST').length}`)
  check(Boolean(s.last(/^TM_SHEET pass .* confirmed/)), 'bug', 'sign in: the pass is confirmed')
  await shot(s.page, 'flow-12-signed-in')
  await s.tapAction('sign_out')
  await s.waitView('signin')
  await s.closeSheet()
}

async function codeErrorFlow(s) {
  // Five wrong tries: four lines with the count, then expired.
  resetServer(); fixtureMember()
  await openCard(s)
  await s.waitView('menu')
  await s.tapAction('sign_out'); await s.waitView('signin')
  await sendCodeFrom(s, EMAIL)
  await s.waitView('code')
  const expected = ['4 tries left', '3 tries left', '2 tries left', '1 try left']
  for (let i = 0; i < 4; i++) {
    await s.setValue('code', '000000')
    const text = expected[i]
    check(Boolean(await waitFor(() => s.any(new RegExp("That code doesn't match\\. " + text)), 5000)), 'bug',
      `codes: wrong try ${i + 1} says ${text}`, s.last(/^TM_SHEET error /)?.text || '')
  }
  await s.setValue('code', '000000')
  check(Boolean(await waitFor(() => s.any(/That code has expired\./), 5000)), 'bug',
    'codes: the fifth wrong try expires the code', s.last(/^TM_SHEET error /)?.text || '')
  await shot(s.page, 'flow-13-code-expired')
  // The countdown is over in two seconds; resend sends a fresh code and clears the field.
  await sleep(RESEND_SECONDS * 1000 + 300)
  const before = requests('api/me/code', 'POST').length
  await s.dismissTray()
  await sleep(350)
  await s.tapAction('resend')
  check(Boolean(await waitFor(() => s.any(/^TM_SHEET note Sent again\./), 5000)), 'jank', 'codes: expired offers a resend that says Sent again',
    s.last(/^TM_SHEET note /)?.text || '')
  check(requests('api/me/code', 'POST').length === before + 1, 'bug', 'codes: resend calls POST /api/me/code again')
  check(s.field('code') && (await s.page.evaluate(() => document.getElementById('tm-sheet-code')?.value)) === '',
    'bug', 'codes: a resend clears the old digits')
  await s.setValue('code', '123456')
  check(await s.waitView('menu', 7000), 'bug', 'codes: the fresh code signs in', `view=${s.view()}`)
  await s.closeSheet()

  // limited: a 429's retryAfterSeconds becomes an inline line next to the code field.
  resetServer(); fixtureMember()
  await openCard(s); await s.waitView('menu')
  await s.tapAction('sign_out'); await s.waitView('signin')
  await sendCodeFrom(s, EMAIL); await s.waitView('code')
  await s.focusField('code')
  limitedOnce = { route: 'api/me/code/verify', retryAfterSeconds: 3 }
  await s.setValue('code', '123456')
  check(Boolean(await waitFor(() => s.any(/Too many tries .* try again in 3 s\./), 5000)), 'bug',
    'codes: a limited verify lands next to the code field', s.last(/^TM_SHEET error /)?.text || '')
  await shot(s.page, 'flow-14-code-limited')
  await s.setValue('code', '123456')
  check(await s.waitView('menu', 7000), 'bug', 'codes: after the limit, a later code signs in', `view=${s.view()}`)
  await s.closeSheet()
}

async function deleteFlow(s) {
  resetServer(); fixtureMember()
  await openCard(s); await s.waitView('menu')
  await s.tapAction('open_data')
  check(await s.waitView('data'), 'bug', 'delete: Your data opens', `view=${s.view()}`)
  await s.tapAction('view_delete')
  check(await s.waitView('delete'), 'bug', 'delete: Delete my account opens the code confirmation', `view=${s.view()}`)
  const codeReq = requests('api/me/code', 'POST').at(-1)
  let body = null
  try { body = codeReq && JSON.parse(codeReq.body) } catch {}
  check(Boolean(body && body.purpose === 'delete'), 'bug', 'delete: opening the card asks for a delete code', codeReq?.body || 'no request')
  await shot(s.page, 'flow-15-delete-idle')
  if (s.size.touch) check(!(await s.tray()).on, 'bug', 'delete: the card does not open the tray by itself', JSON.stringify(await s.tray()))
  await s.focusField('delete')
  await sleep(220)
  await shot(s.page, 'flow-16-delete-typing')
  if (s.size.touch) check((await s.tray()).numericShown, 'bug', 'delete: the delete code uses the digits-only tray', JSON.stringify(await s.tray()))
  await s.checkInputs('delete: code typing')
  await s.dismissTray()
  await s.setValue('delete', '000000')
  await s.tapAction('submit')
  check(Boolean(await waitFor(() => s.any(/That code doesn't match\./), 5000)), 'bug',
    'delete: a wrong delete code is refused next to the field', s.last(/^TM_SHEET error /)?.text || '')
  await shot(s.page, 'flow-17-delete-wrong')
  await s.setValue('delete', '123456')
  await s.tapAction('submit')
  check(await s.waitView('deleted', 7000), 'bug', 'delete: the right code deletes the account', `view=${s.view()}`)
  const del = requests('api/me/delete', 'POST').at(-1)
  let delBody = null
  try { delBody = del && JSON.parse(del.body) } catch {}
  check(Boolean(delBody && delBody.code === '123456'), 'bug', 'delete: POST /api/me/delete carries only the code', del?.body || 'no request')
  check(member === null, 'bug', 'delete: the fixture account is gone')
  await shot(s.page, 'flow-18-deleted')
  await s.closeSheet()
}

async function uxSuite(s) {
  // Every view idle, and every view with a field while typing, so the owner can look at both states.
  resetServer()
  check(await openWelcome(s), 'bug', 'ux: Keep your museum opens')
  await shot(s.page, 'ux-01-welcome-idle')
  await s.tapAction('begin_create')
  await s.waitView('birthday')
  await shot(s.page, 'ux-02-birthday-idle')
  await s.pickMonth(3); await s.pickYear(2010)
  await s.tapAction('birthday_next')
  await s.waitView('details')
  await shot(s.page, 'ux-03-details-idle')
  const cardIdle = s.card()
  await s.focusField('email'); await sleep(220)
  await shot(s.page, 'ux-04-details-typing')
  if (s.size.touch) {
    const c = s.card()
    // The card is now capped above the tray (the keyboard rule), so its height shrinks; its top,
    // width and x stay put, and it never grows to push its fixed header off screen.
    check(Boolean(c && cardIdle && c.x === cardIdle.x && c.y === cardIdle.y && c.w === cardIdle.w && c.h <= cardIdle.h + 0.5),
      'jank', 'ux: opening the tray caps the account card above it without moving its top', `idle=${JSON.stringify(cardIdle)} typing=${JSON.stringify(c)}`)
  }
  await s.dismissTray()
  await s.setValue('email', EMAIL)
  await s.tapAction('submit'); await s.waitView('code')
  await shot(s.page, 'ux-05-code-idle')
  await s.focusField('code'); await sleep(220)
  await shot(s.page, 'ux-06-code-typing')
  if (s.size.desktop) {
    await s.dismissTray()
    await s.setValue('code', '123 456', { paste: true })
  } else {
    await s.typeOnTray('123456')
  }
  await s.waitView('menu', 7000)
  await shot(s.page, 'ux-07-menu-idle')
  await s.tapAction('open_details'); await s.waitView('account_details')
  await shot(s.page, 'ux-08-your-email-idle')
  await s.tapAction('menu'); await s.waitView('menu')
  await s.tapAction('open_emails'); await s.waitView('emails')
  await shot(s.page, 'ux-09-emails-idle')
  await s.tapAction('menu'); await s.waitView('menu')
  await s.tapAction('view_name'); await s.waitView('name')
  await shot(s.page, 'ux-10-name-idle')
  await s.tapAction('menu'); await s.waitView('menu')
  await s.tapAction('open_data'); await s.waitView('data')
  await shot(s.page, 'ux-11-data-idle')
  await s.tapAction('view_delete'); await s.waitView('delete')
  await shot(s.page, 'ux-12-delete-idle')
  await s.focusField('delete'); await sleep(220)
  await shot(s.page, 'ux-13-delete-typing')
  await s.dismissTray()
  await s.closeSheet()

  // The returning player's email view, then the under-13 guest card.
  resetServer(); fixtureMember()
  await openCard(s)
  await s.waitView('menu')
  await s.tapAction('sign_out'); await s.waitView('signin')
  await shot(s.page, 'ux-14-signin-idle')
  await s.focusField('email'); await sleep(220)
  await shot(s.page, 'ux-15-signin-typing')
  await s.dismissTray()
  await s.closeSheet()
  resetServer()
  await openWelcome(s)
  await s.tapAction('begin_create'); await s.waitView('birthday')
  const today = new Date()
  await s.pickMonth(today.getMonth() + 1)
  await s.pickYear(today.getFullYear() - 13)
  await s.tapAction('birthday_next'); await s.waitView('too_young')
  await shot(s.page, 'ux-16-too-young-idle')
  await s.closeSheet()
}

// ---------------------------------------------------------------------------------------------------
// Driver / summary
// ---------------------------------------------------------------------------------------------------
async function runSize(size) {
  currentSize = size.label
  resetServer()
  const { s, page, ctx, booted } = await newSession(size)
  if (!booted) {
    bad('bug', 'the hooks build boots', 'no TM_HUD screen', await shot(page, 'boot-failed'))
    await ctx.close()
    return
  }
  console.log(`--- ${size.label} ${size.w}x${size.h}@${size.dpr} touch=${size.touch}`)

  if (!SCENARIOS || SCENARIOS.includes('flow')) {
    currentScenario = 'flow'
    try { await signUpFlow(s) } catch (e) { bad('bug', 'create-account flow completes', String(e && e.message || e), await shot(page, 'flow-create-failed')) }
    try { await signInFlow(s) } catch (e) { bad('bug', 'sign-in flow completes', String(e && e.message || e), await shot(page, 'flow-signin-failed')) }
    try { await codeErrorFlow(s) } catch (e) { bad('bug', 'code-error flow completes', String(e && e.message || e), await shot(page, 'flow-code-errors-failed')) }
    try { await deleteFlow(s) } catch (e) { bad('bug', 'delete-by-code flow completes', String(e && e.message || e), await shot(page, 'flow-delete-failed')) }
    await s.checkErrors('flow')
  }

  if (!SCENARIOS || SCENARIOS.includes('ux')) {
    currentScenario = 'ux'
    try { await uxSuite(s) } catch (e) { bad('bug', 'ux capture completes', String(e && e.message || e), await shot(page, 'ux-failed')) }
    await s.checkErrors('ux')
  }

  if ((!SCENARIOS || SCENARIOS.includes('keyboard')) && size.keyboard) {
    currentScenario = 'keyboard'
    try { await keyboardSuite(s) } catch (e) { bad('bug', 'keyboard scenario completes', String(e && e.message || e), await shot(page, 'keyboard-failed')) }
    await s.checkErrors('keyboard')
  }

  await shot(page, 'end')
  await ctx.close()
}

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

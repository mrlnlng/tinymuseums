// ONE real sign-up end to end against the real Next/web API and a throwaway Postgres database.
//
// The hooks bundle is served by the real Next app (DEFOLD_BUNDLE_DIR points at
// apps/visitor-defold/dist/html5-hooks/TinyMuseums), so the page's own /__defold/ base routes
// api/ calls through next.config's rewrite to the real /api routes. No stand-in server here.
//
// Setup used for the run:
//   TEST_DATABASE_URL / DATABASE_URL=postgres://tiny:tiny@localhost:5433/tiny_museum_test_rotate
//   (base migrations from db/migrations, then npm run db:schema)
//   DATABASE_URL=... PUBLIC_BASE_URL=http://127.0.0.1:3011 SESSION_SECRET=... \
//   MAIL_TRANSPORT=console PASSWORD_BREACH_CHECK=off \
//   DEFOLD_BUNDLE_DIR=<this worktree>/dist/html5-hooks/TinyMuseums \
//   next dev -p 3011
//   node scripts/lab-account-real.mjs
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import pg from 'pg'

const app = fileURLToPath(new URL('..', import.meta.url))
const out = process.argv[2] ?? join(app, 'out/lab-account-real')
const base = (process.env.REAL_API ?? 'http://127.0.0.1:3011').replace(/\/+$/, '')
const dbUrl = process.env.DATABASE_URL
mkdirSync(out, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const PASSWORD = 'rotate-strong-pass-2026'
const EMAIL = process.env.REAL_EMAIL ?? `rotate-real-${Date.now()}@example.test`

let passed = true
const check = (ok, what, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? ` — ${detail}` : ''}`)
  if (!ok) passed = false
}

const browser = await chromium.launch({
  channel: 'chromium',
  args: process.env.TM_GPU
    ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit']
    : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const ctx = await browser.newContext({
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  reducedMotion: 'no-preference',
})
await ctx.addInitScript(() => {
  try { sessionStorage.setItem('tiny-museum:swipe-hint', '1') } catch {}
  try { localStorage.setItem('tm.account.nudge', '1') } catch {}
})
const page = await ctx.newPage()
const lines = []
const errors = []
page.on('console', (m) => {
  const text = m.text().trim()
  lines.push(text)
  if (/^ERROR:SCRIPT|^ERROR:GUI|Lua Error|stack traceback|attempt to (index|call|compare|perform)/.test(text)) errors.push(text)
})
page.on('pageerror', (e) => errors.push(String(e)))

const lastMatch = (re) => { for (let i = lines.length - 1; i >= 0; i--) if (re.test(lines[i])) return re.exec(lines[i]); return null }
const waitFor = async (fn, ms = 8000, every = 100) => {
  const end = Date.now() + ms
  while (Date.now() < end) { const v = await fn(); if (v) return v; await sleep(every) }
  return null
}
const view = () => { const m = lastMatch(/^TM_SHEET account (\S+) card=/); return m && m[1] }
const block = () => {
  let at = -1
  for (let i = lines.length - 1; i >= 0; i--) if (/^TM_SHEET account \S+ card=/.test(lines[i])) { at = i; break }
  return at < 0 ? [] : lines.slice(at)
}
const stop = (action) => {
  for (const line of block()) {
    const m = /^TM_SHEET stop \S+ (\S+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(line)
    if (m && m[1] === action) return { x: +m[2], y: +m[3], w: +m[4], h: +m[5] }
  }
  return null
}
const yearWheel = () => { const m = lastMatch(/^TM_SHEET yearwheel (\S+) (\S+) (\S+) (\S+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/); return m && { first: +m[1], last: +m[2], x: +m[5], y: +m[6], w: +m[7], h: +m[8] } }
const card = () => { const m = lastMatch(/^TM_SHEET account \S+ card=([\d.]+),([\d.]+),([\d.]+),([\d.]+)/); return m && { x: +m[1], y: +m[2], w: +m[3], h: +m[4] } }

async function info() {
  return page.evaluate(() => {
    const c = document.getElementById('canvas'), r = c.getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height, st: window.__tmScreen ? { ...window.__tmScreen } : null }
  })
}
function stage(i) {
  const st = i.st || {}
  if (!st.sideways) return { W: i.w, H: i.h }
  const s = Math.max(0.45, (st.windowH || i.h) / 600)
  const pw = (st.windowW || i.w) / s, ph = (st.windowH || i.h) / s
  return { W: Math.max(Math.min(430, pw - 24, (ph - 24) * 9 / 16), Math.min(pw - 24, (ph - 24) * 16 / 9)), H: ph - 24 }
}
function toPage(i, r) { const { W, H } = stage(i); return { x: i.x + r.x * i.w / W, y: i.y + r.y * i.h / H, w: r.w * i.w / W, h: r.h * i.h / H } }
async function tray() {
  return page.evaluate(() => {
    const t = document.getElementById('tm-kb')
    const send = t && [...t.querySelectorAll('[data-k="send"]')].map((k) => k.textContent)
    return { on: Boolean(t && t.classList.contains('tm-on')), send: send && send[0] || '', active: (document.activeElement || {}).id || '' }
  })
}
async function tapPoint(x, y) { await page.touchscreen.tap(x, y); await page.waitForTimeout(200) }
async function tapStage(r) {
  const i = await info(); const p = toPage(i, r)
  await tapPoint(p.x + p.w / 2, p.y + p.h / 2)
}
async function drag(dy) {
  const c = card()
  if (!c) return
  const i = await info()
  const p = toPage(i, { x: c.x + 8, y: c.y + c.h / 2, w: 1, h: 1 })
  await page.mouse.move(p.x, p.y)
  await page.mouse.down()
  await page.waitForTimeout(50)
  await page.mouse.move(p.x, p.y + dy, { steps: 8 })
  await page.mouse.up()
  await page.waitForTimeout(200)
}
async function ensure(action) {
  let r = stop(action)
  for (let i = 0; r && i < 14; i++) {
    const c = card()
    if (!c || (r.y >= c.y && r.y + r.h <= c.y + c.h)) return r
    await drag(r.y + r.h > c.y + c.h ? -90 : 90)
    r = stop(action)
  }
  return r
}
async function tapAction(action) {
  const r = await ensure(action)
  if (!r) throw new Error(`no stop for ${action} (view=${view()})`)
  await tapStage(r)
}
async function setValue(name, text) {
  const sel = `#tm-sheet-${name}`
  const loc = page.locator(sel).first()
  if (!(await loc.count())) throw new Error(`no input ${name}`)
  await loc.fill(text, { force: true, timeout: 4000 })
  await page.waitForTimeout(150)
}
async function submit() {
  const t = await tray()
  if (t.on) {
    const send = page.locator('#tm-kb [data-k="send"]:visible').first()
    let guard = 0
    while (guard++ < 6) {
      const now = await tray()
      if (!now.on) break
      await send.click({ force: true, timeout: 2500 }).catch(() => {})
      await page.waitForTimeout(140)
      if (now.send !== 'Next') break
    }
    return
  }
  await tapAction('submit')
}
async function pickMonth(n) { await tapAction('month_' + n) }
async function values() {
  return page.evaluate(() => {
    const out = {}
    for (const e of document.querySelectorAll('[id^="tm-sheet-"]')) {
      if (e.tagName !== 'INPUT' && e.tagName !== 'TEXTAREA') continue
      if (getComputedStyle(e).display === 'none') continue
      out[e.id.replace(/^tm-sheet-/, '')] = e.value
    }
    return out
  })
}
async function pickYear(year) {
  for (let i = 0; i < 25; i++) {
    const w = yearWheel()
    if (year >= w.first && year <= w.last) { await tapAction('year_' + year); return true }
    const i2 = await info(); const p = toPage(i2, w)
    const cx = p.x + p.w / 2, cy = p.y + p.h / 2
    await page.mouse.move(cx, cy); await page.mouse.down()
    await page.mouse.move(cx, cy + (year < w.first ? 34 : -34), { steps: 4 }); await page.mouse.up()
    await page.waitForTimeout(150)
  }
  return false
}

console.log(`REAL ${base} db=${dbUrl ? new URL(dbUrl).pathname.slice(1) : '(not set)'} email=${EMAIL}`)
await page.goto(`${base}/?nodebug=1`, { waitUntil: 'domcontentloaded', timeout: 180000 })
const booted = await waitFor(() => lines.some((l) => /^TM_HUD screen /.test(l)), 120000, 250)
check(Boolean(booted), 'the real game page boots from the Next bundle', booted ? '' : 'no TM_HUD screen')
await sleep(1200)

await page.evaluate(() => { window.__tmHud = 'account' })
check(Boolean(await waitFor(() => view(), 15000)), 'the account card opens against the real /api/me', `view=${view()}`)
check(await waitFor(() => view() === 'welcome', 10000), 'the card shows Keep your museum', `view=${view()}`)
await page.screenshot({ path: `${out}/01-welcome.png` })

await tapAction('begin_create')
check(await waitFor(() => view() === 'birthday', 8000), 'Make an account reaches Step 1', `view=${view()}`)
await pickMonth(6)
check(await pickYear(2010), 'the year wheel picks 2010')
await page.screenshot({ path: `${out}/02b-birthday.png` })
await tapAction('birthday_next')
await page.waitForTimeout(600)
check(await waitFor(() => view() === 'details', 8000), 'Next reaches Your email & password', `view=${view()}`)
await setValue('email', EMAIL)
await setValue('password', PASSWORD)
const typed = await values()
check(typed.email === EMAIL && typed.password === PASSWORD, 'the real form carries the typed email and password', JSON.stringify(typed))
await page.screenshot({ path: `${out}/02-details.png` })
// The bug this lab exists for: turn the phone upright mid sign-up. The card, step and typed values
// must stay; the tray closes; nothing under the turn card is interactive; turning back restores it.
const turnMark = lines.length
await page.setViewportSize({ width: 390, height: 844 })
check(Boolean(await waitFor(() => /^TM_TURN on/.test(lines[lines.length - 1] || '') || lines.slice(turnMark).some((l) => /^TM_TURN on/.test(l)), 6000)), 'the real page shows the turn card upright')
check(Boolean(await waitFor(() => page.evaluate(() => document.documentElement.classList.contains('tm-turn-block')), 4000)), 'the real page sets the turn guard')
check(view() === 'details', 'the details step survives the real turn', `view=${view()}`)
const uprightValues = await values()
check(uprightValues.email === EMAIL && uprightValues.password === PASSWORD, 'typed values survive the real turn', JSON.stringify(uprightValues))
const uprightInputs = await page.evaluate(() => [...document.querySelectorAll('[id^="tm-sheet-"]')].filter((e) => (e.tagName === 'INPUT' || e.tagName === 'TEXTAREA') && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).pointerEvents !== 'none').length)
check(uprightInputs === 0, 'no page input is interactive under the real turn card', String(uprightInputs))
await page.screenshot({ path: `${out}/02b-upright.png` })
await page.setViewportSize({ width: 844, height: 390 })
await waitFor(() => page.evaluate(() => !document.documentElement.classList.contains('tm-turn-block')), 5000)
await sleep(600)
check(view() === 'details', 'turning back restores the details step', `view=${view()}`)
const backValues = await values()
check(backValues.email === EMAIL && backValues.password === PASSWORD, 'turning back restores the typed values', JSON.stringify(backValues))
const backTray = await tray()
check(!backTray.on && !backTray.active.startsWith('tm-sheet-'), 'turning back closes the real keyboard tray cleanly', JSON.stringify(backTray))
await page.screenshot({ path: `${out}/02c-rotated-back.png` })
const signUpAt = Date.now()
await submit()
const landed = await waitFor(() => view() === 'check_mail', 20000, 150)
check(Boolean(landed), 'Create my account reaches Check your mail', `view=${view()}`)
await page.screenshot({ path: `${out}/03-check-mail.png` })

const me = await page.evaluate(async () => (await fetch('/api/me')).json())
check(me?.member?.email === EMAIL.toLowerCase(), 'the real session /api/me names the new member', JSON.stringify(me?.member || me))
check(me?.member?.emailVerified === false, 'the new account is unverified', String(me?.member?.emailVerified))
check(!errors.length, 'no Lua/script errors during the real sign-up', errors.slice(0, 2).join(' | '))

let dbRow = null
if (dbUrl) {
  const client = new pg.Client({ connectionString: dbUrl })
  await client.connect()
  const q = await client.query(
    'select email, email_verified_at, adult_confirmed_at from members where email = $1',
    [EMAIL.toLowerCase()],
  )
  dbRow = q.rows[0] ?? null
  await client.end()
  check(Boolean(dbRow), 'the throwaway database holds the member row', JSON.stringify(dbRow))
  check(dbRow?.email_verified_at === null, 'the database row is unverified (mail sent, not clicked)', String(dbRow?.email_verified_at))
}
check(Date.now() - signUpAt < 25000, 'the real sign-up finished in one flow', `${Date.now() - signUpAt} ms`)

console.log(`RESULT ${passed ? 'PASS' : 'FAIL'} screenshots ${out}`)
await browser.close()
process.exit(passed ? 0 : 1)

// The redesigned in-game account flow (docs/account-ui-redesign.md) in the hooks build, against a
// stand-in API: every game screen at 390x844, 360x640, 844x390, 768x1024 and 1366x768, with
// screenshots and the API calls the form still makes.
// Usage: node scripts/lab-account-ui.mjs [dist/html5-hooks-account-ui/TinyMuseums] [out/lab-account-ui]
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { mkdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks-account-ui/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-account-ui')
mkdirSync(out, { recursive: true })
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css', '.ogg': 'audio/ogg' }
const PASSWORD = 'good-password-1'
const EMAIL = 'grown@example.test'
let member = null
let signedOut = false
let resendCalls = 0
const seen = []
const forgot = []

const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  let body = ''
  for await (const chunk of req) body += chunk
  const send = (status, value) => value === undefined ? res.writeHead(status).end()
    : res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value))
  if (path.startsWith('/api/')) {
    seen.push({ method: req.method, path, body, member: req.headers['x-tm-member'] ?? null })
    const input = body ? JSON.parse(body) : {}
    if (path === '/api/me') return send(200, { member: signedOut ? null : member })
    if (path === '/api/me/sign-up') {
      if (input.adult !== true) return send(400, { error: 'age' })
      if (input.password === 'password') return send(400, { error: 'weak_password' })
      if (input.email === 'taken@example.test') return send(400, { error: 'email_taken' })
      member = { id: '11111111-2222-4333-8444-555555555555', email: input.email, emailVerified: false, news: input.news === true, memberSince: '2026-12-08' }
      signedOut = false
      return send(200, { member })
    }
    if (path === '/api/me/sign-in') {
      if (!member || input.email !== member.email || input.password !== PASSWORD) return send(400, { error: 'bad_credentials' })
      signedOut = false
      return send(200, { member })
    }
    if (path === '/api/me/sign-out') { signedOut = true; return send(204) }
    if (path === '/api/me/password/forgot') { forgot.push(input.email); return send(202) }
    if (path === '/api/me/verify/resend') {
      if (member?.emailVerified) return send(409, { error: 'verified' })
      resendCalls += 1
      if (resendCalls === 1) return send(429, { error: 'rate_limited' })
      return send(204)
    }
    if (path === '/api/me/news') {
      if (!member || (input.on === true && !member.emailVerified)) return send(409, { error: 'unverified' })
      member.news = input.on === true
      return send(200, { news: member.news })
    }
    if (path === '/api/me/email') {
      if (!member || input.password !== PASSWORD) return send(400, { error: 'bad_credentials' })
      if (input.email === 'taken@example.test') return send(409, { error: 'email_taken' })
      return send(202)
    }
    if (path === '/api/me/password') {
      if (!member || input.current !== PASSWORD) return send(400, { error: 'bad_credentials' })
      if (input.next === 'password') return send(400, { error: 'weak_password' })
      return send(204)
    }
    if (path === '/api/me/delete') {
      if (!member || input.password !== PASSWORD) return send(400, { error: 'bad_credentials' })
      member = null
      return send(204)
    }
    if (path === '/api/me/export') return send(200, { member: { id: 'm', email: EMAIL } })
    if (path === '/api/me/name') {
      if (req.method === 'PUT' && input.name) return send(200, { name: input.name, chosen: true })
      return send(200, { name: 'Mossy Duckling', chosen: false })
    }
    if (path === '/api/wallet') return send(200, { balance: 7, items: {}, bait: {}, today: { coin: 0, games: 0, note: 0 } })
    if (path === '/api/rooms/home') return send(401, { error: 'unauthorized' })
    return send(404, { error: 'not_found' })
  }
  if (path === '/privacy' || path === '/terms') {
    return res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><title>${path.slice(1)}</title><h1>${path.slice(1)}</h1>`)
  }
  const file = normalize(join(root, path === '/' ? 'index.html' : path))
  if (!file.startsWith(root)) return send(403)
  let data
  try { data = await readFile(file) } catch { return send(404) }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(data)
})
await new Promise((done) => server.listen(0, '127.0.0.1', done))
const url = `http://127.0.0.1:${server.address().port}/`
const browser = await chromium.launch()

let passed = true
function check(ok, line) { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); passed = ok && passed }
const frames = (n, page) => page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function run(name, width, height, dpr) {
  member = null
  signedOut = false
  resendCalls = 0
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr })
  const sheets = []
  const screens = []
  const hud = []
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    const text = m.text().trim()
    if (text.startsWith('TM_HUD screen')) screens.push(text)
    else if (text.startsWith('TM_HUD panel')) hud.push(text)
    else if (text.startsWith('TM_SHEET') || text.startsWith('TM_FONT') || text.startsWith('TM_NUDGE') || text.startsWith('TM_EXPORT')) sheets.push(text)
    else if (/^ERROR:SCRIPT|ERROR:GUI/.test(text)) errors.push(text)
  })
  await page.goto(url)
  await page.waitForTimeout(3500)
  {
    const start = Date.now()
    let sig = null, at = start
    while (Date.now() - start < 30000) {
      const s = screens[screens.length - 1]
      if (s && s !== sig) { sig = s; at = Date.now() }
      else if (s && Date.now() - at >= 2000) break
      await page.waitForTimeout(250)
    }
  }
  await page.evaluate(() => {
    window.__tmLinks = []
    window.open = (href, target) => { window.__tmLinks.push([href, target]); return null }
  })
  // The first-visit swipe hint sits over the top of the stage for 4.5 s; let it go before shooting.
  await page.waitForTimeout(5000)
  const canvas = await page.evaluate(() => {
    const r = document.getElementById('canvas').getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height }
  })
  const last = () => sheets.findLast((l) => /^TM_SHEET account .* card=/.test(l)) ?? ''
  const bodyBox = () => {
    let b = null
    for (const line of block()) {
      const m = /^TM_SHEET body ([\d.]+) ([\d.]+)/.exec(line)
      if (m) b = { top: +m[1], bottom: +m[2] }
    }
    return b
  }
  const fieldBox = (name) => {
    let f = null
    for (const line of block()) {
      const m = /^TM_SHEET field (\S+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(line)
      if (m && m[1] === name) f = { x: +m[2], y: +m[3], w: +m[4], h: +m[5] }
    }
    return f
  }
  const card = () => {
    const m = /card=([\d.]+),([\d.]+),([\d.]+),([\d.]+)/.exec(last())
    return m && { x: +m[1], y: +m[2], w: +m[3], h: +m[4] }
  }
  const block = () => {
    let at = -1
    for (let i = sheets.length - 1; i >= 0; i--) if (/^TM_SHEET account .* card=/.test(sheets[i])) { at = i; break }
    return at < 0 ? [] : sheets.slice(at)
  }
  const stop = (action) => {
    let found = null
    for (const line of block()) {
      const m = /^TM_SHEET stop \S+ (\S+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(line)
      if (m && m[1] === action) found = { x: +m[2], y: +m[3], w: +m[4], h: +m[5] }
    }
    return found
  }
  const lastSince = (mark, re) => {
    for (let i = sheets.length - 1; i >= mark; i--) if (re.test(sheets[i])) return sheets[i]
    return null
  }
  const waitFor = async (fn, ms = 6000) => {
    const end = Date.now() + ms
    while (Date.now() < end) { const v = fn(); if (v) return v; await sleep(80) }
    return null
  }
  const waitSince = (mark, re, ms = 6000) => waitFor(() => lastSince(mark, re), ms)
  const waitScreen = (view, ms = 8000) => waitFor(() => new RegExp(`^TM_SHEET account ${view} card=`).test(last()), ms)
  let tapMark = 0
  const shot = async (suffix) => { await page.waitForTimeout(250); await page.screenshot({ path: `${out}/${name}-${suffix}.png` }) }
  async function tapPoint(x, y) {
    await page.mouse.move(x + canvas.x, y + canvas.y); await page.mouse.down(); await page.waitForTimeout(80)
    await frames(2, page); await page.mouse.up(); await frames(2, page); await page.waitForTimeout(250)
  }
  async function drag(dy) {
    const c = card()
    if (!c) return
    const x = c.x + 6 + canvas.x, y = c.y + c.h / 2 + canvas.y
    await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(60)
    await page.mouse.move(x, y + dy, { steps: 8 }); await frames(2, page)
    await page.mouse.up(); await page.waitForTimeout(300)
  }
  async function ensure(action) {
    let r = stop(action)
    for (let i = 0; r && i < 12; i++) {
      const c = card()
      if (!c || (r.y >= c.y && r.y + r.h <= c.y + c.h)) return r
      await drag(r.y + r.h > c.y + c.h ? -90 : 90)
      r = stop(action)
    }
    return r
  }
  const yearWheel = () => {
    let w = null
    for (const line of sheets) {
      const m = /^TM_SHEET yearwheel (\S+) (\S+) (\S+) (\S+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(line)
      if (m) w = { first: +m[1], last: +m[2], selected: +m[3], top: +m[4], x: +m[5], y: +m[6], w: +m[7], h: +m[8] }
    }
    return w
  }
  async function pickMonth(n) { await tapAction('month_' + n) }
  async function pickYear(year) {
    // On a short phone the wheel starts below the card's visible body: scroll the card down to it
    // first, or the drag would start on the scrim (and close the card).
    const w0 = yearWheel()
    if (w0) await ensure('year_' + w0.first)
    for (let i = 0; i < 20; i++) {
      const w = yearWheel()
      if (!w) throw new Error(`${name}: no year wheel probe`)
      if (year >= w.first && year <= w.last) return tapAction('year_' + year)
      // Start the drag on the wheel's first visible row: its centre can sit below the card on a short
      // phone, where the drag would land on the scrim and close the card.
      const x = w.x + w.w / 2 + canvas.x, y = w.y + 10 + canvas.y
      const dy = year < w.first ? 34 : -34
      await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(60)
      await page.mouse.move(x, y + dy, { steps: 4 }); await frames(2, page)
      await page.mouse.up(); await page.waitForTimeout(200)
    }
    throw new Error(`${name}: the year wheel never reached ${year}`)
  }
  async function tapAction(action) {
    const r = await ensure(action)
    if (!r) throw new Error(`${name}: no stop for ${action}`)
    tapMark = sheets.length
    await tapPoint(r.x + r.w / 2, r.y + r.h / 2)
    return tapMark
  }
  async function ensureField(name) {
    let r = fieldBox(name)
    for (let i = 0; r && i < 12; i++) {
      const b = bodyBox()
      if (!b || (r.y >= b.top + 2 && r.y + r.h <= b.bottom - 2)) return r
      await drag(r.y + r.h > b.bottom - 2 ? -90 : 90)
      r = fieldBox(name)
    }
    return r
  }
  async function fill(field, text) {
    await ensureField(field)
    const sel = `#tm-sheet-${field}`
    await page.waitForSelector(sel, { timeout: 4000 })
    await page.fill(sel, text)
    await page.waitForTimeout(200)
  }
  async function open(kind) {
    await page.evaluate((k) => { window.__tmHud = k }, kind)
    const v = await waitFor(() => /^TM_SHEET account \S+ card=/.test(last()))
    if (!v) throw new Error(`${name}: account sheet did not open for ${kind}`)
    await page.waitForTimeout(300)
  }
  async function close() {
    const mark = await tapAction('close')
    const closed = await waitSince(mark, /^TM_SHEET close$/, 5000)
    check(Boolean(closed), `${name}: the card closes`)
    await page.waitForTimeout(300)
  }
  function checkCard(where) {
    const c = card()
    check(Boolean(c && c.x >= 0 && c.y >= 0 && c.x + c.w <= width + 0.6 && c.y + c.h <= height + 0.6),
      `${name} ${where}: the card fits the viewport (${c ? `${c.x},${c.y} ${c.w}x${c.h}` : 'none'})`)
    const w = /^TM_SHEET account \S+ card=[\d.]+,([\d.]+),([\d.]+)/.exec(last())
    if (c && w) check(Math.abs(+w[2] - (width >= 600 ? 400 : Math.min(342, width - 48))) < 0.6,
      `${name} ${where}: the card has the spec's width`)
  }
  function checkFonts(where) {
    check(sheets.includes('TM_FONT account.title ui'), `${name} ${where}: the title is Inspiratiq`)
    check(sheets.includes('TM_FONT account.body body'), `${name} ${where}: the body is Sniglet`)
  }

  try {
    // 1. Keep your museum, from the account menu (no nudge sentence).
    await open('account')
    await waitScreen('welcome')
    check(Boolean(await waitFor(() => sheets.some((l) => l.startsWith('TM_SHEET note Make an account so')))), `${name}: the menu welcome drops the nudge sentence`)
    checkFonts('welcome')
    checkCard('welcome')
    await shot('01-welcome')
    await close()

    // 1b. The once-per-device nudge, with its first sentence.
    await open('account-nudge')
    await waitScreen('welcome')
    check(Boolean(await waitFor(() => sheets.some((l) => l.startsWith("TM_SHEET note You've made something lovely.")))), `${name}: the nudge keeps its first sentence`)
    await shot('01b-nudge')
    await close()

    // 7. Welcome back, and its wrong-password state.
    await open('account')
    await waitScreen('welcome')
    await tapAction('sign_in')
    check(Boolean(await waitScreen('signin')), `${name}: I already have one opens Welcome back`)
    checkCard('signin')
    await shot('07-signin')
    await fill('email', 'returning@example.test')
    await fill('password', 'wrong-password')
    tapMark = sheets.length
    await tapAction('submit')
    check(Boolean(await waitSince(tapMark, /^TM_SHEET error That email and password don't match\./)), `${name}: wrong details mark the password`)
    await shot('07-signin-error')

    // 8. Forgot your password, then 9. Check your mail (reset).
    await tapAction('view_forgot')
    check(Boolean(await waitScreen('forgot')), `${name}: Forgot password opens its card`)
    await shot('08-forgot')
    await fill('email', 'returning@example.test')
    tapMark = sheets.length
    await tapAction('submit')
    check(Boolean(await waitScreen('forgot_sent')), `${name}: the reset request opens Check your mail`)
    check(forgot.at(-1) === 'returning@example.test', `${name}: POST /api/me/password/forgot carries the email`)
    await shot('09-forgot-sent')
    await tapAction('sign_in')
    check(Boolean(await waitScreen('signin')), `${name}: Back to sign in returns to Welcome back`)

    // 2. Birthday, then 2b. Explore as a guest for an under-13 year.
    await tapAction('switch_mode')
    check(Boolean(await waitScreen('welcome')), `${name}: New here? returns to Keep your museum`)
    await tapAction('begin_create')
    check(Boolean(await waitScreen('birthday')), `${name}: Make an account opens Step 1`)
    checkCard('birthday')
    await shot('02-birthday')
    await pickMonth(1)
    await pickYear(new Date().getFullYear() - 5)
    await tapAction('birthday_next')
    check(Boolean(await waitScreen('too_young')), `${name}: an under-13 birthday shows Explore as a guest`)
    check(!sheets.includes('TM_SHEET error Choose your birth month and year.'), `${name}: a filled birthday needs no error`)
    await shot('02b-too-young')
    await close()

    // 3. Your email & password, then 4. Check your mail after signing up.
    await open('account')
    await waitScreen('welcome')
    await tapAction('begin_create')
    await waitScreen('birthday')
    await pickMonth(3)
    await pickYear(2010)
    await tapAction('birthday_next')
    check(Boolean(await waitScreen('details')), `${name}: an adult birthday opens Step 2`)
    checkFonts('details')
    check(Boolean(await waitFor(() => sheets.some((l) => l === 'TM_SHEET check off'))), `${name}: museum news starts unticked`)
    await tapAction('toggle_news_opt_in')
    check(Boolean(await waitSince(tapMark, /^TM_SHEET check on/)), `${name}: the news box ticks`)
    await fill('email', EMAIL)
    await fill('password', PASSWORD)
    await shot('03-details-filled')
    await tapAction('terms')
    await tapAction('privacy')
    const links = await page.evaluate(() => window.__tmLinks)
    check(links.length >= 2 && links.every(([href, target]) => target === '_blank' && /\/(privacy|terms)$/.test(href)),
      `${name}: Terms and Privacy Policy open in a new tab: ${JSON.stringify(links)}`)
    tapMark = sheets.length
    await tapAction('submit')
    check(Boolean(await waitScreen('check_mail')), `${name}: an adult account is made and Check your mail opens`)
    const signUp = seen.findLast((r) => r.path === '/api/me/sign-up')
    const sent = signUp && JSON.parse(signUp.body)
    check(sent && sent.adult === true && sent.news === true && !('month' in sent) && !('year' in sent) && !('birth' in sent),
      `${name}: sign-up sends adult: true and news, never the birth date: ${signUp?.body}`)
    await shot('04-check-mail')

    // Send it again: 429, then 204 and the link disabled for 30 s.
    tapMark = sheets.length
    await tapAction('resend')
    check(Boolean(await waitSince(tapMark, /^TM_SHEET error Try again in a bit\./)), `${name}: a 429 says to try again in a bit`)
    await shot('04-check-mail-429')
    tapMark = sheets.length
    await tapAction('resend')
    check(Boolean(await waitSince(tapMark, /^TM_SHEET note Sent! Give it a minute\./)), `${name}: a 204 says the mail is on its way`)
    check(!stop('resend'), `${name}: the resend link is disabled for 30 s`)
    await shot('04-check-mail-sent')
    await close()

    // 12. Your account, unverified.
    await open('account')
    check(Boolean(await waitScreen('menu')), `${name}: an unverified member opens Your account`)
    check(Boolean(await waitFor(() => sheets.some((l) => /^TM_SHEET pass .* unconfirmed/.test(l)))), `${name}: the pass shows an unconfirmed email`)
    checkCard('menu')
    await shot('12-menu-unverified')

    // 14. Emails from us, switching on unverified.
    await tapAction('open_emails')
    check(Boolean(await waitScreen('emails')), `${name}: Emails from us opens`)
    await shot('14-emails')
    if (/ on$/.test(lastSince(0, /^TM_SHEET row toggle_news/) ?? '')) {
      tapMark = sheets.length
      await tapAction('toggle_news')
      await waitSince(tapMark, /^TM_SHEET row toggle_news off/)
    }
    tapMark = sheets.length
    await tapAction('toggle_news')
    check(Boolean(await waitSince(tapMark, /^TM_SHEET error Confirm your email first\./)), `${name}: switching news on unverified asks to confirm first`)
    await shot('14-emails-unverified')
    await tapAction('menu')
    await waitScreen('menu')

    // 13. Email & password, its inline forms and their errors.
    await tapAction('open_details')
    check(Boolean(await waitScreen('account_details')), `${name}: Email & password opens`)
    await shot('13-account-details')
    await tapAction('change_email')
    check(Boolean(await waitFor(() => stop('submit'))), `${name}: Change email opens its inline form`)
    await shot('13-email-form')
    await fill('new_email', 'taken@example.test')
    await fill('email_password', PASSWORD)
    tapMark = sheets.length
    await tapAction('submit')
    check(Boolean(await waitSince(tapMark, /^TM_SHEET error That email already has an account\./)), `${name}: a taken new email gets its inline line`)
    await shot('13-email-taken')
    await fill('new_email', 'changed@example.test')
    tapMark = sheets.length
    await tapAction('submit')
    check(Boolean(await waitSince(tapMark, /^TM_SHEET note Check your new inbox\./)), `${name}: change email says check the new inbox`)
    check(seen.some((r) => r.path === '/api/me/email' && JSON.parse(r.body).email === 'changed@example.test'), `${name}: POST /api/me/email carries the new address`)
    await shot('13-email-sent')
    await tapAction('change_password')
    check(Boolean(await waitFor(() => stop('submit'))), `${name}: Change password opens its inline form`)
    await fill('current', PASSWORD)
    await fill('next', 'password')
    tapMark = sheets.length
    await tapAction('submit')
    check(Boolean(await waitSince(tapMark, /^TM_SHEET error That password is too common\./)), `${name}: weak_password has its own line`)
    await shot('13-password-weak')
    await tapAction('cancel_form')
    await tapAction('menu')
    await waitScreen('menu')

    // 409 resend after the server confirms the address refreshes the pass.
    member.emailVerified = true
    tapMark = sheets.length
    await tapAction('resend')
    check(Boolean(await waitFor(() => /^TM_SHEET account menu/.test(last()) && /confirmed/.test(sheets.findLast((l) => l.startsWith('TM_SHEET pass ')) ?? ''), 6000)), `${name}: a 409 resend refreshes the pass`)
    await shot('12-menu-verified')

    // Sign out and back in again.
    await tapAction('sign_out')
    check(Boolean(await waitScreen('signin')), `${name}: Sign out returns to Welcome back`)
    await fill('email', EMAIL)
    await fill('password', PASSWORD)
    tapMark = sheets.length
    await tapAction('submit')
    check(Boolean(await waitScreen('menu')), `${name}: signing in opens Your account`)

    // 14 again, now on: the switch writes PUT /api/me/news.
    await tapAction('open_emails')
    await waitScreen('emails')
    tapMark = sheets.length
    await tapAction('toggle_news')
    check(Boolean(await waitFor(() => /^TM_SHEET row toggle_news on/.test(lastSince(tapMark, /^TM_SHEET row toggle_news/) ?? ''))), `${name}: news turns on once the email is confirmed`)
    check(seen.some((r) => r.path === '/api/me/news' && JSON.parse(r.body).on === true), `${name}: PUT /api/me/news carries {on:true}`)
    await shot('14-emails-on')
    await tapAction('menu')
    await waitScreen('menu')

    // 15. Your data, then 16. Delete your account? and 17. Your account is deleted.
    await tapAction('open_data')
    check(Boolean(await waitScreen('data')), `${name}: Your data opens`)
    checkCard('data')
    await shot('15-data')
    tapMark = sheets.length
    await tapAction('export')
    check(Boolean(await waitSince(tapMark, /^TM_EXPORT saved/)), `${name}: Download my data reads GET /api/me/export`)
    await tapAction('view_delete')
    check(Boolean(await waitScreen('delete')), `${name}: Delete my account opens the confirmation`)
    await shot('16-delete')
    await fill('delete', 'not-my-password')
    tapMark = sheets.length
    await tapAction('submit')
    check(Boolean(await waitSince(tapMark, /^TM_SHEET error That password doesn't match\./)), `${name}: a wrong delete password is refused`)
    await shot('16-delete-error')
    await fill('delete', PASSWORD)
    tapMark = sheets.length
    await tapAction('submit')
    check(Boolean(await waitScreen('deleted', 8000)), `${name}: the right password deletes the account`)
    check(member === null, `${name}: the fixture account was deleted`)
    await shot('17-deleted')
    await close()

    // The gear sheet's new Walk alone row (moved out of the account card).
    await page.evaluate(() => { window.__tmHud = 'settings' })
    check(Boolean(await waitFor(() => hud.includes('TM_HUD panel opened'), 5000)), `${name}: the settings panel opens`)
    await page.waitForTimeout(300)
    await shot('18-settings-walk-alone')

    check(errors.length === 0, `${name}: no script errors${errors.length ? ': ' + errors.join(' | ') : ''}`)
  } catch (err) {
    check(false, `${name}: lab failed (${err && err.stack ? err.stack.split('\n')[0] : err})`)
    console.log(String(err && err.stack ? err.stack : err))
    console.log('SHEETS ' + sheets.slice(-50).join('\nSHEETS '))
    console.log('ERRORS ' + errors.join(' | '))
    await page.screenshot({ path: `${out}/${name}-FAILED.png` }).catch(() => {})
  } finally {
    await page.close()
  }
}

for (const [name, width, height, dpr] of [
  ['390x844', 390, 844, 3],
  ['360x640', 360, 640, 2],
  ['844x390', 844, 390, 2],
  ['768x1024', 768, 1024, 2],
  ['1366x768', 1366, 768, 1],
]) {
  if (!process.env.LAB_SIZE || process.env.LAB_SIZE === name) await run(name, width, height, dpr)
}

await browser.close()
server.close()
console.log(passed ? `ok: screenshots in ${out}` : 'FAILED')
process.exit(passed ? 0 : 1)

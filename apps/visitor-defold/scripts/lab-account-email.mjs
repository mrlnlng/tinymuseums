// The account card's email account screens (docs/email-accounts-plan.md API contract) in the web
// build, against a stand-in API (no server, no database): the age gate, Forgot password, sign-up with
// news consent and legal links, verification, the news toggle, email change, weak passwords and
// deletion. Screenshots at 1366x768, 844x390 and 390x844. Probes are test-only (Session.hooks), so the
// default bundle is the hooks build.
// Usage: node scripts/lab-account-email.mjs [dist/html5-hooks/TinyMuseums] [out/lab-account-email]
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { mkdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks-account/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-account-email')
mkdirSync(out, { recursive: true })
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' }
const ID = '11111111-2222-4333-8444-555555555555'
const EMAIL = 'grown@example.test'
const PASSWORD = 'good-password-1'
let member = null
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
    if (path === '/api/me') return send(200, { member })
    if (path === '/api/me/sign-up') {
      if (input.adult !== true) return send(400, { error: 'age' })
      if (input.password === 'password') return send(400, { error: 'weak_password' })
      if (input.email === 'taken@example.test') return send(400, { error: 'email_taken' })
      member = { id: ID, email: input.email, emailVerified: false, news: input.news === true }
      return send(200, member)
    }
    if (path === '/api/me/sign-in') {
      if (!member || input.email !== member.email || input.password !== PASSWORD) return send(400, { error: 'bad_credentials' })
      return send(200, member)
    }
    if (path === '/api/me/password/forgot') { forgot.push(input.email); return send(202) }
    if (path === '/api/me/verify/resend') {
      if (member?.emailVerified) return send(409, { error: 'verified' })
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
    if (path === '/api/me/export') return send(200, { member: { id: ID, email: EMAIL } })
    if (path === '/api/me/name') return send(200, { name: 'Mossy Duckling', chosen: false })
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
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr })
  const sheets = []
  const screens = []
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    const text = m.text().trim()
    if (text.startsWith('TM_HUD screen')) screens.push(text)
    else if (text.startsWith('TM_SHEET')) sheets.push(text)
    else if (/^ERROR:SCRIPT|ERROR:GUI/.test(text)) errors.push(text)
  })
  await page.goto(url)
  await page.waitForTimeout(4000)
  {
    // The quality governor steps the canvas backing / DPR for a few seconds after start: wait until
    // the HUD's screen signature has been unchanged for 2 s.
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
  // The sheet's probes are CSS px from the stage's top-left; the canvas can sit inset in the page
  // (a computer's 1366x768 viewport leaves a margin), so page taps add its page offset.
  const canvas = await page.evaluate(() => {
    const r = document.getElementById('canvas').getBoundingClientRect()
    return { x: r.x, y: r.y }
  })
  const block = () => {
    let at = -1
    for (let i = sheets.length - 1; i >= 0; i--) if (/^TM_SHEET (account|bug) .* card=/.test(sheets[i])) { at = i; break }
    return at < 0 ? [] : sheets.slice(at)
  }
  const card = () => {
    const m = /card=([\d.]+),([\d.]+),([\d.]+),([\d.]+)/.exec(sheets.findLast((l) => /^TM_SHEET (account|bug) .* card=/.test(l)) ?? '')
    return m && { x: +m[1], y: +m[2], w: +m[3], h: +m[4] }
  }
  const stop = (action) => {
    let found = null
    for (const line of block()) {
      const m = /^TM_SHEET stop \S+ (\S+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(line)
      if (m && m[1] === action) found = { x: +m[2], y: +m[3], w: +m[4], h: +m[5] }
    }
    return found
  }
  const last = () => sheets.findLast((l) => /^TM_SHEET (account|bug) .* card=/.test(l)) ?? ''
  const waitFor = async (fn, ms = 5000) => {
    const end = Date.now() + ms
    while (Date.now() < end) { const v = fn(); if (v) return v; await sleep(80) }
    return null
  }
  // Only lines drawn after the last tap count: a repeated card (Create account, menu) must not answer
  // with the copy from an earlier visit.
  let tapMark = 0
  const waitText = (re, ms) => waitFor(() => {
    for (let i = tapMark; i < sheets.length; i++) if (re.test(sheets[i])) return sheets[i]
    return null
  }, ms)
  const shot = async (suffix) => { await page.waitForTimeout(250); await page.screenshot({ path: `${out}/${name}-${suffix}.png` }) }
  async function tapPoint(x, y) {
    await page.mouse.move(x + canvas.x, y + canvas.y); await page.mouse.down(); await page.waitForTimeout(80)
    await frames(2, page); await page.mouse.up(); await frames(2, page); await page.waitForTimeout(250)
  }
  async function drag(dy) {
    const c = card()
    if (!c) return
    // The card's 16-20 px side padding: a drag here never lands on a field or button.
    const x = c.x + 6 + canvas.x, y = c.y + c.h / 2 + canvas.y
    await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(60)
    await page.mouse.move(x, y + dy, { steps: 8 }); await frames(2, page)
    await page.mouse.up(); await page.waitForTimeout(300)
  }
  async function ensure(action) {
    let r = stop(action)
    for (let i = 0; r && i < 10; i++) {
      const c = card()
      if (!c || (r.y >= c.y && r.y + r.h <= c.y + c.h)) return r
      await drag(r.y + r.h > c.y + c.h ? -90 : 90)
      r = stop(action)
    }
    return r
  }
  async function tapAction(action) {
    const r = await ensure(action)
    if (!r) return false
    tapMark = sheets.length
    await tapPoint(r.x + r.w / 2, r.y + r.h / 2)
    return true
  }
  async function fill(field, text) {
    const sel = `#tm-sheet-${field}`
    await page.waitForSelector(sel, { timeout: 3000 })
    await page.fill(sel, text)
    await page.waitForTimeout(200)
  }
  const memberView = () => /^TM_SHEET account (menu|name|password|email|delete) /.test(last())
  const isMember = () => memberView()

  // The account card opens from the HUD's test hook, as a guest.
  await page.evaluate(() => { window.__tmHud = 'account' })
  check(Boolean(await waitText(/^TM_SHEET account sign-in /, 8000)), `${name}: the account card opens on sign-in`)
  await shot('sign-in')

  // Forgot password: an email field, a request, and the same answer whatever the server says.
  check(await tapAction('view_forgot'), `${name}: Forgot password? is reachable`)
  check(Boolean(await waitText(/^TM_SHEET account forgot /)), `${name}: Forgot password opens its card`)
  await fill('email', 'visitor@example.test')
  await shot('forgot')
  await tapAction('submit')
  check(Boolean(await waitText(/^TM_SHEET note If that email has an account/)), `${name}: the reset card says what happens next`)
  check(forgot.at(-1) === 'visitor@example.test' && seen.some((r) => r.method === 'POST' && r.path === '/api/me/password/forgot'),
    `${name}: POST /api/me/password/forgot carries the email`)
  await shot('forgot-sent')
  await tapAction('sign_in')
  check(Boolean(await waitText(/^TM_SHEET account sign-in /)), `${name}: Back to sign in returns`)

  // Sign-up: a birth month and year, no request for under-13s.
  await tapAction('switch_mode')
  check(Boolean(await waitText(/^TM_SHEET account create /)), `${name}: switch opens Create account`)
  await shot('sign-up')
  await fill('email', 'kid@example.test')
  await fill('password', PASSWORD)
  await fill('month', '1')
  await fill('year', String(new Date().getFullYear() - 5))
  const signups = seen.filter((r) => r.path === '/api/me/sign-up').length
  await tapAction('submit')
  check(Boolean(await waitText(/^TM_SHEET account too_young /)), `${name}: under 13 sees the guest card`)
  check(seen.filter((r) => r.path === '/api/me/sign-up').length === signups, `${name}: under 13 sends no sign-up request`)
  check(Boolean(await waitText(/^TM_SHEET title You can keep exploring as a guest/)), `${name}: the guest card is friendly`)
  await shot('too-young')
  await tapAction('close')
  check(Boolean(await waitText(/^TM_SHEET close/)), `${name}: the guest card closes`)

  // An adult: news unticked at first, legal links, adult: true and no date in the body.
  await page.evaluate(() => { window.__tmHud = 'account' })
  await waitText(/^TM_SHEET account sign-in /)
  await tapAction('switch_mode')
  await waitText(/^TM_SHEET account create /)
  await fill('email', EMAIL)
  await fill('password', PASSWORD)
  await fill('month', '3')
  await fill('year', String(new Date().getFullYear() - 30))
  check(Boolean(await waitText(/^TM_SHEET check off/)), `${name}: Email me museum news starts unticked`)
  await tapAction('toggle_news_opt_in')
  check(Boolean(await waitText(/^TM_SHEET check on/)), `${name}: the news box ticks`)
  await tapAction('privacy')
  await tapAction('terms')
  const links = await page.evaluate(() => window.__tmLinks)
  check(links.length >= 2 && links.every(([href, target]) => target === '_blank' && /\/(privacy|terms)$/.test(href)),
    `${name}: Privacy and Terms open in a new tab: ${JSON.stringify(links)}`)
  await shot('sign-up-filled')
  await tapAction('submit')
  check(Boolean(await waitText(/^TM_SHEET account menu /, 8000)), `${name}: an adult account is made`)
  const signUp = seen.findLast((r) => r.path === '/api/me/sign-up')
  const sent = signUp && JSON.parse(signUp.body)
  check(sent && sent.adult === true && sent.news === true && !('month' in sent) && !('year' in sent) && !('birth' in sent),
    `${name}: sign-up sends adult: true and news, never the birth date: ${signUp?.body}`)
  check(Boolean(await waitText(/^TM_SHEET verify Confirm your email/)), `${name}: an unverified member sees Confirm your email`)
  check(Boolean(await waitText(/^TM_SHEET news on/)), `${name}: the sign-up news choice shows on`)
  await shot('menu-unverified')

  // Send again: 204 thanks. Toggling news off is allowed unverified; on is not until confirmed.
  await tapAction('resend')
  check(Boolean(await waitText(/^TM_SHEET note Confirmation email sent/)), `${name}: Send again says the email is on its way`)
  check(seen.some((r) => r.path === '/api/me/verify/resend'), `${name}: POST /api/me/verify/resend is sent`)
  await tapAction('toggle_news')
  check(Boolean(await waitText(/^TM_SHEET news off/)), `${name}: news can be turned off while unverified`)
  await tapAction('toggle_news')
  check(Boolean(await waitText(/^TM_SHEET error Confirm your email first\./)), `${name}: turning news on unverified asks to confirm first`)
  if (member) member.emailVerified = true
  await tapAction('resend')
  check(Boolean(await waitFor(() => !stop('resend') && isMember(), 6000)), `${name}: 409 refreshes the member and drops the reminder`)
  await tapAction('toggle_news')
  check(Boolean(await waitText(/^TM_SHEET news on/)), `${name}: news turns on once the email is confirmed`)
  check(seen.some((r) => r.path === '/api/me/news' && JSON.parse(r.body).on === true), `${name}: PUT /api/me/news carries {on:true}`)
  await shot('menu-verified')
  if (height < 520) { await ensure('view_delete'); await shot('menu-scrolled') }

  // Change email: a new address, the password, and where to look next.
  await tapAction('view_email')
  check(Boolean(await waitText(/^TM_SHEET account email /)), `${name}: Change email opens its form`)
  await fill('new_email', 'changed@example.test')
  await fill('email_password', PASSWORD)
  await shot('email-change')
  await tapAction('submit')
  check(Boolean(await waitText(/^TM_SHEET note Check your new inbox\./)), `${name}: change email says check your new inbox`)
  check(seen.some((r) => r.path === '/api/me/email' && JSON.parse(r.body).email === 'changed@example.test'), `${name}: POST /api/me/email carries the new address`)
  check(Boolean(await waitText(/^TM_SHEET account menu /)), `${name}: change email returns to the menu`)

  // A common password gets its own line.
  await tapAction('view_password')
  check(Boolean(await waitText(/^TM_SHEET account password /)), `${name}: Change password opens its form`)
  await fill('current', PASSWORD)
  await fill('next', 'password')
  await tapAction('submit')
  check(Boolean(await waitText(/^TM_SHEET error That password is too common/)), `${name}: weak_password has its own copy`)
  await shot('password-weak')
  await tapAction('menu')
  await waitText(/^TM_SHEET account menu /)

  // Delete stays in the game, says it is permanent and that a confirmation email is sent.
  await tapAction('view_delete')
  check(Boolean(await waitText(/^TM_SHEET account delete /)), `${name}: Delete account opens its form`)
  check(Boolean(await waitText(/^TM_SHEET note This permanently deletes/)), `${name}: delete copy says permanent and confirmation email`)
  await shot('delete')
  await fill('delete', 'not-my-password')
  await tapAction('submit')
  check(Boolean(await waitText(/^TM_SHEET error That password doesn't match\./)), `${name}: a wrong delete password is refused`)
  await shot('delete-error')
  await fill('delete', PASSWORD)
  await tapAction('submit')
  check(Boolean(await waitText(/^TM_SHEET account sign-in /, 6000)), `${name}: the right password deletes and returns to sign-in`)
  check(member === null, `${name}: the fixture account was deleted`)
  check(errors.length === 0, `${name}: no script errors${errors.length ? ': ' + errors.join(' | ') : ''}`)
  await page.waitForTimeout(400)
  await page.close()
}

for (const [name, width, height, dpr] of [['1366x768', 1366, 768, 1], ['844x390', 844, 390, 2], ['390x844', 390, 844, 3]]) {
  await run(name, width, height, dpr)
}

await browser.close()
server.close()
console.log(passed ? `ok: screenshots in ${out}` : 'FAILED')
process.exit(passed ? 0 : 1)

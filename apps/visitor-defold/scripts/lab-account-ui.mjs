// The redesigned in-game account flow (docs/account-ui-redesign.md) in the hooks build, against a
// stand-in email-code API: every game screen at 390x844, 360x640, 844x390, 768x1024 and 1366x768, with
// screenshots and the API calls the card makes. Journeys in depth live in lab-account-stress.mjs.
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
const CODE = '123456'
const EMAIL = 'grown@example.test'
let member = null
let signedOut = false
let codes = new Map() // `${purpose}|${email}` -> code entry
const seen = []

const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  let body = ''
  for await (const chunk of req) body += chunk
  const send = (status, value) => value === undefined ? res.writeHead(status).end()
    : res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value))
  if (path.startsWith('/api/')) {
    seen.push({ method: req.method, path, body, member: req.headers['x-tm-member'] ?? null })
    const input = body ? JSON.parse(body) : {}
    const email = typeof input.email === 'string' ? input.email.trim() : ''
    if (path === '/api/me') return send(200, { member: signedOut ? null : member })
    if (path === '/api/me/code') {
      if (input.purpose === 'sign_up' && input.adult !== true) return send(400, { error: 'age' })
      if (input.purpose === 'delete' && (!member || signedOut)) return send(401, { error: 'unauthorized' })
      const target = input.purpose === 'delete' ? member.email : email
      codes.set(`${input.purpose}|${target}`, { adult: input.adult === true, news: input.news === true, tries: 5 })
      return send(200, { sent: true, resendAfterSeconds: 30 })
    }
    if (path === '/api/me/code/verify') {
      const key = codes.has(`sign_up|${email}`) ? `sign_up|${email}` : `sign_in|${email}`
      const entry = codes.get(key)
      if (!entry) return send(400, { error: 'expired' })
      if (input.code !== CODE) { entry.tries -= 1; return send(400, { error: 'wrong_code', attemptsLeft: entry.tries }) }
      codes.delete(key)
      let created = false
      if (!member || member.email !== email) {
        member = { id: '11111111-2222-4333-8444-555555555555', email, emailVerified: true, news: entry.news, memberSince: '2026-12-08' }
        created = true
      }
      signedOut = false
      return send(200, { member, created })
    }
    if (path === '/api/me/delete') {
      if (!member || !codes.has(`delete|${member.email}`)) return send(400, { error: 'expired' })
      if (input.code !== CODE) return send(400, { error: 'wrong_code', attemptsLeft: 4 })
      codes.delete(`delete|${member.email}`)
      member = null
      signedOut = true
      return send(204)
    }
    if (path === '/api/me/sign-out') { signedOut = true; return send(204) }
    if (path === '/api/me/news') {
      if (!member) return send(401, { error: 'unauthorized' })
      member.news = input.on === true
      return send(200, { news: member.news })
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
  codes = new Map()
  seen.length = 0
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

    // 2. Birthday, then 2b. Explore as a guest for an under-13 year.
    await open('account')
    await waitScreen('welcome')
    await tapAction('begin_create')
    check(Boolean(await waitScreen('birthday')), `${name}: Make an account opens Step 1`)
    checkCard('birthday')
    await shot('02-birthday')
    await pickMonth(1)
    await pickYear(new Date().getFullYear() - 5)
    await tapAction('birthday_next')
    check(Boolean(await waitScreen('too_young')), `${name}: an under-13 birthday shows Explore as a guest`)
    await shot('02b-too-young')
    await close()

    // 3. Your email (Step 2), then 4. the code it sends.
    await open('account')
    await waitScreen('welcome')
    await tapAction('begin_create')
    await waitScreen('birthday')
    await pickMonth(3)
    await pickYear(2010)
    await tapAction('birthday_next')
    check(Boolean(await waitScreen('details')), `${name}: an adult birthday opens Step 2`)
    checkFonts('details')
    checkCard('details')
    check(Boolean(await waitFor(() => sheets.some((l) => l === 'TM_SHEET check off'))), `${name}: museum news starts unticked`)
    tapMark = sheets.length
    await tapAction('toggle_news_opt_in')
    check(Boolean(await waitSince(tapMark, /^TM_SHEET check on/)), `${name}: the news box ticks`)
    await fill('email', EMAIL)
    await shot('03-details-filled')
    await tapAction('terms')
    await tapAction('privacy')
    const links = await page.evaluate(() => window.__tmLinks)
    check(links.length >= 2 && links.every(([href, target]) => target === '_blank' && /\/(privacy|terms)$/.test(href)),
      `${name}: Terms and Privacy Policy open in a new tab: ${JSON.stringify(links)}`)
    await tapAction('submit')
    check(Boolean(await waitScreen('code')), `${name}: Step 2 sends a code and opens the code card`)
    const ask = seen.findLast((r) => r.path === '/api/me/code')
    const sent = ask && JSON.parse(ask.body)
    check(sent && sent.purpose === 'sign_up' && sent.adult === true && sent.news === true && !('month' in sent) && !('year' in sent),
      `${name}: the sign-up code request sends adult and news, never the birth date: ${ask?.body}`)
    checkCard('code')
    await shot('04-code')
    await fill('code', '000000')
    check(Boolean(await waitFor(() => sheets.some((l) => /^TM_SHEET error That code doesn't match\./.test(l)))), `${name}: a wrong code is refused`)
    await shot('04-code-wrong')
    await fill('code', CODE)
    check(Boolean(await waitScreen('menu')), `${name}: the right code makes the account and opens Your account`)
    check(Boolean(member && member.email === EMAIL && member.news === true), `${name}: the stand-in made the member with news on`)
    checkCard('menu')
    await shot('12-menu')

    // 13. Your email (read only: an address is never changed).
    await tapAction('open_details')
    check(Boolean(await waitScreen('account_details')), `${name}: Email opens Your email`)
    await shot('13-email')
    await tapAction('menu')
    await waitScreen('menu')

    // 14. Emails from us: the switch writes PUT /api/me/news.
    await tapAction('open_emails')
    check(Boolean(await waitScreen('emails')), `${name}: Emails from us opens`)
    tapMark = sheets.length
    await tapAction('toggle_news')
    check(Boolean(await waitFor(() => /^TM_SHEET row toggle_news off/.test(lastSince(tapMark, /^TM_SHEET row toggle_news/) ?? ''))), `${name}: news turns off`)
    check(seen.some((r) => r.path === '/api/me/news' && JSON.parse(r.body).on === false), `${name}: PUT /api/me/news carries {on:false}`)
    await shot('14-emails')
    await tapAction('menu')
    await waitScreen('menu')

    // Sign out, then 7. Welcome back and its code.
    await tapAction('sign_out')
    check(Boolean(await waitScreen('signin')), `${name}: Sign out returns to Welcome back`)
    checkCard('signin')
    await shot('07-signin')
    await fill('email', EMAIL)
    await tapAction('submit')
    check(Boolean(await waitScreen('code')), `${name}: Welcome back sends a sign-in code`)
    check(JSON.parse(seen.findLast((r) => r.path === '/api/me/code').body).purpose === 'sign_in', `${name}: the code request is for sign-in`)
    await fill('code', CODE)
    check(Boolean(await waitScreen('menu')), `${name}: the sign-in code opens Your account`)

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
    check(JSON.parse(seen.findLast((r) => r.path === '/api/me/code').body).purpose === 'delete', `${name}: the delete card asks for a delete code`)
    checkCard('delete')
    await shot('16-delete')
    await fill('delete', '000000')
    tapMark = sheets.length
    await tapAction('submit')
    check(Boolean(await waitSince(tapMark, /^TM_SHEET error That code doesn't match\./)), `${name}: a wrong delete code is refused`)
    await shot('16-delete-error')
    await fill('delete', CODE)
    check(member !== null && !seen.some((r) => r.path === '/api/me/delete' && JSON.parse(r.body).code === CODE), `${name}: six digits alone never send the delete: member=${member !== null} sent=${JSON.stringify(seen.filter((r) => r.path === '/api/me/delete').map((r) => r.body))}`)
    tapMark = sheets.length
    await tapAction('submit')
    check(Boolean(await waitScreen('deleted', 8000)), `${name}: the Delete button with the right code deletes the account`)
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

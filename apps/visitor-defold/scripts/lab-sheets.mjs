// The account, bug-report and help cards in the web build, through the settings panel as a visitor uses
// them, against a stand-in API (no server, no database): a guest signs in, changes name and password, a
// wrong password is refused for deletion and the right one deletes; a bug report is sent with its context.
// Screenshots at 390x844 DPR 3. The probes are test-only (Session.hooks), so the default bundle is the
// hooks build. Usage: node scripts/lab-sheets.mjs [dist/html5-hooks/TinyMuseums] [out/lab-sheets]
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { mkdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-sheets')
mkdirSync(out, { recursive: true })
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }

const ID = '11111111-2222-4333-8444-555555555555'
let member = null
let homePosts = 0
let name = 'Mossy Duckling'
const seen = []
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  let body = ''
  for await (const chunk of req) body += chunk
  const send = (status, value) => value === undefined ? res.writeHead(status).end()
    : res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value))
  if (path.startsWith('/api/')) {
    seen.push({ method: req.method, path, body, member: req.headers['x-tm-member'] ?? null, origin: req.headers.origin ?? null })
    const input = body ? JSON.parse(body) : {}
    if (path === '/api/me') return send(200, { member })
    if (path === '/api/me/sign-in') {
      if (input.password !== 'right-password') return send(400, { error: 'bad_credentials' })
      member = { id: ID, email: input.email }
      return send(200, member)
    }
    if (path === '/api/me/name') {
      if (!member || req.headers['x-tm-member'] !== ID) return send(401, { error: 'unauthorized' })
      if ('device' in input) return send(200, { name, chosen: false })
      if (typeof input.name === 'string') {
        if (/admin/i.test(input.name)) return send(400, { error: 'reserved' })
        name = input.name
        return send(200, { name, chosen: true })
      }
      return send(400, { error: 'invalid' })
    }
    if (path === '/api/me/password') return input.current === 'right-password' && input.next.length >= 8 ? send(204) : send(400, { error: 'bad_credentials' })
    if (path === '/api/me/export') return send(200, { member: { id: ID, email: 'visitor@example.com' }, wallet: { balance: 7 } })
    if (path === '/api/wallet') return send(200, { balance: 7, items: {}, bait: {}, today: { coin: 0, games: 0, note: 0 } })
    if (path === '/api/me/delete') {
      if (input.password !== 'right-password') return send(400, { error: 'bad_credentials' })
      member = null
      return send(204)
    }
    if (path === '/api/rooms/home') { homePosts++; return member ? send(200, { slug: 'r-lab-home' }) : send(401, { error: 'unauthorized' }) }
    if (path === '/api/bugs') return input.message?.trim() ? send(204) : send(400, { error: 'Write what happened' })
    return send(404, { error: 'not_found' })
  }
  const file = normalize(join(root, path === '/' ? 'index.html' : path))
  if (!file.startsWith(root)) return send(403)
  let data
  try { data = await readFile(file) } catch { return send(404) }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(data)
})
await new Promise((done) => server.listen(0, '127.0.0.1', done))

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 })
const sheets = []
const probes = []
const screens = []
const errors = []
const downloads = []
page.on('download', async (d) => downloads.push({ name: d.suggestedFilename(), path: await d.path() }))
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => {
  const text = m.text().trim()
  if (text.startsWith('TM_HUD screen')) screens.push(text)
  else if (text.startsWith('TM_SHEET')) sheets.push(text)
  else if (text.startsWith('TM_PURSE') || text.startsWith('TM_WALK') || text.startsWith('TM_EXPORT') || text.startsWith('TM_HOME') || text.startsWith('TM_ROOM')) probes.push(text)
  else if (/^ERROR:SCRIPT|ERROR:GUI/.test(text)) errors.push(text)
})
await page.goto(`http://127.0.0.1:${server.address().port}/`)
await page.waitForTimeout(4000)
// The quality governor steps the canvas backing / DPR for a few seconds after start; a tap during a
// step lands at the previous scale. Wait until the HUD's screen signature has been unchanged for 2 s.
{
  let sig = null, at = Date.now()
  while (Date.now() - at < 25000) {
    const s = screens[screens.length - 1]
    const m = s && /screen ([\d.]+)x([\d.]+) dpr=([\d.]+)/.exec(s)
    const ok = m && Math.abs(+m[1] / +m[3] - 390) < 1 && Math.abs(+m[2] / +m[3] - 844) < 1
    if (!ok || s !== sig) { sig = s; at = Date.now() }
    else if (Date.now() - at >= 2000) break
    await page.waitForTimeout(250)
  }
}

const frames = (n) => page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
async function tap(x, y) {
  await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(80); await frames(2)
  await page.mouse.up(); await frames(2); await page.waitForTimeout(250)
}
// The page's own field takes the typing: wait until the card has focused it.
const ready = () => page.waitForFunction(() => document.activeElement?.id?.startsWith('tm-sheet-'), null, { timeout: 2000 }).catch(() => {})
async function type(text) { await ready(); await page.keyboard.type(text, { delay: 30 }); await frames(3) }
// A press and its release must each span a frame for the engine to see the key (as smoke-html5.mjs taps).
async function key(k) { if (k !== 'Escape') await ready(); await page.keyboard.down(k); await frames(2); await page.keyboard.up(k); await frames(2) }
// The sheet's state line: focus-ring stops and button rects are logged after it (cursor probes).
const last = () => sheets.findLast((l) => !/^TM_SHEET (stop|button|focus) /.test(l)) ?? ''
// The card's boxes from the last TM_SHEET line, and a row's centre given the web's offsets inside it.
const card = () => { const m = /card=([\d.]+),([\d.]+),([\d.]+),([\d.]+)/.exec(sheets.findLast((l) => l.includes(' card=')) ?? ''); return m && { x: +m[1], y: +m[2], w: +m[3], h: +m[4] } }
let passed = true
function check(ok, line) { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); passed = ok && passed }
async function shot(name) { await page.waitForTimeout(300); await page.screenshot({ path: `${out}/${name}.png` }) }
// Ink pixels in the top strip of the current card (its title, dark or pink): 0 when the labels are not drawn.
// The cream card is green 230+; title ink, dark brown or the web's pink, is well below it.
async function titleInk() {
  const c = card()
  if (!c) return -1
  const clip = { x: c.x + 16, y: c.y + 10, width: c.w - 32, height: Math.min(60, c.h / 3) }
  const { data, info } = await sharp(await page.screenshot({ clip, scale: 'css' })).raw().toBuffer({ resolveWithObject: true })
  let n = 0
  for (let i = 0; i < data.length; i += info.channels) if (data[i + 1] < 170) n++
  return n
}
async function openRow(y) { await tap(358, 32); await page.waitForTimeout(300); await tap(250, y) }

// Settings panel open.
await tap(358, 32)
await shot('settings')
await tap(358, 32)

// Account, as a guest of the web build: sign in, a wrong password first.
await openRow(129.5)
await page.waitForTimeout(800)
check(/TM_SHEET account sign-in/.test(last()), `the account row opens the sign-in card: ${last()}`)
await shot('account-guest')
{ const n = await titleInk(); check(n > 40, `the sign-in card's title is drawn: ${n} ink px`) }
// Walk alone sits on the sign-in card (presence's save, the same switch the chat panel shows).
await tap(195, 182.8)
check(probes.includes('TM_WALK on'), `Walk alone turns on: ${probes.join(' ')}`)
await tap(195, 182.8)
check(probes.includes('TM_WALK off'), `and off again: ${probes.join(' ')}`)
// Tapping the switch took the page's focus: put it back in the email field.
await tap(195, 260.8)
await type('visitor@example.com'); await key('Tab'); await type('wrong-password'); await key('Enter')
await page.waitForTimeout(600)
await shot('account-guest-error')
const signIn = seen.filter((r) => r.path === '/api/me/sign-in')
check(signIn.length === 1 && JSON.parse(signIn[0].body).email === 'visitor@example.com' && signIn[0].origin !== null, `sign-in posts the typed email with the page's Origin: ${signIn.map((r) => r.body).join(' ')}`)
for (let i = 0; i < 14; i++) await key('Backspace')
await type('right-password'); await key('Enter')
await page.waitForTimeout(1200)
check(/TM_SHEET account menu/.test(last()), `signed in, the menu shows: ${last()}`)
check(probes.includes('TM_PURSE 7'), `the purse shows the wallet's balance: ${probes.filter((p) => p.startsWith('TM_PURSE')).join(' ')}`)
await shot('account-menu')

// Export my data: the web build downloads the server's JSON (owner decision; the web has no button).
await tap(195, 284 + 2 * 50 + 21)
await page.waitForTimeout(900)
const download = downloads[0]
const exported = download ? await readFile(download.path, 'utf8') : ''
check(download?.name === 'tiny-museum-data.json' && exported.includes('visitor@example.com') && probes.includes('TM_EXPORT saved'),
  `Export my data downloads the JSON: ${download?.name} ${exported.slice(0, 60)} ${probes.filter((p) => p.startsWith('TM_EXPORT')).join(' ')}`)

// Change name: the menu's first button below title, email, purse, name note and Walk alone.
let c = card()
const stackTop = 284
await tap(195, stackTop + 21 + (c.y - 56))
await page.waitForTimeout(300)
check(/TM_SHEET account name/.test(last()), `Change name opens its form: ${last()}`)
for (let i = 0; i < 20; i++) await key('Backspace')
await type('Admin Bun'); await key('Enter'); await page.waitForTimeout(600)
await shot('account-name-error')
for (let i = 0; i < 9; i++) await key('Backspace')
await type('Velvet Bun'); await key('Enter'); await page.waitForTimeout(600)
check(name === 'Velvet Bun' && /TM_SHEET account menu/.test(last()), `the name is saved and the menu says so: ${name} ${last()}`)
await shot('account-name-saved')

// Change password. The saved notice adds a row above the menu's stack.
c = card()
const menuTop = stackTop + 16.875 + 12
await tap(195, menuTop + 50 + 21)
await page.waitForTimeout(300)
check(/TM_SHEET account password/.test(last()), `Change password opens its form: ${last()}`)
await shot('account-password')
await type('right-password'); await key('Tab'); await type('a-new-password'); await key('Enter'); await page.waitForTimeout(600)
const pw = seen.filter((r) => r.path === '/api/me/password')
check(pw.length === 1 && pw[0].member === ID && /TM_SHEET account menu/.test(last()), `the password change carries the member header: ${pw.map((r) => r.body).join(' ')}`)

// Delete: a wrong password is refused, the right one deletes and the card returns to sign-in.
await tap(195, menuTop + 200 + 21)
await page.waitForTimeout(300)
check(/TM_SHEET account delete/.test(last()), `Delete account asks for the password: ${last()}`)
await type('nope'); await key('Enter'); await page.waitForTimeout(600)
await shot('account-delete-error')
for (let i = 0; i < 4; i++) await key('Backspace')
await type('right-password'); await key('Enter'); await page.waitForTimeout(1500)
check(member === null && /TM_SHEET account sign-in/.test(last()), `the account is deleted and the card is back to sign-in: ${last()}`)
await key('Escape')
check(last() === 'TM_SHEET close', 'Escape closes the card')

// Bug report.
await openRow(177.5)
await page.waitForTimeout(500)
check(sheets.some((l) => /TM_SHEET bug editing/.test(l)), `the bug row opens the report: ${sheets.filter((l) => l.includes('bug')).join(' | ')}`)
await shot('bug')
{ const n = await titleInk(); check(n > 40, `the bug card's title is drawn: ${n} ink px`) }
await type('The door will not open'); await key('Tab'); await type('@visitor')
await shot('bug-typed')
await key('Enter') // from the contact field Enter sends (in the message it is a new line)
await page.waitForTimeout(800)
const bug = seen.find((r) => r.path === '/api/bugs')
const sent = bug && JSON.parse(bug.body)
check(sent && sent.message === 'The door will not open' && sent.contact === '@visitor' && sent.page === '/museum' && sent.context.viewport === '390x844' && sent.context.dpr === 3,
  `the report carries message, contact and context: ${bug?.body}`)
check(/TM_SHEET bug sent/.test(last()), `the card thanks the visitor: ${last()}`)
await shot('bug-sent')
{ const n = await titleInk(); check(n > 40, `the thank-you card's title is drawn: ${n} ink px`) }
await key('Escape')

// The signed-out house button (HomeSignIn.tsx): the full guest home page, its Open account, and the
// house asks again once signed in (the page navigates to the room on the web, H2-19).
const before = homePosts
await tap(309, 32)
await page.waitForTimeout(900)
await shot('home-signin')
{ const n = await titleInk(); check(n > 40, `the guest home page's title is drawn: ${n} ink px`) }
check(homePosts === before + 1 && sheets.some((l) => /TM_SHEET open home/.test(l)), `the signed-out house opens the guest home page: posts ${homePosts}, ${probes.filter((p) => p.startsWith('TM_HOME')).join(' ')} | ${last()}`)
const hm = sheets.findLast((l) => /TM_SHEET button 1 open_account/.test(l)).match(/open_account ([\d.]+),([\d.]+)/).slice(1).map(Number)
await tap(hm[0], hm[1])
await page.waitForTimeout(500)
check(/TM_SHEET account sign-in/.test(last()), `Open account opens the account form: ${last()}`)
await type('visitor@example.com'); await key('Tab'); await type('right-password'); await key('Enter')
await page.waitForTimeout(1800)
check(homePosts === before + 2, `the house asks again after signing in: posts ${homePosts}`)
check(probes.some((p) => /^TM_ROOM enter personal\b/.test(p)), `signed in from Home, the visitor enters their own room: ${last()} | ${probes.filter((p) => p.startsWith('TM_ROOM')).join(' ')}`)

check(errors.length === 0, `no script errors${errors.length ? ': ' + errors.join(' | ') : ''}`)
await browser.close()
server.close()
console.log(passed ? `ok: screenshots in ${out}` : 'FAILED')
process.exit(passed ? 0 : 1)

// The in-game keyboard tray (owner mock A) on a sideways touch phone: inputmode="none", the tray,
// keys editing the real page field, Send/Escape, the joystick hiding and the app card staying, a
// password field that keeps the system keyboard, and a desktop page that never grows the tray.
//
//   SETTINGS=bench/defold/test-hooks.settings bash scripts/build.sh html5 dist/html5-hooks
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-keyboard.mjs \
//     dist/html5-hooks/TinyMuseums
//
// Output: out/keyboard/<engine>/<size>-card.png and -emoji.png, plus out/keyboard/sheet.png.
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, webkit } from 'playwright'
import sharp from 'sharp'
import { artistPieces, bootstrap, hallPage } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const outRoot = join(app, 'out/keyboard')
mkdirSync(outRoot, { recursive: true })

const ONLY = process.env.ONLY
const SIZES = [
  { label: '844x280', w: 844, h: 280, insets: '47,47,0,21' },
  { label: '828x309', w: 828, h: 309, insets: '47,47,0,21' },
  { label: '757x283', w: 757, h: 283, insets: '47,47,0,21' },
  { label: '844x390', w: 844, h: 390, insets: '47,47,0,21' },
  { label: '667x375', w: 667, h: 375, insets: '47,47,0,21' },
].filter((s) => !ONLY || ONLY.split(',').includes(s.label))

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const pieces = join(app, 'assets/pieces')
const fixtureMedia = join(app, 'out/fixture-media/pieces')
const pieceMap = Object.fromEntries([fixtureMedia, pieces].flatMap((d) => (existsSync(d) ? readdirSync(d) : []).map((f) => [`/pieces/${f}`, join(d, f)])))
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/me') return json(res, 200, { member: null })
  if (path === '/api/me/slots') return res.writeHead(409).end()
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/guestboard') return json(res, 200, { notes: [], nextCursor: null })
  if (path === '/api/rooms/hall') return json(res, 200, { slug: 'hall', kind: 'hall', published: [], canEdit: false, open: true })
  if (path === '/api/presence/ticket') return json(res, 404, { error: 'off' })
  if (path === '/api/wallet') return json(res, 200, { is_member: false, balance: 0, items: [], bait: {}, today: { coin: 0, games: 0, note: 0 } })
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  if (artist) {
    const body = artistPieces(decodeURIComponent(artist[1]))
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(404).end()
  }
  if (path === '/api/hall') {
    const body = hallPage(req.url)
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end()
  }
  const file = pieceMap[path] ?? join(root, path)
  try {
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'access-control-allow-origin': '*' }).end(body)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function tapXY(P, x, y) { await P.page.mouse.move(x, y); await P.page.mouse.down(); await sleep(120); await P.page.mouse.up(); await sleep(650) }
const last = (lines, re) => { for (let i = lines.length - 1; i >= 0; i--) { const m = re.exec(lines[i]); if (m) return m } return null }
async function waitFor(P, re, ms = 15000) {
  const end = Date.now() + ms
  while (Date.now() < end) { const m = last(P.lines, re); if (m) return m; await sleep(80) }
  return null
}
async function shot(P, name) { await P.page.screenshot({ path: join(P.dir, name + '.png'), scale: 'css' }) }
const PREVIEW = [
  { pid: 'p1', name: 'Mira', text: 'love the new tree!', colour: 0x2f7f8a, me: false, at: 1 },
  { pid: 'p2', name: 'Theo', text: 'how do I get the pond camera?', colour: 0xb0612a, me: false, at: 2 },
  { pid: 'self', name: 'You', text: 'find Wade at the pond', colour: 0xc22252, me: true, at: 3 },
]
const checks = []
function check(engine, size, ok, what, detail = '') {
  checks.push({ engine, size, ok: !!ok, what, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} [${engine} ${size}] ${what}${detail ? ' — ' + detail : ''}`)
}

async function newPage(browser, engine, size, mobile) {
  const ctx = await browser.newContext({
    viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr ?? 3,
    hasTouch: mobile, isMobile: mobile,
  })
  const page = await ctx.newPage()
  const P = { engine, size, ctx, page, lines: [], dir: join(outRoot, engine) }
  mkdirSync(P.dir, { recursive: true })
  page.on('console', (m) => P.lines.push(m.text()))
  page.on('pageerror', (e) => P.lines.push('pageerror ' + String(e)))
  const q = mobile ? `?tm=1&nodebug=1&insets=${size.insets}` : '?tm=1&nodebug=1'
  await page.goto(base + q, { waitUntil: 'domcontentloaded', timeout: 120000 })
  if (!await waitFor(P, /TM_HUD screen /, 45000)) throw new Error('game did not start: ' + P.lines.filter((l) => /error|fail/i.test(l)).slice(-3).join(' | '))
  if (!await waitFor(P, /TM_STATS /, 60000)) throw new Error('hall did not load')
  return P
}

async function openChat(P) {
  const mode = await P.page.evaluate(() => window.__tmChatMode)
  if (mode === 'side') {
    await P.page.evaluate(() => { const b = document.getElementById('tm-toolbar-chat-open'); if (b) b.click() })
    await P.page.waitForSelector('#tm-chat.tm-on', { timeout: 8000 })
  } else {
    // A phone whose right bar is too narrow for the P5 card now uses the light strip.
    await P.page.waitForSelector('#tm-toolbar-text', { state: 'visible', timeout: 8000 })
  }
  await P.page.evaluate(() => { const e = document.getElementById('tm-toolbar-text'); if (e) e.focus({ preventScroll: true }) })
  if (mode !== 'side') await P.page.waitForSelector('#tm-chat-history.tm-on', { timeout: 8000 })
  await P.page.waitForSelector('#tm-kb.tm-on', { timeout: 5000 })
  await sleep(250)
}

async function key(P, layer, k) {
  const sel = `#tm-kb-${layer} [data-k="${k}"]`
  const loc = P.page.locator(sel)
  if (!await loc.count()) throw new Error('missing key ' + sel)
  await loc.tap()
  await sleep(35)
}
async function typeMessage(P) {
  // One-shot Shift for H, and a double tap proves caps lock without changing the text.
  await key(P, 'letters', 'shift')
  await key(P, 'letters', 'shift')
  const caps = await P.page.locator('#tm-kb-letters [data-k="shift"]').getAttribute('aria-pressed')
  check(P.engine, P.size.label, caps === 'true', 'shift double-tap is caps lock', `aria-pressed=${caps}`)
  await key(P, 'letters', 'shift') // caps off
  await key(P, 'letters', 'shift') // one-shot for H
  for (const ch of ['h', 'i']) await key(P, 'letters', ch)
  await key(P, 'letters', 'space')
  for (const ch of ['t', 'h', 'e', 'r', 'e']) await key(P, 'letters', ch)
  await key(P, 'letters', 'space')
  await key(P, 'letters', 'layer') // 123
  await key(P, 'symbols', '2')
  await key(P, 'symbols', '!')
  await key(P, 'symbols', 'layer') // ABC
  const value = await P.page.$eval('#tm-toolbar-text', (e) => e.value)
  check(P.engine, P.size.label, value === 'Hi there 2!', 'keys type "Hi there 2!"', JSON.stringify(value))
}

async function sendAndClose(P) {
  const before = await P.page.$eval('#tm-toolbar-text', (e) => e.value)
  await key(P, 'letters', 'backspace')
  const after = await P.page.$eval('#tm-toolbar-text', (e) => e.value)
  check(P.engine, P.size.label, before === 'Hi there 2!' && after === 'Hi there 2', 'backspace removes one character', JSON.stringify(after))
  await P.page.evaluate(() => { window.__tmToolbarEventLog = [] })
  await P.page.locator('#tm-kb-letters [data-k="send"]').tap()
  await sleep(250)
  const sent = await P.page.evaluate(() => (window.__tmToolbarEventLog || []).find((ev) => /:s:Hi%20there%202$/.test(ev)) || null)
  check(P.engine, P.size.label, !!sent, 'Send queues the typed message', String(sent || (await P.page.evaluate(() => window.__tmToolbarLastEvent))))
  await P.page.waitForFunction(() => !document.getElementById('tm-kb').classList.contains('tm-on'), null, { timeout: 5000 }).catch(() => {})
  const cardOn = await P.page.$eval('#tm-kb', (e) => e.classList.contains('tm-on'))
  check(P.engine, P.size.label, !cardOn, 'the keyboard card is closed after Send')
  const mode = await P.page.evaluate(() => window.__tmChatMode)
  const surfaceOn = mode === 'side'
    ? await P.page.$eval('#tm-chat', (e) => e.classList.contains('tm-on'))
    : await P.page.$eval('#tm-chat-history', (e) => e.classList.contains('tm-on'))
  check(P.engine, P.size.label, mode === 'side' ? surfaceOn : !surfaceOn,
    mode === 'side' ? 'the right-bar chat card stays open after Send' : 'Send closes the strip history with the tray')
}

async function runPhone(browser, engine, size) {
  let P
  try {
    P = await newPage(browser, engine, size, true)
    await sleep(350)
    // The fixture has no presence server, so the live field is disabled; a lab preview makes it
    // writable and gives the card the same few lines the owner's mock shows.
    await P.page.evaluate((lines) => window.__tmChatPreview && window.__tmChatPreview(lines, 3), PREVIEW)
    const appBefore = await P.page.$eval('#tm-app-card', (e) => e.classList.contains('tm-on'))
    await openChat(P)
    const state = await P.page.evaluate(() => ({
      inputmode: document.getElementById('tm-toolbar-text').getAttribute('inputmode'),
      active: document.activeElement && document.activeElement.id,
      card: document.getElementById('tm-kb').classList.contains('tm-on'),
      joystick: document.getElementById('tm-joy-base').classList.contains('tm-on'),
      app: document.getElementById('tm-app-card').classList.contains('tm-on'),
      chat: document.getElementById('tm-chat').classList.contains('tm-on'),
      history: document.getElementById('tm-chat-history').classList.contains('tm-on'),
      chatSide: window.__tmChatSide === true,
      mode: window.__tmChatMode,
    }))
    check(engine, size.label, state.inputmode === 'none', 'the chat field gets inputmode="none"', `inputmode=${state.inputmode}`)
    check(engine, size.label, state.active === 'tm-toolbar-text', 'the real field keeps the focus', `active=${state.active}`)
    check(engine, size.label, state.card, 'focusing the field opens the card')
    check(engine, size.label, state.mode === 'side' ? (state.chat && state.chatSide) : state.history, 'the chat surface stays open while typing', `chat=${state.chat} history=${state.history} mode=${state.mode} side=${state.chatSide}`)
    check(engine, size.label, !state.joystick, 'the joystick hides while typing', `joystick=${state.joystick}`)
    check(engine, size.label, state.app === appBefore, 'the left app card is left as it was', `before=${appBefore} after=${state.app}`)
    const geo = await P.page.evaluate(() => {
      const c = document.getElementById('canvas').getBoundingClientRect()
      const t = document.getElementById('tm-kb').getBoundingClientRect()
      const p = document.getElementById('tm-kb-pill').getBoundingClientRect()
      return { canvas: { x: c.x, y: c.y, w: c.width, h: c.height }, tray: { x: t.x, y: t.y, w: t.width, h: t.height },
        pill: { x: p.x, y: p.y, w: p.width, h: p.height } }
    })
    const trayFrac = geo.tray.h / geo.canvas.h
    check(engine, size.label, trayFrac >= 0.395 && trayFrac <= 0.481, 'the tray is ~40% of the canvas (up to 48% for 26 px keys)',
      `tray=${geo.tray.h.toFixed(1)}px canvas=${geo.canvas.h.toFixed(1)}px (${(trayFrac * 100).toFixed(1)}%)`)
    check(engine, size.label, geo.pill.y + geo.pill.h <= geo.tray.y + 0.5, 'the pill docks above the tray',
      `pillBottom=${(geo.pill.y + geo.pill.h).toFixed(1)} trayTop=${geo.tray.y.toFixed(1)}`)
    check(engine, size.label, Math.abs(geo.pill.w - geo.canvas.w * 0.6) < 1, 'the pill is ~60% of the canvas width',
      `pill=${geo.pill.w.toFixed(1)} canvas=${geo.canvas.w.toFixed(1)}`)
    const box = await P.page.$eval('#tm-kb', (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, vw: innerWidth, vh: innerHeight } })
    check(engine, size.label, box.x >= 0 && box.y >= 0 && box.x + box.w <= box.vw + 0.5 && box.y + box.h <= box.vh + 0.5, 'the tray sits inside the screen', JSON.stringify(box))
    const keyBox = await P.page.$eval('#tm-kb-letters [data-k="q"]', (e) => e.getBoundingClientRect().height)
    check(engine, size.label, keyBox >= 26, 'keys are at least 26 CSS px tall', `${keyBox.toFixed(2)}px`)
    await typeMessage(P)
    await shot(P, size.label + '-card')
    await key(P, 'letters', 'emoji')
    const emojiVisible = await P.page.evaluate(() => !document.getElementById('tm-kb-emoji').hidden)
    const emojiCount = await P.page.$$eval('#tm-kb-emoji-grid [data-emoji]', (ns) => ns.length)
    check(engine, size.label, emojiVisible && emojiCount >= 24, 'emoji opens a grid of about 24', `count=${emojiCount}`)
    await shot(P, size.label + '-emoji')
    await key(P, 'emoji', 'layer')
    await sendAndClose(P)
    await accountPassword(P, engine, size)
  } catch (e) {
    check(engine, size?.label ?? 'phone', false, 'run completed', String(e && e.message || e))
  } finally { if (P) await P.ctx.close() }
}

async function accountPassword(P, engine, size) {
  // Test build hook: the HUD opens the account card directly, so no fragile gear/row geometry.
  await P.page.evaluate(() => { window.__tmHud = 'account' })
  if (!await waitFor(P, /TM_SHEET open account/, 10000)) {
    console.log('DEBUG ACCOUNT sheet | ' + P.lines.filter((l) => /TM_HUD|TM_SHEET/.test(l)).slice(-8).join(' | '))
    check(engine, size.label, false, 'the account sheet opens')
    return
  }
  await P.page.waitForSelector('#tm-sheet-password', { timeout: 8000 })
  await P.page.evaluate(() => { const e = document.getElementById('tm-sheet-password'); if (e) e.focus() })
  await sleep(250)
  const st = await P.page.evaluate(() => ({
    inputmode: document.getElementById('tm-sheet-password').getAttribute('inputmode'),
    card: document.getElementById('tm-kb').classList.contains('tm-on'),
  }))
  check(engine, size.label, st.inputmode !== 'none', 'a password field keeps the system keyboard', `inputmode=${st.inputmode}`)
  check(engine, size.label, !st.card, 'a password field does not open our tray')
  await shot(P, size.label + '-account')
  await P.page.keyboard.press('Escape')
  await sleep(300)
}

async function runDesktop(browser, engine) {
  let P
  const size = { label: 'desktop-1366x768', w: 1366, h: 768, dpr: 1 }
  try {
    P = await newPage(browser, engine, size, false)
    await P.page.evaluate((lines) => window.__tmChatPreview && window.__tmChatPreview(lines, 3), PREVIEW)
    await sleep(250)
    await P.page.evaluate(() => { const e = document.getElementById('tm-toolbar-text'); if (e) e.focus() })
    await P.page.waitForSelector('#tm-chat-history.tm-on', { timeout: 8000 })
    await sleep(300)
    const st = await P.page.evaluate(() => ({
      inputmode: document.getElementById('tm-toolbar-text').getAttribute('inputmode'),
      card: document.getElementById('tm-kb').classList.contains('tm-on'),
      history: document.getElementById('tm-chat-history').classList.contains('tm-on'),
    }))
    check(engine, 'desktop-1366x768', st.inputmode !== 'none', 'desktop leaves inputmode alone', `inputmode=${st.inputmode}`)
    check(engine, 'desktop-1366x768', !st.card, 'desktop never shows the card')
    check(engine, 'desktop-1366x768', st.history, 'desktop focuses the bar field and opens the history')
    await shot(P, 'desktop-1366x768')
    await P.page.keyboard.press('Escape')
  } catch (e) {
    check(engine, 'desktop-1366x768', false, 'desktop run completed', String(e && e.message || e))
  } finally { if (P) await P.ctx.close() }
}

async function makeSheet(engine) {
  const dir = join(outRoot, engine)
  const names = ['844x280', '828x309']
  const cellW = 860, cellH = 325, gap = 12, top = 28, left = 12
  const W = left * 2 + cellW * 2 + gap
  const H = top + cellH * 2 + gap + 4
  const svg = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">` +
    `<rect width="${W}" height="${H}" fill="#2a1711"/>` +
    `<text x="${left}" y="19" fill="#fff1d2" font-family="system-ui,sans-serif" font-size="13" font-weight="700">Tiny Museum in-game keyboard — card open (top) and emoji (bottom) — ${engine}</text>` +
    names.map((n, i) => `<text x="${left + i * (cellW + gap)}" y="${top + cellH * 2 + gap - 3}" fill="#d8bfa3" font-family="system-ui,sans-serif" font-size="11">${n}</text>`).join('') +
    '</svg>')
  const cells = []
  for (let i = 0; i < names.length; i++) {
    for (const [row, kind] of [[0, 'card'], [1, 'emoji']]) {
      const file = join(dir, `${names[i]}-${kind}.png`)
      if (!existsSync(file)) throw new Error('missing ' + file)
      const buf = await sharp(file).resize({ width: cellW, height: cellH, fit: 'contain', background: '#2a1711' }).png().toBuffer()
      cells.push({ input: buf, left: left + i * (cellW + gap), top: top + row * cellH })
    }
  }
  const file = join(outRoot, 'sheet.png')
  await sharp(svg).composite(cells).png().toFile(file)
  return file
}

async function runEngine(engine) {
  const launch = engine === 'webkit'
    ? () => (process.env.WEBKIT_WS ? webkit.connect(process.env.WEBKIT_WS) : webkit.launch({ args: ['--no-sandbox'] }))
    : () => chromium.launch({ channel: 'chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  let browser
  try { browser = await launch() } catch (e) {
    console.log(`ENGINE FAIL ${engine}: ${String(e && e.message || e)}`)
    return false
  }
  try {
    for (const size of SIZES) await runPhone(browser, engine, size)
    await runDesktop(browser, engine)
    return true
  } finally { await browser.close() }
}

let ok = false
if ((process.env.ENGINES || 'webkit,chromium').includes('webkit')) ok = await runEngine('webkit') || ok
if ((process.env.ENGINES || 'webkit,chromium').includes('chromium')) ok = await runEngine('chromium') || ok
const have = (process.env.ENGINES || 'webkit,chromium').split(',').filter((e) => existsSync(join(outRoot, e, '844x280-card.png')))
try {
  if (have.length) console.log('sheet: ' + await makeSheet(have[0]))
} catch (e) { console.log('sheet failed: ' + String(e && e.message || e)) }
const failed = checks.filter((c) => !c.ok)
console.log(`\n${checks.length - failed.length} passed, ${failed.length} failed`)
if (failed.length) {
  console.log('\nFAILURES')
  for (const f of failed) console.log(`- [${f.engine} ${f.size}] ${f.what}${f.detail ? ': ' + f.detail : ''}`)
}
await writeFile(join(outRoot, 'report.json'), JSON.stringify({ root, checks }, null, 2), 'utf8')
server.close()
process.exit(ok && failed.length === 0 ? 0 : 1)

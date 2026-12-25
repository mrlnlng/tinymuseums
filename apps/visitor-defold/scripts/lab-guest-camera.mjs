// A guest photographs the hall and the pond, opens the Backpack's album, signs in, and finds the photos sent to it.
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-guest-camera.mjs <out-dir>   (ONLY=390x844,...)
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, guestNotes } from './fixture-hall.mjs'
import { FIX } from './pond-fixture.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.env.BUNDLE ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[2]
if (!out) throw new Error('an out dir is needed')
await mkdir(out, { recursive: true })
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const SIZES = [[1366, 768], [390, 844], [844, 390]].filter(([w, h]) => !process.env.ONLY || process.env.ONLY.split(',').includes(`${w}x${h}`))
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] })
let failed = 0
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; return ok }

async function run([w, h]) {
  const id = `${w}x${h}`, photos = []
  let member = null
  const server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x')
    let path = normalize(decodeURIComponent(u.pathname)).replace(/^(\.\.[/\\])+/, '')
    if (path.endsWith('/')) path += 'index.html'
    const json = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
    const chunks = []
    for await (const c of req) chunks.push(c)
    const raw = Buffer.concat(chunks)
    if (path === '/api/bootstrap') return json(200, JSON.parse(bootstrap()))
    if (path === '/api/me') return json(200, { member })
    if (path === '/api/me/code') return json(200, { sent: true, resendAfterSeconds: 30 })
    if (path === '/api/me/code/verify') { member = { id: '11111111-2222-4333-8444-555555555555', email: 'lab@example.test', emailVerified: true }; return json(200, { member, created: false }) }
    if (path === '/api/pond/photos') {
      if (!member) return json(401, { error: 'signed_out' })
      if (req.method === 'GET') return json(200, { photos: photos.map(({ id, place }) => ({ id, place, url: '/api/media/' + id, at: '2026-12-25T10:00:00Z' })).reverse() })
      const photo = { id: 'ph-' + (photos.length + 1), place: u.searchParams.get('place'), raw }
      photos.push(photo)
      return json(201, { photo: { id: photo.id, url: '/api/media/' + photo.id, at: '2026-12-25T10:00:00Z', place: photo.place } })
    }
    if (path.startsWith('/api/media/')) { const p = photos.find((p) => path.endsWith(p.id)); return p ? res.writeHead(200, { 'content-type': 'image/jpeg' }).end(p.raw) : res.writeHead(404).end() }
    if (path === '/api/wallet') return member ? json(200, { balance: 50, items: [], bait: {}, today: { coin: 0, games: 0, note: 0 } }) : json(401, { error: 'signed_out' })
    if (path === '/api/pond/state') return member ? json(200, FIX.state()) : json(401, { error: 'signed_out' })
    if (path === '/api/me/slots') return member ? json(200, { slots: {} }) : json(401, { error: 'signed_out' })
    if (path === '/api/rooms/hall') return json(200, { slug: 'hall', kind: 'hall', canEdit: false, published: [], open: true })
    if (path === '/api/hall') { const b = hallPage(req.url); return b ? res.writeHead(200, { 'content-type': 'application/json' }).end(b) : res.writeHead(400).end() }
    if (path === '/api/guestboard') return json(200, guestNotes())
    if (path.startsWith('/api/')) return req.method === 'POST' ? res.writeHead(204).end() : json(200, {})
    for (const f of [join(root, path), join(app, 'assets', path)]) {
      try { const b = await readFile(f); return res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(b) } catch {}
    }
    res.writeHead(404).end()
  })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  const touch = Math.min(w, h) < 700
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: touch ? 2 : 1, ...(touch ? { hasTouch: true, isMobile: true } : {}) })
  await ctx.addInitScript(() => { for (const k of ['peanut-welcome', 'swipe-hint', 'keep-sideways']) sessionStorage.setItem('tiny-museum:' + k, '1') })
  const page = await ctx.newPage(), lines = [], errors = []
  page.on('console', (m) => { const t = m.text().trim(); lines.push(t); if (/ERROR/.test(t) && !/Empty resource path/.test(t)) errors.push(t) })
  page.on('pageerror', (e) => errors.push(String(e)))
  let from = 0
  const wait = async (re, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { const l = lines.slice(from).findLast((l) => re.test(l)); if (l) return l; await page.waitForTimeout(60) } return null }
  const shot = async (name) => { await page.waitForTimeout(500); await page.screenshot({ path: join(out, `${name}-${id}.png`) }) }
  const set = (name, v) => { from = lines.length; return page.evaluate(([n, v]) => { window[n] = v }, [name, v]) }
  const press = async (x, y) => { from = lines.length; const r = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width / window.__tmLayout.w, h: r.height / window.__tmLayout.h } }); await page.mouse.move(r.x + x * r.w, r.y + y * r.h); await page.mouse.down(); await page.waitForTimeout(90); await page.mouse.up() }
  const stop = async (action) => { const l = await wait(new RegExp(`^TM_SHEET stop \\S+ ${action} `), 6000); const n = l?.split(' ').slice(4).map(Number); return n && [n[0] + n[2] / 2, n[1] + n[3] / 2] }

  await page.goto(`http://127.0.0.1:${server.address().port}/?tm=1&nodebug=1`)
  check(await wait(/^TM_ROOM enter hall/, 40000), `${id} hall`)
  await page.waitForTimeout(3000)
  from = lines.length
  await page.locator('#tm-toolbar-camera').click({ timeout: 3000, force: true })
  check(await wait(/^TM_CAMTOOL held 1/), `${id} a guest's hall photo is held`)
  check(await wait(/^TM_CAMTOOL card \d/), `${id} and shows as a card`)
  await shot('1-guest-photo')
  await set('__tmRoom', 'pond'); await wait(/^TM_ROOM enter pond/, 20000); await page.waitForTimeout(3000)
  await set('__tmCameraCmd', 'snap')
  check(await wait(/^TM_CAMTOOL held 2/), `${id} the pond too`)
  await shot('2-guest-pond')
  check(photos.length === 0, `${id} nothing was sent for a guest`)

  await page.waitForTimeout(4500)
  await set('__tmBackpack', 'open objects')
  check(await wait(/^TM_BACKPACK rect item album /), `${id} the guest's Backpack has the album`)
  await shot('3-guest-backpack')
  await set('__tmBackpack', 'close'); await page.waitForTimeout(400)
  await set('__tmAlbumOpen', '1')
  const view = await wait(/^TM_ALBUM_VIEW guest /)
  if (check(view, `${id} the album asks for an account`)) {
    await shot('4-guest-album')
    // Its buttons are the card, the X and "Make an account", the last one drawn.
    const buttons = view.match(/\d+,\d+/g).map((s) => s.split(',').map(Number))
    const box = await page.locator('#canvas').boundingBox() // the album is laid out in the page's own px
    from = lines.length
    await page.mouse.move(box.x + buttons.at(-1)[0], box.y + buttons.at(-1)[1]); await page.mouse.down(); await page.waitForTimeout(90); await page.mouse.up()
    check(await wait(/^TM_SHEET account \S+ card=/, 8000), `${id} Make an account opens the account card`)
    await shot('5-account')
    const signIn = await stop('(?:sign_in|signin|to_signin|open_signin)')
    if (check(signIn, `${id} it offers sign-in: ${[...new Set(lines.slice(from).filter((l) => /^TM_SHEET stop/.test(l)).map((l) => l.split(' ')[3]))]}`)) {
      await press(...signIn)
      await page.waitForSelector('#tm-sheet-email', { timeout: 5000 }); await page.fill('#tm-sheet-email', 'lab@example.test'); await page.waitForTimeout(300)
      await press(...await stop('submit'))
      await page.waitForSelector('#tm-sheet-code', { timeout: 8000 })
      from = lines.length
      await page.fill('#tm-sheet-code', '123456')
      check(await wait(/^TM_CAMTOOL say Your 2 photos are in/), `${id} signing in sends both photos`)
      check(photos.map((p) => p.place).join() === 'hall,pond' && photos.every((p) => p.raw[0] === 0xff && p.raw.length > 5000), `${id} the album has the hall and the pond`)
      await shot('6-signed-in')
      await page.keyboard.press('Escape'); await page.waitForTimeout(600)
      await set('__tmAlbumOpen', '1')
      check(await wait(/^TM_ALBUM ready 2/), `${id} the album shows them`)
      await page.waitForTimeout(1500); await shot('7-album')
    }
  }
  check(errors.length === 0, `${id} no errors ${errors.slice(0, 3).join(' | ')}`)
  await ctx.close(); server.close()
}
await Promise.all(SIZES.map((s) => run(s).catch((e) => check(false, `${s.join('x')} ${String(e).slice(0, 300)}`))))
await browser.close()
console.log(failed ? `${failed} FAILED` : 'all ok')
process.exit(failed ? 1 : 0)

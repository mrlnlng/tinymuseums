// The Backpack's folder tabs (lua/folder_tabs.lua) at the phone, tablet and desktop shapes: each tab is
// tapped through its probe centre (TM_BACKPACK tabs) and shot, and the tabs must stay clear of the X.
// Usage (repo root): .omc/gate/gate.sh node apps/visitor-defold/scripts/lab-backpack-tabs.mjs [bundle-dir] [out-dir]
// Default bundle: the scratch hooks build .scratch/backpack-app/dist/html5-hooks-backpack/TinyMuseums.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { mkdirSync, readFileSync, readdirSync, existsSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, '../../.scratch/backpack-app/dist/html5-hooks-backpack/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/backpack-tabs')
mkdirSync(out, { recursive: true })
const room = JSON.parse(readFileSync(join(app, 'scripts/fixture-rooms.json'), 'utf8')).closet
const ITEMS = ['prop:cubby', 'prop:mug', 'prop:plant', 'prop:window', 'prop:shelf', 'prop:wall-shelf',
  'costume:tutu', 'costume:cardigan-red', 'bow:kiki', 'character:otter', 'character:bruce']

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json',
  '.png': 'image/png', '.ogg': 'audio/ogg', '.ttf': 'font/ttf', '.otf': 'font/otf', '.css': 'text/css' }
const pieces = join(app, 'assets/pieces')
const pieceMap = Object.fromEntries((existsSync(pieces) ? readdirSync(pieces) : []).map((f) => [`/pieces/${f}`, join(pieces, f)]))
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
let guest = false

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  if (path === '/api/bootstrap') {
    const slug = url.searchParams.get('room')
    if (!slug) return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
    if (slug === room.slug) return json(res, 200, { v: 1, doors: [], room: { ...room, open: true, canEdit: true } })
    return json(res, 200, { v: 1, doors: [] })
  }
  if (path === '/api/me') return json(res, 200, { member: guest ? null : { id: '11111111-1111-4111-8111-111111111111', email: 'owner@example.test' } })
  if (path === '/api/me/slots') return json(res, 200, { slots: {} })
  if (path === '/api/me/slots/outfit' && req.method === 'PUT') {
    let body = ''
    for await (const part of req) body += part
    return json(res, 200, JSON.parse(body))
  }
  if (path === '/api/wallet') return json(res, 200, { is_member: !guest, balance: guest ? 0 : 500, items: guest ? [] : ITEMS, bait: {}, today: { coin: 0, games: 0, note: 0 } })
  if (path === '/api/rooms/home') return json(res, 200, { slug: room.slug })
  if (path === `/api/rooms/${room.slug}`) return json(res, 200, { slug: room.slug, theme: room.theme, kind: 'personal',
    published: room.placements, canEdit: true, open: true, draft: room.placements, draftVersion: 1 })
  if (path === '/api/rooms/hall') return json(res, 200, { slug: 'hall', kind: 'hall', published: [], canEdit: false, open: true })
  if (path === '/api/hall') {
    const body = hallPage(req.url)
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end()
  }
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/guestboard') return json(res, 200, { notes: [], pins: [], nextCursor: null })
  if (path === '/api/presence/ticket') return json(res, 404, { error: 'off' })
  if (path.startsWith('/api/')) return json(res, 200, {})
  const file = pieceMap[path] ?? (path.startsWith('/pieces/') ? pieceFile(path) : null) ?? join(root, path)
  try {
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}`
const gpu = process.env.TM_GPU ? ['--use-angle=gl-egl'] : []
const browser = await chromium.launch({ args: gpu })
let passed = true
const check = (ok, line) => { if (!ok) console.log(`FAIL ${line}`); passed &&= !!ok; return ok }
const errors = []
const shots = []

const last = (lines, re) => {
  for (let i = lines.length - 1; i >= 0; i--) { const m = re.exec(lines[i]); if (m) return m }
  return null
}
async function waitFor(P, re, ms = 20000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const m = last(P.lines, re)
    if (m) return m
    await P.page.waitForTimeout(80)
  }
  return null
}
function screenInfo(P) {
  const m = last(P.lines, /^TM_BACKPACK screen .* css_w=([\d.]+) css_h=([\d.]+)/)
  return m && { css_w: Number(m[1]), css_h: Number(m[2]) }
}
function tabCentres(P) {
  const m = last(P.lines, /^TM_BACKPACK tabs (.+)$/)
  if (!m) return null
  return Object.fromEntries(m[1].split(' ').map((s) => { const [id, xy] = s.split('@'); const [x, y] = xy.split(','); return [id, { x: +x, y: +y }] }))
}
function rectFor(P, id, data = '\\S+') {
  const m = last(P.lines, new RegExp(`^TM_BACKPACK rect ${id} ${data} (-?[\\d.]+) (-?[\\d.]+) (-?[\\d.]+) (-?[\\d.]+)`))
  return m && { x: +m[1], y: +m[2], w: +m[3], h: +m[4] }
}

const SIZES = [
  { label: 'sideways-828x309', w: 828, h: 309, dpr: 3, touch: true },
  { label: 'sideways-757x283', w: 757, h: 283, dpr: 3, touch: true },
  { label: 'upright-375x667', w: 375, h: 667, dpr: 2, touch: true },
  { label: 'upright-390x844', w: 390, h: 844, dpr: 3, touch: true },
  { label: 'upright-430x932', w: 430, h: 932, dpr: 3, touch: true },
  { label: 'tablet-820x1180', w: 820, h: 1180, dpr: 2, touch: true },
  { label: 'desktop-1366x768', w: 1366, h: 768, dpr: 1, touch: false },
]
const only = process.env.SIZES ? process.env.SIZES.split(',') : null

for (const size of SIZES) {
  if (only && !only.some((s) => size.label.includes(s))) continue
  const context = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr, hasTouch: size.touch, isMobile: size.touch })
  const page = await context.newPage()
  const P = { page, lines: [] }
  page.on('console', (m) => { P.lines.push(m.text()); if (/^ERROR:SCRIPT|^ERROR:GUI/.test(m.text())) errors.push(`${size.label}: ${m.text()}`) })
  page.on('pageerror', (e) => errors.push(`${size.label}: ${e}`))
  await page.goto(`${base}/?nodebug=1`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.addStyleTag({ content: '#tm-toolbar,#tm-toolbar-mail{display:none!important}' }).catch(() => {})
  if (!check(await waitFor(P, /TM_HUD screen /, 60000), `${size.label}: game starts`)) { await context.close(); continue }
  if (size.touch && size.w > size.h) {
    await page.getByRole('button', { name: 'Keep playing sideways' }).click({ timeout: 10000 }).catch(() => {})
  }
  const cdp = size.touch ? await context.newCDPSession(page) : null
  const tap = async (x, y) => {
    const c = await page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
    const S = screenInfo(P)
    const px = c.x + x * c.w / S.css_w, py = c.y + y * c.h / S.css_h
    if (cdp) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: px, y: py }] })
      await page.waitForTimeout(80)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    } else {
      await page.mouse.move(px, py); await page.mouse.down(); await page.waitForTimeout(80); await page.mouse.up()
    }
    await page.waitForTimeout(300)
  }
  await page.evaluate(() => { window.__tmRoom = 'personal:r-closet' })
  await waitFor(P, /^TM_PERSONAL r-closet /, 20000)
  await page.waitForTimeout(250)
  await page.evaluate(() => { window.__tmBackpack = 'open' })
  check(await waitFor(P, /^TM_BACKPACK model /, 10000), `${size.label}: opens`)
  await page.waitForTimeout(500)
  for (const tab of ['objects', 'outfits', 'characters']) {
    const t = tabCentres(P)
    if (!check(t && t[tab], `${size.label}: TM_BACKPACK tabs names ${tab}`)) break
    if (tab !== 'objects') {
      await tap(t[tab].x, t[tab].y)
      check(await waitFor(P, new RegExp(`^TM_BACKPACK model \\S+ ${tab} `), 4000), `${size.label}: tapping the ${tab} tab opens it`)
      await page.waitForTimeout(250)
    }
    const close = rectFor(P, 'close')
    const card = last(P.lines, /^TM_BACKPACK card (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/)
    const S = screenInfo(P)
    const now = tabCentres(P)
    for (const [id, c] of Object.entries(now)) {
      check(c.y - 20 > close.y + close.h, `${size.label}: ${id} tab clear of the X`)
    }
    check(card && +card[1] >= 0 && +card[2] >= 0 && +card[1] + +card[3] <= S.css_w + 0.5 && +card[2] + +card[4] <= S.css_h + 0.5,
      `${size.label}: card on screen ${card && card.slice(1).join(',')} in ${S && S.css_w}x${S && S.css_h}`)
    const file = join(out, `${size.label}-${tab}.png`)
    await page.screenshot({ path: file })
    shots.push(file)
  }
  if (!size.touch) {
    const otter = rectFor(P, 'item', 'character:otter')
    if (check(otter, 'member: the owned otter is in the bag')) {
      await tap(otter.x + otter.w / 2, otter.y + otter.h / 2)
      check(await waitFor(P, /^TM_ROOM outfit otter /, 5000), 'member: selecting the otter switches the character in the room')
    }
    P.lines.length = 0
    await page.evaluate(() => { window.__tmBackpack = 'open objects' })
    if (check(await waitFor(P, /^TM_BACKPACK model ready objects/, 5000), 'member: reopens the backpack')) {
      const tabs = tabCentres(P)
      await tap(tabs.outfits.x, tabs.outfits.y)
      check(await waitFor(P, /^TM_BACKPACK model ready outfits/, 5000), 'member: opens the outfits tab')
      const outfit = rectFor(P, 'item', 'costume:tutu')
      if (check(outfit, 'member: the owned outfit is in the bag')) {
        await tap(outfit.x + outfit.w / 2, outfit.y + outfit.h / 2)
        check(await waitFor(P, /^TM_ROOM outfit otter tutu /, 5000), 'member: choosing the outfit equips it in the room')
      }
    }
  }
  console.log(`${size.label}: ${last(P.lines, /^TM_BACKPACK card .*/)?.[0]} | ${last(P.lines, /^TM_BACKPACK tabs .*/)?.[0]}`)
  await context.close()
}

check(errors.length === 0, `no script errors${errors.length ? ': ' + errors.slice(0, 4).join(' | ') : ''}`)
guest = true
{
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  const P = { page, lines: [] }
  page.on('console', (m) => P.lines.push(m.text()))
  await page.goto(`${base}/?nodebug=1`)
  if (check(await waitFor(P, /^TM_MEMBER none/), 'guest: the hall session is signed out')) {
    await page.evaluate(() => { window.__tmBackpack = 'open' })
    if (check(await waitFor(P, /^TM_BACKPACK model guest objects/), 'guest: the backpack opens')) {
      const tabs = tabCentres(P)
      await page.mouse.click(tabs.characters.x, tabs.characters.y, { delay: 120 })
      if (check(await waitFor(P, /^TM_BACKPACK model guest characters/), 'guest: the Characters tab opens')) {
        const cat = rectFor(P, 'item', 'character:cat')
        if (check(cat, 'guest: the free cat is in the bag')) {
          await page.mouse.click(cat.x + cat.w / 2, cat.y + cat.h / 2, { delay: 120 })
          check(await waitFor(P, /^TM_HALL outfit cat /, 5000), 'guest: selecting the cat equips it in the hall')
          const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('tm_slot:anon:outfit') ?? 'null'))
          check(stored?.doc?.character?.v === 'cat', 'guest: the new look is kept on this device')
        }
      }
    }
  }
  await page.close()
}
await browser.close()
server.close()
console.log(`screenshots: ${out} (${shots.length} files)`)
console.log(passed ? 'PASS backpack tabs lab' : 'FAIL backpack tabs lab')
process.exit(passed ? 0 : 1)

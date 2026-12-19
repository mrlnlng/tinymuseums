// Bait shop cards lab: opens Marlow's shop on the test-hooks HTML5 bundle at the shipped desktop
// shapes and sideways-phone shapes (iPhone Safari, DPR 3), on both tabs, as a guest and a member.
// Screenshots are the before/after evidence; the card-box probes are the spacing guard: every card
// section (icon, name, BEST FOR, family bar, rarity pill, price, Buy/never-runs-out) keeps a clear
// gap, stays inside its card, and the whole card is inside the visible panel or its scroll area.
// Usage: node scripts/lab-pond-bait.mjs <bundle-dir> <out-dir>
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'
import { FIX } from './pond-fixture.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-pond-bait')
await mkdir(out, { recursive: true })

// The owner's report is iPhone Safari sideways, DPR 3, ~828x309 css after the tab bar; the other
// three are the shipped iPhone landscape sizes. Desktop is the owner's two review sizes.
const MEDIA = [
  { name: '828x309', width: 828, height: 309, dpr: 3, mobile: true },
  { name: '757x283', width: 757, height: 283, dpr: 3, mobile: true },
  { name: '844x390', width: 844, height: 390, dpr: 3, mobile: true },
  { name: '667x308', width: 667, height: 308, dpr: 3, mobile: true },
  { name: '1280x720', width: 1280, height: 720, dpr: 1, mobile: false },
  { name: '1920x1080', width: 1920, height: 1080, dpr: 1, mobile: false },
]
const TABS = ['bait', 'tools']
const WHO = (process.env.LAB_WHO ?? 'guest,member').split(',').filter(Boolean)
const ONLY = (process.env.LAB_ONLY ?? '').split(',').filter(Boolean)
const MEDIA_RUN = ONLY.length ? MEDIA.filter((v) => ONLY.includes(v.name)) : MEDIA
const PARTS = ['icon', 'name', 'best', 'bar', 'rarity', 'price', 'button', 'note']
const MIN_GAP = 6 // css px between adjacent card sections, all sizes
// The desktop gaps measured on the pre-fix cards at 1920x1080 (layout px): the new stack must not
// close any of them. The phone keeps its approved uniform gap instead.
const DESKTOP_BEFORE_GAP = {
  'icon>name': 4.6, 'name>best': 21.3, 'best>bar': 6.6,
  'bar>rarity': 6.0, 'rarity>price': 5.0, 'price>button': 1.0,
}

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))

let member = 'm-1'
let state = FIX.state(), bounties = FIX.bounties()
function answer(method, path, query) {
  if (path === '/api/events') return { status: 204 }
  if (path === '/api/pond/special') return { json: FIX.special }
  if (path === '/api/pond/feed') return { json: FIX.feed(true) }
  if (path === '/api/pond/leaderboard') return { json: FIX.leaderboard(query.get('board'), query.get('period'), member != null) }
  if (path === '/api/me') return { json: { member: member ? { id: member } : null } }
  if (path === '/api/me/slots') return { json: { slots: {} } }
  if (path === '/api/wallet') return { json: { balance: 5, items: [], bait: {}, today: { coin: 0, games: 0, note: 0 } } }
  if (path === '/api/pond/state') return { json: state }
  if (path === '/api/pond/bounties' && method === 'GET') return { json: bounties }
  if (path === '/api/pond/dex') return { json: FIX.dex }
  if (path.startsWith('/api/pond/')) return { status: 404, json: { error: 'not_found' } }
  return null
}
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname))
  if (path.endsWith('/')) path += 'index.html'
  try {
    if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
    if (path === '/api/hall') return res.writeHead(200, { 'content-type': 'application/json' }).end(hallPage(req.url))
    if (path.startsWith('/api/')) {
      const chunks = []; for await (const c of req) chunks.push(c)
      if (path !== '/api/me' && (!member || req.headers['x-tm-member'] !== member)) return json(res, 401, { error: 'signed_out' })
      const a = answer(req.method, path, new URL(req.url, 'http://x').searchParams)
      return a ? json(res, a.status ?? 200, a.json ?? {}) : json(res, 404, {})
    }
    if (path.startsWith('/pieces/')) { const f = pieceFile(path); if (f) return res.writeHead(200, { 'content-type': 'image/png' }).end(await readFile(f)) }
    let file = join(root, path)
    if (!existsSync(file) && path.startsWith('/assets/')) file = join(app, '../web/public', path)
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(await readFile(file))
  } catch { if (!res.headersSent) res.writeHead(404); res.end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const url = `http://127.0.0.1:${server.address().port}/`

// The card probes (main/pond/panels.gui_script), in layout CSS px: cardrect <id> x y w h,
// cardbox <id> <part> x y w h, scrollbox <clip> content <height>, screen <...> <layout H> <W>.
function parseProbes(lines) {
  const cards = new Map()
  let clip = null, layoutH = null
  for (const l of lines) {
    let m
    if ((m = /^TM_PANEL scrollbox (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) content (-?[\d.]+)/.exec(l))) {
      clip = { x: +m[1], y: +m[2], w: +m[3], h: +m[4], content: +m[5] }
    } else if ((m = /^TM_PANEL screen (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/.exec(l))) {
      layoutH = +m[4]
    } else if ((m = /^TM_PANEL cardrect (\S+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/.exec(l))) {
      const c = cards.get(m[1]) ?? { id: m[1], parts: {} }
      c.rect = { x: +m[2], y: +m[3], w: +m[4], h: +m[5] }
      cards.set(m[1], c)
    } else if ((m = /^TM_PANEL cardbox (\S+) (\S+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/.exec(l))) {
      const c = cards.get(m[1]) ?? { id: m[1], parts: {} }
      c.parts[m[2]] = { x: +m[3], y: +m[4], w: +m[5], h: +m[6] }
      cards.set(m[1], c)
    }
  }
  return { clip, layoutH, cards: [...cards.values()] }
}

const near = (a, b) => Math.abs(a - b) < 0.75
function checkCards(stem, lines, bounds, vp) {
  const { clip, layoutH, cards } = parseProbes(lines)
  const reasons = []
  if (!clip) reasons.push('no scrollbox probe')
  if (!layoutH) reasons.push('no screen probe')
  if (!cards.length) reasons.push('no card probes')
  const factor = layoutH && bounds.h > 0 ? bounds.h / layoutH : 1 // page CSS px per layout px
  const minGap = Math.max(0, MIN_GAP / factor - 0.35)
  let minGapSeen = Infinity, maxBottom = -Infinity, scroll = 0
  for (const l of lines) { const m = /^TM_PANEL scroll (-?[\d.]+)/.exec(l); if (m) scroll = +m[1] }
  const expect = vp.tab === 'bait' ? ['worm', 'shrimp', 'berry', 'cupcake'] : ['net']
  if (cards.length !== expect.length) reasons.push(`expected ${expect.length} cards, probed ${cards.length}`)
  for (const id of expect) if (!cards.some((c) => c.id === id)) reasons.push(`missing ${id} card`)
  for (const c of cards) {
    if (!c.rect) { reasons.push(`${c.id}: no cardrect probe`); continue }
    const parts = PARTS.filter((k) => c.parts[k]).map((k) => [k, c.parts[k]])
    // Phone cards keep the bait family and omit the redundant “Best for” label.
    const missing = PARTS.filter((k) => k !== 'button' && k !== 'note' && !(vp.mobile && k === 'best') && !c.parts[k])
    if (missing.length) reasons.push(`${c.id}: missing ${missing.join(',')} probe`)
    if (!c.parts.button && !c.parts.note) reasons.push(`${c.id}: no Buy or never-runs-out row`)
    for (const [k, r] of parts) {
      if (r.x < c.rect.x - 0.5 || r.x + r.w > c.rect.x + c.rect.w + 0.5) reasons.push(`${c.id}.${k}: outside the card horizontally`)
      if (r.y < c.rect.y - 0.5 || r.y + r.h > c.rect.y + c.rect.h + 0.5) reasons.push(`${c.id}.${k}: outside the card vertically`)
      if (clip && (r.x < clip.x - 0.5 || r.x + r.w > clip.x + clip.w + 0.5)) reasons.push(`${c.id}.${k}: outside the panel horizontally`)
    }
    for (let i = 1; i < parts.length; i++) {
      const [pk, pr] = parts[i - 1], [k, r] = parts[i]
      const gap = r.y - (pr.y + pr.h)
      minGapSeen = Math.min(minGapSeen, gap)
      if (gap < minGap) reasons.push(`${c.id}: ${pk}→${k} gap ${(gap * factor).toFixed(1)} css px (need ${MIN_GAP})`)
      const before = DESKTOP_BEFORE_GAP[`${pk}>${k}`]
      if (!vp.mobile && before !== undefined && gap + 0.3 < before) {
        reasons.push(`${c.id}: ${pk}→${k} gap ${gap.toFixed(1)} is tighter than the old ${before}`)
      }
    }
    if (!vp.mobile) {
      // The FREE ribbon straddles the Worm card's top edge; at rest (scroll 0) it has to be wholly
      // inside the grid's visible clip, not sliced by its top edge.
      if (c.id === 'worm' && !c.parts.free_tab) reasons.push('worm: the FREE ribbon is not probed')
      const tab = c.parts.free_tab
      if (tab && clip && (tab.x < clip.x - 0.5 || tab.x + tab.w > clip.x + clip.w + 0.5 ||
        tab.y < clip.y - 0.5 || tab.y + tab.h > clip.y + clip.h + 0.5)) {
        reasons.push(`worm: FREE ribbon ${tab.y.toFixed(1)}..${(tab.y + tab.h).toFixed(1)} is outside the visible clip ${clip.y.toFixed(1)}..${(clip.y + clip.h).toFixed(1)}`)
      }
    }
    maxBottom = Math.max(maxBottom, c.rect.y + c.rect.h)
    if (clip) {
      if (c.rect.x < clip.x - 0.5 || c.rect.x + c.rect.w > clip.x + clip.w + 0.5) reasons.push(`${c.id}: card outside the panel horizontally`)
      if (c.rect.y < clip.y - 0.5) reasons.push(`${c.id}: card starts above the panel body`)
      if (c.rect.y + c.rect.h > clip.y + clip.content + 0.5) reasons.push(`${c.id}: card bottom ${(c.rect.y + c.rect.h).toFixed(1)} is outside the scroll content ${(clip.y + clip.content).toFixed(1)}`)
    }
  }
  if (clip && clip.content > clip.h + 0.5) {
    const maxScroll = clip.content - clip.h
    if (scroll + 1 < maxScroll) reasons.push(`scroll reaches ${scroll.toFixed(1)} of ${maxScroll.toFixed(1)} px, so the card foot is not reachable`)
  }
  const detail = clip
    ? `${cards.length} cards, min gap ${(minGapSeen * factor).toFixed(1)} css px, card bottom ${maxBottom.toFixed(0)} vs panel ${(clip.y + clip.h).toFixed(0)}, scroll ${clip.content > clip.h ? (clip.content - clip.h).toFixed(0) : 0}`
    : 'no card probes'
  return { reasons, detail }
}

const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] })
let failures = 0
const ok = (name, cond, detail) => { if (!cond) failures++; console.log(`${cond ? 'ok' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`) }

for (const who of WHO) {
  member = who === 'guest' ? null : 'm-1'
  for (const vp of MEDIA_RUN) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.dpr, hasTouch: vp.mobile, isMobile: vp.mobile })
    const page = await ctx.newPage()
    const lines = []
    page.on('console', (m) => lines.push(m.text().trim()))
    page.on('pageerror', (e) => lines.push('PAGEERR ' + e.message))
    const waitLine = async (start, test, ms = 40000) => { const end = Date.now() + ms
      while (Date.now() < end) {
        const hit = lines.slice(start).find((l) => (typeof test === 'string' ? l.startsWith(test) : test(l)))
        if (hit) return hit; await page.waitForTimeout(40)
      } return '' }
    await page.goto(url)
    if (!await waitLine(0, 'TM_ROOM enter hall')) throw new Error(`${who}/${vp.name}: hall did not load`)
    const keepSideways = page.getByRole('button', { name: 'Keep playing sideways' })
    if (await keepSideways.isVisible()) await keepSideways.click()
    await page.evaluate(() => { window.__tmRoom = 'pond' })
    if (!await waitLine(0, 'TM_POND loaded')) throw new Error(`${who}/${vp.name}: pond did not load`)
    await page.waitForTimeout(1200)
    if (await keepSideways.isVisible()) await keepSideways.click()
    const openMark = lines.length
    await page.evaluate(() => { window.__tmPond = 'panel fishmonger' })
    if (!await waitLine(openMark, 'TM_PANEL show fishmonger')) throw new Error(`${who}/${vp.name}: bait shop did not open`)
    if (!await waitLine(openMark, (l) => l.startsWith('TM_PANEL cardrect '))) throw new Error(`${who}/${vp.name}: no card probes`)
    await page.waitForTimeout(500)
    if (await keepSideways.isVisible()) await keepSideways.click()
    const bounds = await page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
    const touch = vp.mobile ? await ctx.newCDPSession(page) : null
    const point = (x, y, layoutH) => ({ x: bounds.x + x * bounds.h / layoutH, y: bounds.y + y * bounds.h / layoutH })
    let start = openMark
    for (const tab of TABS) {
      if (tab === 'tools') {
        const tabMark = lines.length
        const hit = lines.findLast((l) => l.startsWith('TM_PANEL rect shop_tab tools '))
        if (!hit) throw new Error(`${who}/${vp.name}: no Tools tab hitbox`)
        const [x, y, w, h] = hit.split(' ').slice(-4).map(Number)
        const at = point(x + w / 2, y + h / 2, parseProbes(lines).layoutH)
        if (touch) {
          await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] })
          await page.waitForTimeout(100)
          await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        } else {
          await page.mouse.move(at.x, at.y)
          await page.mouse.down()
          await page.waitForTimeout(100)
          await page.mouse.up()
        }
        if (!await waitLine(tabMark, 'TM_PANEL tab tools')) throw new Error(`${who}/${vp.name}: Tools tab did not switch`)
        if (!await waitLine(tabMark, (l) => l.startsWith('TM_PANEL cardrect '))) throw new Error(`${who}/${vp.name}: no Tools card probes`)
        await page.waitForTimeout(400)
        start = tabMark
      }
      const stem = `${who}-${tab}-${vp.name}`
      const batch = lines.slice(start)
      await page.screenshot({ path: join(out, `${stem}.png`) })
      // Drive the content with the input a player uses at that size.
      const pre = parseProbes(batch)
      if (pre.clip && pre.clip.content > pre.clip.h + 0.5) {
        const before = lines.length
        const { x, y, w, h, content } = pre.clip
        const middle = x + w / 2
        if (touch) {
          const travel = h - 24
          const swipes = Math.ceil((content - h) / travel) + 1
          for (let i = 0; i < swipes; i++) {
            const start = point(middle, y + h - 12, pre.layoutH)
            await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })
            await page.waitForTimeout(60)
            for (let step = 1; step <= 8; step++) {
              const at = point(middle, y + h - 12 - travel * step / 8, pre.layoutH)
              await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [at] })
              await page.waitForTimeout(35)
            }
            await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
            await page.waitForTimeout(100)
          }
        } else {
          const at = point(middle, y + h / 2, pre.layoutH)
          await page.mouse.move(at.x, at.y)
          await page.mouse.wheel(0, 1000)
        }
        await page.waitForTimeout(500)
        await page.screenshot({ path: join(out, `${stem}-scrolled.png`) })
        batch.push(...lines.slice(before))
      }
      if (process.env.LAB_BOXES) console.log(`# ${stem} ${JSON.stringify(parseProbes(batch).cards)}`)
      const res = checkCards(stem, batch, bounds, { ...vp, tab })
      ok(stem, res.reasons.length === 0, res.reasons.length ? res.reasons.join('; ') : res.detail)
    }
    await ctx.close()
  }
}
await browser.close(); server.close()
console.log(failures === 0 ? `ok lab-pond-bait: ${WHO.length * MEDIA_RUN.length * TABS.length} scenarios passed` : `FAIL lab-pond-bait: ${failures} failed`)
process.exit(failures === 0 ? 0 : 1)

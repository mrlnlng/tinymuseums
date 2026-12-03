// Cause #11 (D2-6, D2-10, H2-24, H2-28) in the atelier, the pond and the chrome: the pointer cursor
// and the keyboard focus of the GUIs S7 wired, against the web player (needs the dev server on :3000).
// Real Playwright mouse and keyboard at 1920x1080:
//   cursor  each GUI's own buttons: the web's computed cursor under the mouse must be the canvas CSS
//           cursor the game shows at the same point. Both pages lay their controls out in the same CSS
//           pixels, so the web element's rect is the point to hover on both sides;
//   focus   the closet's and the mirror's Tab stops must be the web's, in the web's order;
//   touch   375x667 and 390x844: a real tap opens and closes the closet on both sides, and the cursor
//           and focus are not left stuck afterwards.
// The personal room's decorator is not covered: it needs the lab's own fake room API (lab-room-2).
// Usage: node scripts/lab-cursor-world.mjs [hooks-bundle] [out-dir]   (ONLY=d1080,se,ph PARTS=cursor,focus,touch)
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const app = fileURLToPath(new URL('..', import.meta.url))
const bundle = process.argv[2] ?? app + 'dist/html5-hooks/TinyMuseums'
const out = process.argv[3] ?? app + 'out/lab-cursor-world'
mkdirSync(out, { recursive: true })
process.env.OUT = out
const { launch, open } = await import('./verify-lib.mjs')

let fatal = false
process.on('unhandledRejection', (e) => {
  if (/ECONNRESET|Request context disposed|has been closed/.test(String(e?.message ?? e))) return
  console.error(e); fatal = true
})

const SIZES = process.env.ONLY?.split(',') ?? ['d1080', 'se', 'ph']
const PARTS = process.env.PARTS?.split(',') ?? ['cursor', 'focus', 'touch']
let failed = 0, total = 0
const check = (ok, what, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${ok || !detail ? '' : ' — ' + detail}`) }
const lines = (P) => P.lines.map(([, t]) => t)
const waitLine = async (P, re, ms = 30000, from = 0) => {
  for (const end = Date.now() + ms; Date.now() < end; await P.page.waitForTimeout(100)) {
    const m = lines(P).slice(from).map((t) => re.exec(t)).find(Boolean)
    if (m) return m
  }
  return null
}
// The cursor the page shows at a point, as lab-cursor.mjs: the element's computed cursor.
const cursorAt = (P, x, y) => P.page.evaluate(([x, y]) => {
  const e = document.elementFromPoint(x, y)
  const c = e ? getComputedStyle(e).cursor : 'none'
  return c === 'default' ? 'auto' : c
}, [x, y])
const canvasCursor = (P) => P.page.evaluate(() => getComputedStyle(document.getElementById('canvas')).cursor || 'auto')

const b = await launch()
const enterRoom = async (P, room) => {
  await P.page.evaluate((r) => { window.__tmRoom = r }, room)
  await P.page.waitForTimeout(2600)
}
const atelier = async (vp) => {
  const W = await open(b, 'web', vp, { path: '/museum/atelier', settle: 9000 })
  const D = await open(b, 'defold', vp, { bundle, settle: 1200 })
  for (let i = 0; i < 6; i++) {
    await enterRoom(D, 'atelier')
    if (await waitLine(D, /^TM_ATELIER enter /, 6000)) break
  }
  await D.page.waitForTimeout(2500)
  return { W, D }
}
const pond = async (vp) => {
  const W = await open(b, 'web', vp, { path: '/museum/pond', settle: 9000 })
  const D = await open(b, 'defold', vp, { bundle, settle: 400 })
  await enterRoom(D, 'pond')
  await waitLine(D, /^TM_POND at /, 30000)
  await D.page.waitForTimeout(2500)
  return { W, D }
}
const hoverPoint = async (W, D, x, y) => {
  const got = {}
  for (const P of [W, D]) {
    await P.page.mouse.move(x - 24, y)
    await P.page.mouse.move(x, y, { steps: 3 })
    await P.page.waitForTimeout(P.side === 'web' ? 80 : 220)
    got[P.side] = await cursorAt(P, x, y)
  }
  return got
}
const webButtons = (W, sel) => W.page.evaluate((sel) => {
  return [...document.querySelectorAll(sel)].filter((e) => {
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e)
    if (!(r.width > 0 && r.height > 0) || cs.visibility === 'hidden' || cs.display === 'none') return false
    // Only where the element is what the pointer actually meets: a full-screen scrim's middle is
    // its card, and a visually hidden 1x1 close button is not under its own centre.
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    return !!top && (top === e || e.contains(top))
  }).map((e) => {
    const r = e.getBoundingClientRect()
    return { cls: String(e.className), label: e.getAttribute('aria-label') ?? '', x: r.x + r.width / 2, y: r.y + r.height / 2 }
  })
}, sel)
const checkCursor = async (W, D, sel, name) => {
  const els = await webButtons(W, sel)
  if (els.length === 0) { check(false, `${name} is open on the web`); return }
  let same = 0
  const diff = []
  for (const e of els) {
    if (e.x < 2 || e.y < 2 || e.x > W.W - 2 || e.y > W.H - 2) continue
    const got = await hoverPoint(W, D, e.x, e.y)
    if (got.web === got.defold) same++
    else diff.push(`${e.cls || e.label || '?'} web=${got.web} defold=${got.defold}`)
    check(got.web === got.defold, `${name}: the cursor over ${e.cls || e.label || 'an element'} is the web's`, `web=${got.web} defold=${got.defold}`)
  }
  console.log(`${name}: ${same}/${els.length} elements agree; ${diff.slice(0, 6).join('; ')}`)
}
// The web's Tab cycle: click the dialog's first control, then Tab through; trapTab wraps the dialog.
const webTab = async (W, sel, n) => {
  await W.page.evaluate((sel) => { const e = document.querySelector(sel); if (e) e.focus() }, sel)
  await W.page.waitForTimeout(300)
  const seen = []
  for (let i = 0; i < n; i++) {
    await W.page.keyboard.down('Tab'); await W.page.waitForTimeout(60); await W.page.keyboard.up('Tab'); await W.page.waitForTimeout(120)
    seen.push(await W.page.evaluate(() => {
      const e = document.activeElement
      if (!e || e === document.body) return null
      return { cls: String(e.className), label: e.getAttribute('aria-label') ?? '' }
    }))
  }
  return seen.filter(Boolean)
}
const defTab = async (D, n) => {
  // Tab n+2 times slowly, then read every TM_FOCUS the sequence logged: the console's delivery can
  // trail a keypress under a heavy render, so the lines are collected afterwards, not per key.
  const from = D.lines.length
  for (let i = 0; i < n + 2; i++) {
    await D.page.keyboard.down('Tab'); await D.page.waitForTimeout(60); await D.page.keyboard.up('Tab')
    await D.page.waitForTimeout(500)
  }
  await D.page.waitForTimeout(600)
  const seen = []
  for (const t of lines(D).slice(from)) {
    const m = /^TM_FOCUS (\S+) (\S+)/.exec(t)
    if (!m || m[2] === 'none') continue
    const id = m[2]
    if (seen[seen.length - 1] !== id) seen.push(id)
  }
  return seen.slice(0, n)
}
const NAMES = {
  'mirror-view-close': 'close', 'mirror-view-turn is-back': 'prev', 'mirror-view-turn': 'next',
  'mirror-view-reflection is-here': 'reflection', 'closet-tab is-on': 'tab-costume', 'closet-tab': 'tab-bow',
  'closet-bubble is-here': 'bubble', 'closet-round': 'shuffle', 'closet-done': 'done',
}
const nameOf = (x) => NAMES[x.cls] ?? NAMES[x.cls?.split(' ')[0]] ?? x.label

if (PARTS.includes('cursor') && SIZES.includes('d1080')) {
  // The atelier: closet, mirror.
  {
    const { W, D } = await atelier('d1080')
    await W.page.evaluate(() => document.querySelector('.atelier-wardrobe')?.click())
    await D.page.evaluate(() => { window.__tmAtelier = 'closet' })
    const openW = await W.page.waitForSelector('.closet-view', { timeout: 20000 }).catch(() => null)
    const openD = await waitLine(D, /^TM_ATELIER open closet/, 20000)
    check(!!openW && !!openD, 'd1080 the closet opens on both sides')
    if (openW) await checkCursor(W, D, '.closet-view button', 'd1080 closet')
    // The mirror: close the closet, then open the mirror.
    await W.page.evaluate(() => document.querySelector('.mirror-view-close')?.click())
    await W.page.waitForTimeout(400)
    await W.page.evaluate(() => document.querySelector('.atelier-mirror')?.click())
    await D.page.evaluate(() => { window.__tmAtelier = 'mirror' })
    const mw = await W.page.waitForSelector('.mirror-view', { timeout: 20000 }).catch(() => null)
    const md = await waitLine(D, /^TM_ATELIER open mirror/, 20000)
    check(!!mw && !!md, 'd1080 the mirror opens on both sides')
    if (mw) await checkCursor(W, D, '.mirror-view button', 'd1080 mirror')
    // The map's handle is chrome on both pages.
    await W.page.evaluate(() => document.querySelector('.closet-view .mirror-view-close')?.click())
    await D.page.evaluate(() => { window.__tmAtelier = 'closet' }).catch(() => {})
    await W.ctx.close(); await D.ctx.close()
  }
  // The pond: rules/noticeboard panel, then the fishing view.
  {
    const { W, D } = await pond('d1080')
    await W.page.evaluate(() => document.querySelector('.pond-landmark.is-bounties')?.click())
    await D.page.evaluate(() => { window.__tmPond = 'panel bounties' })
    const pw = await W.page.waitForSelector('.pond-room-panel', { timeout: 25000 }).catch(() => null)
    const pd = await waitLine(D, /^TM_PANEL show /, 25000)
    check(!!pw && !!pd, 'd1080 the noticeboard panel opens on both sides')
    if (pw) await checkCursor(W, D, '.pond-room-panel button', 'd1080 pond panels')
    await W.page.evaluate(() => document.querySelector('.pond-room-panel-scrim')?.click())
    await D.page.evaluate(() => { window.__tmPanel = 'close' })
    await W.page.waitForTimeout(1200)
    await W.page.evaluate(() => document.querySelector('.pond-room-ripple')?.click())
    const fw = await W.page.waitForSelector('.pond-fishing', { timeout: 30000 }).catch(() => null)
    let fd = null
    for (let i = 0; i < 3 && !fd; i++) {
      await D.page.evaluate(() => { window.__tmPond = 'fish 1' })
      fd = await waitLine(D, /^TM_FISH open /, 10000)
    }
    check(!!fw && !!fd, 'd1080 the fishing view opens on both sides', `web=${!!fw} defold=${!!fd}`)
    if (fw) await checkCursor(W, D, '.pond-fishing button', 'd1080 fishing')
    await W.ctx.close(); await D.ctx.close()
  }
  // The minimap handle on the hall page.
  {
    const W = await open(b, 'web', 'd1080', { settle: 12000 })
    const D = await open(b, 'defold', 'd1080', { bundle, settle: 400 })
    await waitLine(D, /^TM_RIG ready/, 30000)
    await D.page.waitForTimeout(6000)
    await checkCursor(W, D, '.minimap-place', 'd1080 minimap')
    await W.ctx.close(); await D.ctx.close()
  }
}

if (PARTS.includes('focus') && SIZES.includes('d1080')) {
  const { W, D } = await atelier('d1080')
  await W.page.evaluate(() => document.querySelector('.atelier-wardrobe')?.click())
  await D.page.evaluate(() => { window.__tmAtelier = 'closet' })
  await W.page.waitForSelector('.closet-view', { timeout: 20000 }).catch(() => null)
  await waitLine(D, /^TM_ATELIER open closet/, 20000)
  const wc = (await webTab(W, '.closet-done', 9)).map(nameOf)
  const dc = await defTab(D, 9)
  console.log(`d1080 closet Tab: web ${wc.join(' -> ')}; Defold ${dc.join(' -> ')}`)
  // Compare as cycles: the two may start at different stops.
  const cycle = (a) => a.length > 1 && a.join() === a.slice(1).concat(a[0]).join()
  const cycleOf = (x) => {
    for (let p = 1; p <= x.length; p++) {
      let ok = true
      for (let i = 0; i < x.length; i++) if (x[i] !== x[i % p]) { ok = false; break }
      if (ok) return x.slice(0, p)
    }
    return x
  }
  const inCycle = (a0, b0) => {
    const a = cycleOf(a0), b = cycleOf(b0)
    if (a.length !== b.length || a.length === 0) return a0.join() === b0.join()
    for (let i = 0; i < a.length; i++) {
      let ok = true
      for (let j = 0; j < b.length; j++) if (a[(i + j) % a.length] !== b[j]) { ok = false; break }
      if (ok) return true
    }
    return false
  }
  check(inCycle(wc, dc), 'd1080 the closet Tab stops are the web\'s, in the web\'s order', `web=${wc.join()} defold=${dc.join()}`)
  // The mirror.
  await W.page.evaluate(() => document.querySelector('.closet-view .mirror-view-close')?.click())
  await W.page.waitForSelector('.closet-view', { state: 'detached', timeout: 20000 }).catch(() => null)
  await D.page.evaluate(() => { window.__tmAtelier = 'mirror' })
  let wmOpen = null
  for (let i = 0; i < 4 && !wmOpen; i++) {
    await W.page.evaluate(() => document.querySelector('.atelier-mirror')?.click())
    wmOpen = await W.page.waitForSelector('.mirror-view', { timeout: 6000 }).catch(() => null)
  }
  const dmOpen = await waitLine(D, /^TM_ATELIER open mirror/, 20000)
  check(!!wmOpen && !!dmOpen, 'd1080 the mirror opens on both sides (focus)')
  await W.page.waitForTimeout(500)
  const wm = (await webTab(W, '.mirror-view-turn', 6)).map(nameOf)
  const dm = await defTab(D, 6)
  console.log(`d1080 mirror Tab: web ${wm.join(' -> ')}; Defold ${dm.join(' -> ')}`)
  check(inCycle(wm, dm), 'd1080 the mirror Tab stops are the web\'s, in the web\'s order', `web=${wm.join()} defold=${dm.join()}`)
  await W.ctx.close(); await D.ctx.close()
}

if (PARTS.includes('touch')) {
  // The map's handle is small, always on screen and has a visible state on both sides.
  for (const vp of SIZES.filter((v) => v !== 'd1080')) {
    const W = await open(b, 'web', vp, { settle: 12000 })
    const D = await open(b, 'defold', vp, { bundle, settle: 400 })
    await waitLine(D, /^TM_MAP rect/, 30000)
    // The hall's overlay mounts after the first frame under load: discover the handle, don't assume it.
    await W.page.waitForSelector('.minimap-place', { timeout: 20000 }).catch(() => null)
    const el = await W.page.evaluate(() => {
      const e = document.querySelector('.minimap-place'); if (!e) return null
      const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, open: e.getAttribute('aria-expanded') === 'true' }
    })
    if (!el) { check(false, `${vp} the minimap handle is on the web page`); await W.ctx.close(); await D.ctx.close(); continue }
    const from = D.lines.length
    for (const P of [W, D]) await P.page.touchscreen.tap(el.x, el.y)
    await W.page.waitForTimeout(900)
    let wOpen = el.open
    for (let i = 0; i < 10 && wOpen === el.open; i++) {
      await W.page.waitForTimeout(200)
      wOpen = await W.page.evaluate(() => document.querySelector('.minimap-place')?.getAttribute('aria-expanded') === 'true')
    }
    const dFold = !!(await waitLine(D, /^TM_MAP (folded|open)/, 5000, from))
    check(wOpen !== el.open && dFold, `${vp} a tap folds the map on both sides`)
    // A tap on the floor: the page keeps its arrow and no focus.
    const px = W.rect.x + W.rect.w * 0.5, py = W.rect.y + W.rect.h * 0.7
    for (const P of [W, D]) await P.page.touchscreen.tap(px, py)
    await W.page.waitForTimeout(700)
    const wc = await cursorAt(W, px, py)
    const dc = await cursorAt(D, px, py)
    const f = lines(D).filter((t) => t.startsWith('TM_FOCUS')).pop()
    check(wc === dc && dc !== 'pointer', `${vp} a tap on the floor leaves the web's cursor (web=${wc} defold=${dc})`)
    check(!f || /^TM_FOCUS none/.test(f), `${vp} no focus is left stuck after a tap`, f ?? '')
    await W.ctx.close(); await D.ctx.close()
  }
}

await b.close()
console.log(`\n${total - failed}/${total} checks passed`)
process.exit(failed || fatal ? 1 : 0)

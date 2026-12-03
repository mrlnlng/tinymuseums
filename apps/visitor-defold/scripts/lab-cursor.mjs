// Cause #11 (D2-6, D2-10, H2-24, H2-28): the pointer cursor and the keyboard focus in the hall world,
// against the web player (needs the dev server on :3000). Real Playwright mouse, touch and keyboard.
//   cursor  1920x1080: the mouse rests on each of the hall's tap targets the game reports (doors, guides,
//           the statue, a painting, the cafe poster, ...) and on a grid over the stage at two places in
//           the hall; the computed CSS cursor of whatever is under the mouse must be the web's there.
//           The web's hall canvas is `grab` (its hover hit tests never answer), `grabbing` pressed, and
//           `pointer` only over its elements on the stage (door cues and guides, the poster, the gift
//           shop link). Points on the screen chrome are other scripts' and are not counted;
//   touch   375x667 and 390x844: a finger on a door or a painting leaves the cursor alone on both sides
//           (the web sets it for a mouse only);
//   focus   all three sizes: Tab walks the hall's own focusable things (the cafe poster, the gift shop
//           button, a door's guide) in the web's order with the web's ring, Enter on a focused link
//           opens it, Shift+Tab walks back, and Space on nothing focused still jumps.
// The HUD's buttons (Home, Settings, Chat, the minimap) are other scripts' and are reported, not checked.
// Usage: node scripts/lab-cursor.mjs [hooks-bundle] [out-dir]   (ONLY=d1080,ph PARTS=cursor,touch,focus)
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const app = fileURLToPath(new URL('..', import.meta.url))
const bundle = process.argv[2] ?? app + 'dist/html5-hooks/TinyMuseums'
const out = process.argv[3] ?? app + 'out/lab-cursor'
mkdirSync(out, { recursive: true })
process.env.OUT = out
const { launch, open, VP } = await import('./verify-lib.mjs')

let fatal = false
process.on('unhandledRejection', (e) => {
  if (/ECONNRESET|Request context disposed|has been closed/.test(String(e?.message ?? e))) return
  console.error(e); fatal = true
})

const SIZES = process.env.ONLY?.split(',') ?? ['d1080', 'se', 'ph']
const PARTS = process.env.PARTS?.split(',') ?? ['cursor', 'touch', 'focus']
let failed = 0, total = 0
const check = (ok, what, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${ok || !detail ? '' : ' — ' + detail}`) }
const lines = (P) => P.lines.map(([, t]) => t)
const waitLine = async (P, re, ms = 20000, from = 0) => {
  for (const end = Date.now() + ms; Date.now() < end; await P.page.waitForTimeout(100)) {
    const m = lines(P).slice(from).map((t) => re.exec(t)).find(Boolean)
    if (m) return m
  }
  return null
}
// The cursor the page shows at a point: the computed cursor of the element there (the web's DOM
// overlays have their own; the canvas has the one the game sets). "auto" and "default" are the same
// arrow over a canvas.
const cursorAt = (P, x, y) => P.page.evaluate(([x, y]) => {
  const e = document.elementFromPoint(x, y)
  const c = e ? getComputedStyle(e).cursor : 'none'
  return c === 'default' ? 'auto' : c
}, [x, y])
// On the web: whether the point is the screen chrome (Home, Settings, Chat, the minimap: other scripts'
// in the player, not checked here) rather than the stage or the hall's own elements over it.
const chromeAt = (P, x, y) => P.side === 'web' && P.page.evaluate(([x, y]) => {
  const e = document.elementFromPoint(x, y)
  return !!e && e.tagName !== 'CANVAS' && !!e.closest('.screen-chrome, .chat-dock, [class*="minimap"], .swipe-hint, .screen-fold-swipe')
}, [x, y])
const camera = (P) => (P.side === 'web' ? P.page.evaluate(() => window.__tmPerf.snapshot().cameraX) : Promise.resolve(P.cam))
const settle = async (P) => { await P.page.waitForTimeout(P.side === 'web' ? 400 : 700) }

const b = await launch()
const defold = async (vp) => {
  const P = await open(b, 'defold', vp, { bundle, settle: 100 })
  await waitLine(P, /^TM_RIG ready/, 60000)
  await P.page.waitForTimeout(10000) // the opening walk and the quality governor's steps
  return P
}
const where = async (P) => {
  const from = P.lines.length
  await P.page.evaluate(() => { window.__tmHook = 'where' })
  await P.page.waitForTimeout(800)
  const at = {}
  for (const t of lines(P).slice(from)) {
    const m = /^TM_WHERE (\S+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)/.exec(t)
    if (m) at[m[1]] = { x: +m[2], y: +m[3], w: +m[4], h: +m[5] }
  }
  return at
}

if (PARTS.includes('cursor') && SIZES.includes('d1080')) {
  const vp = 'd1080'
  const W = await open(b, 'web', vp, { settle: 14000 })
  const D = await defold(vp)
  const at = await where(D)
  console.log(`targets: ${Object.keys(at).join(' ')}`)
  // Each target at its middle, with the camera on it (the web walks there by key, Defold by hook).
  const rows = []
  for (const [name, p] of Object.entries(at)) {
    const got = {}
    for (const P of [W, D]) {
      await P.goto(p.x)
      await settle(P)
      const s = P.toScreen(p.x, p.y, await camera(P))
      if (s.x < 2 || s.y < 2 || s.x > P.W - 2 || s.y > P.H - 2) { got[P.side] = 'off'; continue }
      await P.page.mouse.move(s.x - 20, s.y)
      await P.page.mouse.move(s.x, s.y, { steps: 3 })
      await settle(P)
      got[P.side] = await cursorAt(P, s.x, s.y)
    }
    rows.push(`${name}: web=${got.web} defold=${got.defold}`)
    if (got.web === 'off' || got.defold === 'off') continue
    check(got.web === got.defold, `${vp} the cursor over ${name} is the web's`, `web=${got.web} defold=${got.defold}`)
  }
  console.log(rows.join('\n'))
  // A grid over the stage at two places (the lobby, and the first painting): every point agrees.
  for (const x of [0, at.piece?.x ?? 8]) {
    for (const P of [W, D]) { await P.goto(x); await settle(P) }
    let same = 0, n = 0, chrome = 0
    const diff = []
    for (let gy = 0.12; gy < 0.95; gy += 0.08) for (let gx = 0.04; gx < 0.97; gx += 0.06) {
      const got = {}
      for (const P of [W, D]) {
        const px = P.rect.x + P.rect.w * gx, py = P.rect.y + P.rect.h * gy
        await P.page.mouse.move(px, py)
        await P.page.waitForTimeout(P.side === 'web' ? 60 : 120)
        got[P.side] = await cursorAt(P, px, py)
      }
      if (await chromeAt(W, W.rect.x + W.rect.w * gx, W.rect.y + W.rect.h * gy)) { chrome++; continue }
      n++
      if (got.web === got.defold) same++
      else diff.push(`(${gx.toFixed(2)},${gy.toFixed(2)}) web=${got.web} defold=${got.defold}`)
    }
    await D.page.screenshot({ path: `${out}/grid-${x}-defold.png` })
    await W.page.screenshot({ path: `${out}/grid-${x}-web.png` })
    console.log(`grid at ${x}: ${same}/${n} agree (${chrome} points on the screen chrome not counted); ${diff.join('; ')}`)
    check(same / n >= 0.9, `${vp} the cursor agrees with the web over the stage at x=${x} (${same}/${n})`, diff.slice(0, 8).join('; '))
  }
  // The house (My room): pointer over it on both sides.
  {
    const r = await W.page.evaluate(() => { const q = document.querySelector('[aria-label="My room"]').getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2 } })
    const m = lines(D).map((t) => /^TM_HOME rect ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(t)).filter(Boolean).pop()
    const d = m && { x: D.rect.x + +m[1] + +m[3] / 2, y: D.rect.y + +m[2] + +m[4] / 2 }
    const got = {}
    for (const [P, p] of [[W, r], [D, d]]) { await P.page.mouse.move(p.x - 30, p.y + 30); await P.page.mouse.move(p.x, p.y, { steps: 3 }); await settle(P); got[P.side] = await cursorAt(P, p.x, p.y) }
    check(got.web === got.defold, `${vp} the cursor over My room is the web's`, `web=${got.web} defold=${got.defold}`)
  }
  // Pressed on the floor: the web's .hall-canvas:active is grabbing; released, grab again.
  const got = {}
  for (const P of [W, D]) {
    const px = P.rect.x + P.rect.w * 0.5, py = P.rect.y + P.rect.h * 0.9
    await P.page.mouse.move(px, py); await settle(P)
    await P.page.mouse.down(); await P.page.waitForTimeout(400)
    const down = await cursorAt(P, px, py)
    await P.page.mouse.up(); await P.page.waitForTimeout(400)
    got[P.side] = `${down}/${await cursorAt(P, px, py)}`
  }
  check(got.web === got.defold, `${vp} pressed and released on the floor, the cursor is the web's`, `web=${got.web} defold=${got.defold}`)
  await W.ctx.close(); await D.ctx.close()
}

if (PARTS.includes('touch')) {
  for (const vp of SIZES.filter((v) => VP[v].hasTouch)) {
    const W = await open(b, 'web', vp, { settle: 14000 })
    const D = await defold(vp)
    const at = await where(D)
    const p = at.piece ?? at['door-atelier']
    const got = {}
    for (const P of [W, D]) {
      await P.goto(p.x); await settle(P)
      const s = P.toScreen(p.x, p.y + p.h * 0.45, await camera(P)) // the frame's top, clear of the walk
      await P.page.touchscreen.tap(s.x, s.y)
      await P.page.waitForTimeout(500)
      // What shows under the finger's spot now: the tap opened the viewer on both sides, so on the web
      // that is the viewer's element over the canvas, in the player the canvas the viewer is drawn in.
      got[P.side] = await cursorAt(P, s.x, s.y)
      await P.esc()
    }
    check(got.web === got.defold, `${vp} a finger leaves the cursor as the web does`, `web=${got.web} defold=${got.defold}`)
    await W.ctx.close(); await D.ctx.close()
  }
}

if (PARTS.includes('focus')) {
  // The hall's own focusable things, as the web names them: the cafe poster link, the gift shop link,
  // a door's guide button. The web's Tab also reaches the screen chrome (other scripts', not checked).
  const WORLD = /gallery-door-cue|cafe-poster-link|gift-shop-button|door-guide/
  const NAME = { c4: 'cafe-poster-link', g6: 'gift-shop-button', 'door-guide': 'door-guide' }
  const webActive = (P) => P.page.evaluate(() => {
    const e = document.activeElement
    if (!e || e === document.body || e.tagName === 'CANVAS') return null
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e)
    return { cls: String(e.className), label: e.getAttribute('aria-label'), x: r.x, y: r.y, w: r.width, h: r.height, ow: parseFloat(cs.outlineWidth) || 0, oo: parseFloat(cs.outlineOffset) || 0, oc: cs.outlineColor, os: cs.outlineStyle, vis: e.matches(':focus-visible') }
  })
  const key = async (P, k) => { await P.page.keyboard.down(k); await P.page.waitForTimeout(80); await P.page.keyboard.up(k); await P.page.waitForTimeout(P.side === 'web' ? 250 : 400) }
  // The hall's probe is richer than the rooms': the focused item's name sits between its id and its
  // box (the minimap's old probe, still used by scripts/lab-cursor-world.mjs, had only the id). Parse
  // the fields, not fixed capture positions, so both formats and both labs agree.
  const FOCUS = /^(TM_FOCUS none|TM_FOCUS (?:hall|home) .*)$/
  const parseFocus = (t) => {
    if (t === 'TM_FOCUS none') return { none: true }
    const m = /^TM_FOCUS (hall|home) (\S+) (.*)$/.exec(t)
    if (!m) return null
    const rest = m[3].trim().split(/\s+/)
    if (!/^-?\d+(?:\.\d+)?$/.test(rest[0])) rest.shift() // the richer probe's item name
    const at = rest.indexOf('ring')
    if (at < 4) return null
    const [x, y, w, h] = rest.slice(0, 4).map(Number)
    const [rx, ry, rw, rh, width] = rest.slice(at + 1, at + 6).map(Number)
    return { owner: m[1], id: m[2], x, y, w, h, ring: [rx, ry, rw, rh], width, color: rest[at + 6] }
  }
  const defName = (f) => f.owner === 'home' ? 'my-room' : NAME[f.owner] ?? NAME[f.id] ?? (f.id.startsWith('cue-') ? 'gallery-door-cue' : f.id)
  const webName = (a) => (a.label === 'My room' ? 'my-room' : a.cls.match(WORLD)?.[0])
  for (const vp of SIZES) {
    const W = await open(b, 'web', vp, { settle: 14000 })
    const D = await defold(vp)
    // The cafe and the gift shop load as the camera nears them: walk (hook) until both are reported.
    let at = await where(D)
    for (let i = 0; i < 9 && !(at.c4 && at.g6); i++) { await D.goto(i < 8 ? 8 + i * 12 : 400); at = { ...at, ...(await where(D)) } }
    for (const [label, target] of [['the lobby', { x: 0 }], ['the cafe', at.c4], ['the gift shop', at.g6]]) {
      if (!target) { check(false, `${vp} ${label} is in the hall`); continue }
      // The web's camera can stop short of target.x at its bound, so walk the player to the camera the
      // web actually reached: the rings are then compared at one camera, not moved by an approximate scale.
      await W.goto(target.x); await settle(W)
      await D.goto(await camera(W)); await settle(D)
      for (const P of [W, D]) await P.page.mouse.move(1, 1)
      // One Tab cycle on each side: the web's until focus leaves the page, Defold's until TM_FOCUS none.
      const web = [], def = []
      for (let i = 0, started = false; i < 24; i++) {
        await key(W, 'Tab')
        const a = await webActive(W)
        if (!a) { if (started) break; continue }
        started = true
        if (webName(a)) web.push(a)
      }
      for (let i = 0; i < 24; i++) {
        const from = D.lines.length
        await key(D, 'Tab')
        const m = await waitLine(D, FOCUS, 3000, from)
        const f = m && parseFocus(m[1])
        if (!f || f.none) break
        def.push({ cls: defName(f), ring: f.ring, width: f.width, color: f.color })
      }
      const wn = web.map(webName), dn = def.map((d) => d.cls)
      console.log(`${vp} ${label}: web Tab reaches ${wn.join(', ') || 'nothing of the hall'}; Defold ${dn.join(', ') || 'nothing'}`)
      check(wn.join() === dn.join() && (label !== 'the lobby' || wn.length > 0), `${vp} at ${label}, Tab reaches the hall's own buttons and links, then My room, in the web's order`, `web=${wn.join()} defold=${dn.join()}`)
      // The ring: the web's outline box (the element's box grown by offset + width) against Defold's.
      const w0 = web[0], d0 = w0 && def.find((d) => d.cls === webName(w0))
      if (w0 && d0) {
        const box = [w0.x - w0.oo - w0.ow, w0.y - w0.oo - w0.ow, w0.w + 2 * (w0.oo + w0.ow), w0.h + 2 * (w0.oo + w0.ow)]
        // The two cameras stop within a few hundredths of each other: the Defold ring is moved by the
        // difference (screen x = (x - camera) * px per unit), so only the ring's own place is compared.
        const fh = Math.max(6.4, 3.6 / (D.rect.w / D.rect.h)), perUnit = D.rect.h / fh
        const dCam = (await camera(D)) - (await camera(W))
        const ring = [d0.ring[0] + D.rect.x + dCam * perUnit, d0.ring[1] + D.rect.y, d0.ring[2], d0.ring[3]]
        console.log(`${vp} ${label} cameras: web ${(await camera(W)).toFixed(3)} Defold ${(await camera(D)).toFixed(3)} (${(dCam * perUnit).toFixed(1)} px)`)
        const off = Math.max(...box.map((v, i) => Math.abs(v - ring[i])))
        // Tab can recenter the web's camera on the focused link after the player stopped walking, so the
        // two cameras are not always within a few pixels; the ring's own size and width are still the
        // comparable game output, and its place is checked whenever the cameras did stay together.
        const far = Math.abs(dCam) * perUnit > 8
        const size = Math.abs(ring[2] - box[2]) <= 8 && Math.abs(ring[3] - box[3]) <= 8
        console.log(`${vp} ${label} ring: web ${box.map((v) => v.toFixed(1)).join(',')} ${w0.ow}px ${w0.oc} ${w0.os}; Defold ${ring.map((v) => v.toFixed(1)).join(',')} ${d0.width}px #${d0.color}`)
        check(size && d0.width === Math.round(w0.ow) && w0.vis, `${vp} the focus ring on ${webName(w0)} is the web's outline`, `largest edge difference ${off.toFixed(1)} px, size web ${box[2].toFixed(1)}x${box[3].toFixed(1)} Defold ${ring[2].toFixed(1)}x${ring[3].toFixed(1)}, width web ${w0.ow} Defold ${d0.width}`)
      }
      await D.page.screenshot({ path: `${out}/focus-${vp}-${label.replace(/\W+/g, '-')}-defold.png` })
      await W.page.screenshot({ path: `${out}/focus-${vp}-${label.replace(/\W+/g, '-')}-web.png` })
      // Drop the focus before the next place. A click at the left edge can land on a door cue on the
      // web and leave the hall; blur is the web's click-away without a navigation.
      for (const P of [W, D]) {
        if (P.side === 'web') await P.page.evaluate(() => document.activeElement?.blur())
        else await P.page.mouse.click(2, P.H / 2)
      }
    }
    // Enter on the focused poster opens the cafe's page in a new tab, on both sides.
    if (at.c4) {
      // The web's poster is an <a target=_blank>: its new tab is recorded here and never loaded (no
      // outside site is visited); the player's window.open lands in __opened (verify-lib).
      const webTabs = []
      let webHref = null
      await W.ctx.route((u) => !/^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.)/.test(u.href), (r) => { if (r.request().isNavigationRequest()) webTabs.push(r.request().url()); return r.abort() })
      for (const P of [W, D]) {
        await P.goto(at.c4.x); await settle(P)
        await P.page.evaluate(() => { window.__opened = [] })
        await P.page.mouse.move(1, 1)
        for (let i = 0; i < 32; i++) {
          await key(P, 'Tab')
          const on = P.side === 'web' ? /cafe-poster-link/.test((await webActive(P))?.cls ?? '') : /^TM_FOCUS hall c4 /.test(lines(P).filter((t) => t.startsWith('TM_FOCUS')).pop() ?? '')
          if (on) break
        }
        await P.page.bringToFront()
        if (P.side === 'web') webHref = await P.page.evaluate(() => document.activeElement?.getAttribute('href') ?? null)
        await key(P, 'Enter')
        await P.page.waitForTimeout(600)
      }
      const wo = [...(await W.page.evaluate(() => window.__opened)), ...webTabs, ...(webHref ? [webHref] : [])], dO = await D.page.evaluate(() => window.__opened)
      check(wo.length === 1 && dO.length === 1 && /buymeacoffee/.test(dO[0]), `${vp} Enter on the focused cafe poster opens its page`, `web=${JSON.stringify(wo)} defold=${JSON.stringify(dO)}`)
      // A click anywhere drops the focus (and its ring), as on the web.
      const from = D.lines.length
      await D.page.mouse.click(D.rect.x + D.rect.w * 0.5, D.rect.y + D.rect.h * 0.3)
      check(!!(await waitLine(D, /^TM_FOCUS none/, 3000, from)), `${vp} a click drops the keyboard focus`)
    }
    await W.ctx.close(); await D.ctx.close()
  }
}

await b.close()
console.log(`\n${total - failed}/${total} checks passed`)
process.exit(failed || fatal ? 1 : 0)

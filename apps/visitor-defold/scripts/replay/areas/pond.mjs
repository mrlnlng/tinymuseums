// Pond findings P2-1..P2-18 (report: out/parity-audit-2/pond/REPORT.md). The pond API is the audit's fixture
// (pond-lib-a3.mjs) routed into both sides; Defold reaches the pond through the hall (the frog guide's door).
// Where the web draws a control is read from the web DOM on a throwaway page and the same screen point is
// pressed on both sides after the same arrow-key walk (camera equal on both sides, see run.mjs).
import { sleep, waitLine, tapAt, mouseTap, measure, boxes, centre, touchOrMouse, lines, cam, walkTo } from '../lib-a3.mjs'
import { pondOn, enterPond } from '../pond-lib-a3.mjs'

const ALL = ['d1080', 'se', 'ph']
const map = (bx) => Object.fromEntries(bx.filter((b) => b.width > 0 && b.label).map((b) => [b.label, { ...centre(b), w: b.width, h: b.height, cls: b.cls }]))
const here = (P) => boxes(P.page, 'button, [role=button], a, input').then(map)
const find = (m, re, what = String(re)) => { const e = Object.entries(m ?? {}).find(([k]) => re.test(k)); if (!e) throw new Error(`the web draws no control matching ${what}; it draws: ${Object.keys(m ?? {}).slice(0, 25).join(" | ")}`); return e[1] }
// The pond's controls are canvas hit tests, not DOM clicks (the buttons are pointer-events: none), and
// the hall door can stand over the noticeboard. Aim at the part of the target's own box that no other
// control covers, so the canvas picks the target rather than its neighbour.
const aim = (m, re, what) => {
  const e = Object.entries(m ?? {}).find(([k]) => re.test(k))
  if (!e) return find(m, re, what)
  const [label, t] = e
  const others = Object.entries(m).filter(([k]) => k !== label).map(([, v]) => v)
  const hit = (c, o, pad = 4) => c.x > o.x - o.w / 2 - pad && c.x < o.x + o.w / 2 + pad && c.y > o.y - o.h / 2 - pad && c.y < o.y + o.h / 2 + pad
  for (const [fx, fy] of [[0.5, 0.5], [0.75, 0.5], [0.25, 0.5], [0.75, 0.3], [0.75, 0.7], [0.5, 0.25], [0.5, 0.75], [0.9, 0.5]]) {
    const c = { x: t.x + (fx - 0.5) * t.w, y: t.y + (fy - 0.5) * t.h }
    if (!others.some((o) => hit(c, o))) return c
  }
  return { x: t.x, y: t.y }
}
const esc = async (P) => { await P.page.keyboard.down('Escape'); await sleep(110); await P.page.keyboard.up('Escape'); await sleep(1300) }
// The web loads /museum/pond and stands by the bait shop; Defold comes through the hall door at the left end.
// Holding left to the bound puts both cameras at the same start (walking into a door does not use it: that needs a tap).
const inPond = (P) => P.page.evaluate(() => !!document.querySelector('.pond-landmark')).catch(() => false)
const enter = async (P) => {
  await enterPond(P)
  if (P.side === 'web') {
    // The dev server can hand back the hall while the pond route is still compiling; wait for the pond
    // and load it once more if the first navigation lost that race (the measurement page is a real page too).
    for (let i = 0; i < 30 && !(await inPond(P)); i++) await sleep(500)
    if (!(await inPond(P))) { console.log(`pond replay: ${P.page.url()} was not the pond; loading it again`); await load(P, '/museum/pond', '', 15000) }
    for (let i = 0; i < 20 && !(await inPond(P)); i++) await sleep(500)
  }
  await P.page.keyboard.down('ArrowLeft'); await sleep(8000); await P.page.keyboard.up('ArrowLeft'); await sleep(1500)
}
const walk = async (P, n) => { for (let i = 0; i < n; i++) { await P.page.keyboard.down('ArrowRight'); await sleep(1000); await P.page.keyboard.up('ArrowRight'); await sleep(600) } await sleep(2200) }
const press = async (P, m, re, hold = 120, after = 1800) => { const c = aim(m, re); await tapAt(P, c.x, c.y, hold); await sleep(after) }
// Open fishing by pressing the web's "Fish at spot 1" point. The pond cameras frame differently (Defold keeps the
// visitor centred), so on Defold a miss is closed and one more step walked, until the game logs TM_POND fish.
async function fish(P, S, ev, after = 3000) {
  const spot = S.spotRe ?? /Fish at spot 1/
  for (let k = 0; ; k++) {
    const m = P.lines.length; await press(P, S.base, spot, 120, after)
    if (P.side === 'web' || await waitLine(P, /^TM_POND fish /, 500, m)) { if (k) ev.note(`Defold opened fishing after ${k} extra 1 s step(s) right: the same screen point was elsewhere`); return }
    if (k === 6) { ev.note('Defold never opened fishing at the web\'s fishing spot (6 extra steps)'); return }
    await esc(P); await walk(P, 1)
  }
}
const cursorAt = (P, x, y) => P.page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? getComputedStyle(e).cursor + ' on <' + e.tagName.toLowerCase() + '>' : 'none' }, [x, y])

// Walk (1 s holds) until the web shows a control matching `re` clear of the edges; returns the walk count.
// kind: 'home' (no walk), 'shop' (bait shop), 'journal' (fish journal), 'spot' (fishing spot 1), 'board'.
const TARGET = { shop: /Bait shop/, journal: /Fish journal/, spot: /Fish at spot \d/, board: /Noticeboard/ }
const PANEL_LOG = { shop: 'fishmonger', journal: 'fishdex', board: 'bounties' }
// A panel is open on the web when its dialog exists; on Defold when the room prints TM_POND panel <kind>.
const panelUp = async (P, kind) => P.side === 'web'
  ? P.page.evaluate(() => !!document.querySelector('.pond-room-panel'))
  : lines(P).some((t) => new RegExp('^TM_POND panel ' + PANEL_LOG[kind]).test(t))
const stage = (P, kind, o = {}) => measure(P, `pond:${kind}:${o.member === false ? 'guest' : 'member'}`, async (P2) => {
  await enter(P2)
  console.log(`pond stage ${P.side} ${P.vp} ${kind}: ${P2.page.url()} landmarks=${await P2.page.evaluate(() => document.querySelectorAll('.pond-landmark').length)}`)
  let n = 0, spotKey = null
  if (kind !== 'home') for (; n < 16; n++) {
    const m = await here(P2), hit = Object.entries(m).find(([k, v]) => TARGET[kind].test(k) && !(kind === 'spot' && /is-taken/.test(v.cls || '')))
    const t = hit?.[1]
    // The pond's own door to the hall can stand over the notice board; only stop when the target is
    // not covered by another control (elementFromPoint is the web's own hit test).
    const clear = t && await P2.page.evaluate(([x, y, label]) => {
      const e = document.elementFromPoint(x, y), b = e?.closest('button, [role=button], a')
      if (!b) return true
      const l = (b.getAttribute('aria-label') || b.textContent || '').trim()
      return l === label || l.startsWith(label.split(':')[0]) || label.startsWith(l.split(':')[0])
    }, [t.x, t.y, hit?.[0] ?? ''])
    if (t && clear && t.x > P2.W * 0.12 && t.x < P2.W * 0.88 && t.w < P2.W * 0.95 && t.y > 100) { spotKey = hit?.[0] ?? null; break }
    await walk(P2, 1)
  }
  const spotRe = spotKey ? new RegExp(spotKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) : /Fish at spot 1/
  const base = await here(P2); let opened = base
  console.log(`pond stage ${P.side} ${P.vp} ${kind}: n=${n} controls=${Object.keys(base).slice(0, 8).join(' | ')}`)
  // Every press that gets to the named panel, in order: the same points are pressed again on the live
  // page in go(). P2-14's Noticeboard is rules -> bounties -> the Pond records tab.
  const chain = []
  const click = async (m, re, after = 1800) => { chain.push({ at: m, re, after }); await press(P2, m, re, 120, after); console.log(`pond click ${P.side} ${P.vp} ${kind} ${re}: ${P2.page.url()}`) }
  const waitPanel = async () => {
    for (let i = 0; i < 18; i++) { opened = await here(P2); if (await panelUp(P2, kind)) return true; await sleep(600) }
    return false
  }
  if (kind === 'home') { await press(P2, base, /Gadgets/); opened = await here(P2) }
  else if (kind === 'spot') {
    await press(P2, base, spotRe, 120, 2500)
    for (let i = 0; i < 14; i++) { opened = await here(P2); if (Object.keys(opened).some((k) => /^Cast/.test(k))) break; await sleep(700) }
  } else {
    await click(base, TARGET[kind])
    for (let a = 0; a < 3 && !(await waitPanel()); a++) {
      // The hotspot can move while the bunny walks to it: press its fresh rect.
      await press(P2, opened, TARGET[kind], 120, 2200)
      chain[chain.length - 1] = { at: opened, re: TARGET[kind], after: 2200 }
    }
    if (kind === 'board' && await waitPanel()) {
      await click(opened, /Bounties & pond records/, 1600)
      if (await waitPanel()) await click(opened, /Pond records/, 1600)
    }
  }
  return { n, base, opened, chain, spotRe, camera: await cam(P2) }
})
// Open the named pond panel on the web by clicking its own DOM control (the pond's landmark buttons are
// pointer-events: none, so a screen click goes through to the canvas hit test where the hall door can
// stand over the noticeboard). Defold still replays the measured screen points below.
const WEB_LANDMARK = { shop: '.pond-landmark.is-fishmonger', journal: '.pond-landmark.is-fishdex', board: '.pond-landmark.is-bounties' }
async function webPanel(P, kind) {
  const loc = P.page.locator(WEB_LANDMARK[kind]).first()
  const box = await loc.boundingBox().catch(() => null)
  // The noticeboard sits under the hall door's wide canvas hit area at the left of the pond, so press
  // its right side (the door ends left of it) rather than its centre.
  const position = kind === 'board' && box ? { x: box.width * 0.85, y: box.height * 0.5 } : undefined
  await loc.click({ force: true, position, timeout: 10000 }).catch((e) => console.log('pond web panel click failed:', e.message.split('\n')[0]))
  await sleep(1500)
  if (kind === 'board') {
    await P.page.locator('.pond-rules-notice').first().click({ force: true, timeout: 8000 }).catch(() => {})
    await sleep(1200)
    await P.page.locator('#pond-notice-tab-leaderboard').first().click({ force: true, timeout: 8000 }).catch(() => {})
    await sleep(1200)
  }
}
// Open the control the step is about on the live page. `open:false` keeps P2-6's Marlow view (the shop
// area itself), which is what that finding compares.
async function go(P, kind, o, ev, { open = true } = {}) {
  await pondOn(P, o); const S = await stage(P, kind, o); await enter(P); await walk(P, S.n)
  // Same arrow holds on both sides should land on the same camera; walk the remainder against this
  // side's own reading so the measured points still land on the control.
  if (typeof S.camera === 'number') await walkTo(P, S.camera, 6)
  if (open && kind !== 'spot') {
    if (P.side === 'web') await webPanel(P, kind)
    else for (const c of S.chain) await press(P, c.at, c.re, 120, c.after)
    for (let i = 0; i < 16 && !(await panelUp(P, kind)); i++) await sleep(600)
    if (!(await panelUp(P, kind))) {
      ev.note(`the ${kind} panel did not open from the measured points; pressing once more`)
      if (P.side === 'defold' && S.chain.length) await press(P, S.chain[0].at, TARGET[kind], 120, 2200)
    }
  }
  return S
}

export const area = 'pond'
export const steps = {
  'P2-1': { title: 'Desktop panels, fishing and camera are a phone column', sizes: ['d1080'], async run(P, ev) {
    const S = await go(P, 'spot', {}, ev); await ev.snap('pond-at-spot')
    await press(P, S.base, /Gadgets/, 120, 1800); await ev.snap('gadgets'); await esc(P)
    await fish(P, S, ev); await ev.snap('fishing')
    ev.note('fishing opened by pressing the web\'s "Fish at spot 1" point; Defold at 1080p should fill the window like the web')
  } },
  'P2-2': { title: 'Desktop hit zones are not on the buttons', sizes: ['d1080'], async run(P, ev) {
    const S = await go(P, 'spot', {}, ev)
    await fish(P, S, ev); await ev.snap('fishing-open')
    const x = find(S.opened, /Back to the pond bank|Fishing settings/, 'fishing X'); const back = find(S.opened, /Back to the pond bank/)
    await tapAt(P, back.x, back.y, 120); await sleep(2000); await ev.snap('after-click-drawn-X')
    ev.note(`clicked where the web draws "Back to the pond bank": ${Math.round(back.x)},${Math.round(back.y)}; report: Defold casts instead`)
    const g = find(S.base, /Gadgets/); await tapAt(P, g.x, g.y, 120); await sleep(1800); await ev.snap('after-click-gadgets')
  } },
  'P2-3': { title: 'Very short clicks and taps are lost', sizes: ['se', 'ph'], async run(P, ev) {
    await pondOn(P); const S = await stage(P, 'home'); await enterPond(P)
    const g = find(S.base, /Gadgets/)
    for (const [i, hold] of [0, 0, 0, 5, 5, 20].entries()) {
      await touchOrMouse(P, g.x, g.y, hold); await sleep(1400); await ev.snap(`tap${i + 1}-hold${hold}ms`)
      await esc(P)
    }
    ev.note('six taps on the gadget button with 0/0/0/5/5/20 ms holds; each shot shows whether the menu opened')
  } },
  'P2-4': { title: 'Desktop is treated as touch', sizes: ['d1080'], async run(P, ev) {
    const S = await go(P, 'spot', {}, ev)
    await fish(P, S, ev); await ev.snap('fishing-idle-text')
    const c = find(S.opened, /^Cast/); await P.page.mouse.move(c.x, c.y); await P.page.mouse.down(); await sleep(600); await ev.snap('holding'); await P.page.mouse.up(); await sleep(1500); await ev.snap('after-release')
    await sleep(2500); await ev.snap('3s-later')
  } },
  'P2-5': { title: 'No keyboard in fishing', sizes: ['d1080'], async run(P, ev) {
    const S = await go(P, 'spot', {}, ev)
    await fish(P, S, ev); await ev.snap('fishing-idle')
    await P.page.keyboard.down('Space'); await sleep(600); await ev.snap('space-held'); await P.page.keyboard.up('Space'); await sleep(1500); await ev.snap('after-space')
    await P.page.keyboard.press('Enter'); await sleep(1500); await ev.snap('after-enter')
  } },
  'P2-6': { title: 'Marlow the otter is missing', sizes: ALL, async run(P, ev) {
    await go(P, 'shop', {}, ev, { open: false }); await sleep(1500); await ev.snap('bait-shop-area'); await sleep(3000); await ev.snap('bait-shop-area-later')
  } },
  'P2-7': { title: 'Golden catch is not golden on reveal', sizes: ALL, async run(P, ev) {
    await pondOn(P, { catchOver: { species: 'blobfish', tier: 'legendary', variant: 'golden', sizeCm: 9.4, pearls: 24, trophy: true } })
    const S = await stage(P, 'spot'); await enter(P); await walk(P, S.n); if (typeof S.camera === 'number') await walkTo(P, S.camera, 6)
    await fish(P, S, ev)
    const c = find(S.opened, /^Cast/)
    // cast: hold and release on the Cast button, then press once every 1.5 s (hook, reel) while shooting the reveal
    await touchOrMouse(P, c.x, c.y, 600); await sleep(1500)
    for (let i = 0; i < 14; i++) { await touchOrMouse(P, c.x, c.y, 120); await sleep(900); await ev.snap(`step-${String(i).padStart(2, '0')}`) }
    ev.note('golden catch fixture (blobfish, golden, 9.4 cm). The cast/hook/reel timing is random-ish: look for the reveal card in the numbered shots. Defold wants a second press after the first hold (P2-4).')
  } },
  'P2-8': { title: 'Visitor does not walk to a dragged camera', sizes: ['se', 'ph'], async run(P, ev) {
    await pondOn(P); await enterPond(P); await ev.snap('before')
    for (let i = 0; i < 3; i++) { await dragOnce(P, P.W * 0.9, P.H * 0.4, P.W * 0.9 - 300, P.H * 0.4); await sleep(500) }
    await sleep(3000); await ev.snap('3s-after-three-drags')
  } },
  'P2-9': { title: 'Angler is the wrong pose', sizes: ALL, async run(P, ev) {
    const S = await go(P, 'spot', {}, ev); await fish(P, S, ev, 3500); await ev.snap('angler')
  } },
  'P2-10': { title: 'Screens do not block what is behind', sizes: ['d1080'], async run(P, ev) {
    const S = await go(P, 'shop', {}, ev); await ev.snap('shop-open')
    const gear = find(S.base, /Settings/); await tapAt(P, gear.x, gear.y, 120); await sleep(1500); await ev.snap('after-click-gear-under-panel')
    ev.note(`pressed the web's gear point ${Math.round(gear.x)},${Math.round(gear.y)} with the shop open; the panel should swallow it`)
  } },
  'P2-11': { title: 'No pointer cursor on fishing buttons', sizes: ['d1080'], async run(P, ev) {
    const S = await go(P, 'spot', {}, ev); await fish(P, S, ev)
    for (const [l, re] of [['gear', /Fishing settings/], ['pouch (worm)', /^Worm/], ['Cast', /^Cast/]]) { const c = find(S.opened, re); await P.page.mouse.move(c.x, c.y); await sleep(300); ev.note(`cursor over ${l}: ${await cursorAt(P, c.x, c.y)}`) }
    await ev.snap('fishing-hover')
  } },
  'P2-12': { title: 'Member Cast button lacks the rod icon', sizes: ALL, async run(P, ev) {
    const S = await go(P, 'spot', {}, ev); await fish(P, S, ev, 3500); await ev.snap('member-fishing')
  } },
  'P2-13': { title: 'Pearl purse disappears with the gadget menu open', sizes: ['se', 'ph'], async run(P, ev) {
    await pondOn(P); const S = await stage(P, 'home'); await enterPond(P); await ev.snap('closed')
    await press(P, S.base, /Gadgets/, 120, 1800); await ev.snap('gadget-menu-open')
  } },
  'P2-14': { title: 'Guest leaderboard note has no pink box', sizes: ['se', 'ph'], async run(P, ev) {
    const o = { member: false }; const S = await go(P, 'board', o, ev); await ev.snap('noticeboard-guest')
    ev.note('panel opened: ' + Object.keys(S.opened).filter((k) => !/Settings|My room|Chat|Gadgets/.test(k)).join(' | ').slice(0, 300))
  } },
  'P2-15': { title: 'Guest journal "Sign in" is not a link', sizes: ['se', 'ph'], async run(P, ev) {
    const o = { member: false }; await go(P, 'journal', o, ev); await ev.snap('journal-guest')
  } },
  'P2-16': { title: 'Guest disabled exchange button colour', sizes: ['se', 'ph'], async run(P, ev) {
    const o = { member: false }; await go(P, 'shop', o, ev); await ev.snap('bait-shop-guest')
  } },
  'P2-17': { title: 'Panel backdrops are not blurred', sizes: ALL, async run(P, ev) {
    await go(P, 'shop', {}, ev); await ev.snap('bait-shop-backdrop')
  } },
  'P2-18': { title: 'Viewfinder hides the HUD', sizes: ALL, async run(P, ev) {
    await pondOn(P); const S = await stage(P, 'home'); await enterPond(P)
    await press(P, S.base, /Gadgets/, 120, 1800); await press(P, S.opened, /Digi-Cam/, 120, 3500); await ev.snap('viewfinder')
    await sleep(800); await ev.snap('viewfinder-later')
  } },
}
async function dragOnce(P, x0, y0, x1, y1) {
  if (P.vp === 'd1080') { await P.page.mouse.move(x0, y0); await P.page.mouse.down(); for (let i = 1; i <= 12; i++) { await P.page.mouse.move(x0 + ((x1 - x0) * i) / 12, y0 + ((y1 - y0) * i) / 12); await sleep(25) } await P.page.mouse.up(); return }
  const cdp = await P.ctx.newCDPSession(P.page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] })
  for (let i = 1; i <= 12; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * i) / 12, y: y0 + ((y1 - y0) * i) / 12 }] }); await sleep(25) }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach()
}

// Pond findings P2-1..P2-18 (report: out/parity-audit-2/pond/REPORT.md). The pond API is the audit's fixture
// (pond-lib-a3.mjs) routed into both sides; Defold reaches the pond through the hall (the frog guide's door).
// Where the web draws a control is read from the web DOM on a throwaway page and the same screen point is
// pressed on both sides after the same arrow-key walk (camera equal on both sides, see run.mjs).
import { sleep, waitLine, tapAt, mouseTap, measure, boxes, centre, touchOrMouse } from '../lib-a3.mjs'
import { pondOn, enterPond } from '../pond-lib-a3.mjs'

const ALL = ['d1080', 'se', 'ph']
const map = (bx) => Object.fromEntries(bx.filter((b) => b.width > 0 && b.label).map((b) => [b.label, { ...centre(b), w: b.width, h: b.height }]))
const here = (P) => boxes(P.page, 'button, [role=button], a, input').then(map)
const find = (m, re, what = String(re)) => { const e = Object.entries(m ?? {}).find(([k]) => re.test(k)); if (!e) throw new Error(`the web draws no control matching ${what}; it draws: ${Object.keys(m ?? {}).slice(0, 25).join(" | ")}`); return e[1] }
const esc = async (P) => { await P.page.keyboard.down('Escape'); await sleep(110); await P.page.keyboard.up('Escape'); await sleep(1300) }
// The web loads /museum/pond and stands by the bait shop; Defold comes through the hall door at the left end.
// Holding left to the bound puts both cameras at the same start (walking into a door does not use it: that needs a tap).
const enter = async (P) => { await enterPond(P); await P.page.keyboard.down('ArrowLeft'); await sleep(8000); await P.page.keyboard.up('ArrowLeft'); await sleep(1500) }
const walk = async (P, n) => { for (let i = 0; i < n; i++) { await P.page.keyboard.down('ArrowRight'); await sleep(1000); await P.page.keyboard.up('ArrowRight'); await sleep(600) } await sleep(2200) }
const press = async (P, m, re, hold = 120, after = 1800) => { const c = find(m, re); await tapAt(P, c.x, c.y, hold); await sleep(after) }
// Open fishing by pressing the web's "Fish at spot 1" point. The pond cameras frame differently (Defold keeps the
// visitor centred), so on Defold a miss is closed and one more step walked, until the game logs TM_POND fish.
async function fish(P, S, ev, after = 3000) {
  for (let k = 0; ; k++) {
    const m = P.lines.length; await press(P, S.base, /Fish at spot 1/, 120, after)
    if (P.side === 'web' || await waitLine(P, /^TM_POND fish /, 500, m)) { if (k) ev.note(`Defold opened fishing after ${k} extra 1 s step(s) right: the same screen point was elsewhere`); return }
    if (k === 6) { ev.note('Defold never opened fishing at the web\'s "Fish at spot 1" point (6 extra steps)'); return }
    await esc(P); await walk(P, 1)
  }
}
const cursorAt = (P, x, y) => P.page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? getComputedStyle(e).cursor + ' on <' + e.tagName.toLowerCase() + '>' : 'none' }, [x, y])

// Walk (1 s holds) until the web shows a control matching `re` clear of the edges; returns the walk count.
// kind: 'home' (no walk), 'shop' (bait shop), 'journal' (fish journal), 'spot' (fishing spot 1).
const TARGET = { shop: /Bait shop/, journal: /Fish journal/, spot: /Fish at spot 1/, board: /Noticeboard/ }
const stage = (P, kind, o = {}) => measure(P, `pond:${kind}:${o.member === false ? 'guest' : 'member'}`, async (P2) => {
  await enter(P2); let n = 0
  if (kind !== 'home') for (; n < 16; n++) {
    const m = await here(P2), t = Object.entries(m).find(([k]) => TARGET[kind].test(k))?.[1]
    if (t && t.x > P2.W * 0.12 && t.x < P2.W * 0.88 && t.w < 400 && t.y > 100) break
    await walk(P2, 1)
  }
  const base = await here(P2); let opened = null
  if (kind === 'home') { await press(P2, base, /Gadgets/); opened = await here(P2) }
  else {
    const want = kind === 'spot' ? /^Cast/ : /Close|Back|✕|×/i
    let cur = base
    for (let a = 0; a < 4 && !Object.keys(opened ?? {}).some((k) => want.test(k)); a++) {
      await press(P2, cur, TARGET[kind], 120, 2500)
      for (let i = 0; i < 12; i++) { opened = await here(P2); if (Object.keys(opened).some((k) => want.test(k))) break; await sleep(700) }
      if (!Object.keys(opened).some((k) => want.test(k))) cur = opened // the hotspot moved: press its fresh rect
    }
  }
  return { n, base, opened }
})
async function go(P, kind, o, ev) {
  await pondOn(P, o); const S = await stage(P, kind, o); await enter(P); await walk(P, S.n); return S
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
    const S = await go(P, 'shop', {}, ev); await sleep(1500); await ev.snap('bait-shop-area'); await sleep(3000); await ev.snap('bait-shop-area-later')
  } },
  'P2-7': { title: 'Golden catch is not golden on reveal', sizes: ALL, async run(P, ev) {
    await pondOn(P, { catchOver: { species: 'blobfish', tier: 'legendary', variant: 'golden', sizeCm: 9.4, pearls: 24, trophy: true } })
    const S = await stage(P, 'spot'); await enter(P); await walk(P, S.n)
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

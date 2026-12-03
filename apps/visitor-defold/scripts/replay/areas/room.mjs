// Personal-room findings R2-1..R2-19 (report: out/parity-audit-2/room/REPORT.md), except R2-18 (needs a
// second live visitor; see the step's note). Both sides run at once, so a side never shares a draft-
// writing account with the other unless the step only reads (the normal room belongs to the "web" dev
// member, the 24-item room to the "defold" dev member; both are local dev accounts from the audit).
// Where the web draws a control is read from the web DOM on a throwaway page (same size, same session)
// and the same screen point is pressed on both sides.
import { resetDraft, sleep, signIn, load, tapAt, mouseTap, measure, boxes, centre, member, rect, waitLine } from '../lib-a3.mjs'

const ALL = ['d1080', 'se', 'ph']
const ROOM = 'r-ugq1g4id', BIG = 'r-jwt26rps'
const owner = (slug) => (slug === BIG ? 'defold' : 'web')

async function enter(P, slug, settle) {
  P.who = owner(slug)
  await signIn(P, member(P.who), { pad: false })
  await load(P, `/museum/r/${slug}`, '', settle ?? (P.side === 'web' ? 9000 : 15000))
}
const map = (bx) => Object.fromEntries(bx.filter((b) => b.width > 0 && b.label).map((b) => [b.label, { ...centre(b), w: b.width, h: b.height }]))
const find = (m, re, what = String(re)) => { const e = Object.entries(m ?? {}).find(([k]) => re.test(k)); if (!e) throw new Error(`the web draws no control matching ${what}; it draws: ${Object.keys(m ?? {}).slice(0, 25).join(' | ')}`); return e[1] }
const here = (P) => boxes(P.page, 'button, [role=button]').then(map)
// Under 3 parallel jobs the page can be slow: poll until a control matching `re` is drawn.
async function hereWith(P, re, ms = 45000) { const end = Date.now() + ms; let m; do { m = await here(P); if (Object.keys(m).some((k) => re.test(k))) return m; await sleep(700) } while (Date.now() < end); return m }
const chatToo = async (P) => { await hereWith(P, /^Chat|Say something/, 20000); return hereWith(P, /Decorate/, 5000) }
async function press(P, m, re, hold = 100, after = 1500) { const c = await spot(P, m, re); await tapAt(P, c.x, c.y, hold); await sleep(after) }

// Defold's own controls, from the hooks build's probes (CSS px from the canvas's corner; main/room/decor.gui_script
// and decor.lua). The web's label picks which one. A release build prints none of these: the web's point is used
// then, with a note.
const lastLine = (P, re) => { for (let i = P.lines.length - 1; i >= 0; i--) if (re.test(P.lines[i][1])) return P.lines[i][1]; return null }
const entries = (line, skip = 2) => (line ?? '').split(' ').slice(skip).map((e) => { const m = /^([^:]+):(.*)@(-?[\d.]+),(-?[\d.]+)$/.exec(e); return m && { kind: m[1], ref: m[2], x: +m[3], y: +m[4] } }).filter(Boolean)
// A card or thing matches a web label when every word of the label's subject is in its ref
// ("Try Pink stripes on your room" ~ wallpaper-pink-stripes, "Place the round table" ~ round-table).
const named = (label) => { const want = label.toLowerCase().replace(/^(try|place the) /, '').replace(/ on your room$/, '').split(/[^a-z0-9]+/).filter(Boolean); return (c) => { const ref = c.ref.toLowerCase().split(/[^a-z0-9]+/); return want.every((w) => ref.includes(w)) } }
const box = (m) => ({ x: +m[1] + +m[3] / 2, y: +m[2] + +m[4] / 2 })
async function chipRow(P, S) {
  const chips = lastLine(P, /^TM_CHIPS /), d = /chips=([\d.]+)/.exec(lastLine(P, /^TM_DRAWER /) ?? '')
  return chips && d && { shopX: +/shop:(\d+)/.exec(chips)[1], y: S.y + +d[1] + 14 }
}
const DEFOLD = [
  [/Decorate/, async (P, S) => { const m = /\benter=([\d.]+),([\d.]+) ([\d.]+),([\d.]+)/.exec(lastLine(P, /TM_DECOR idle enter=/) ?? ''); return m && { x: S.x + box(m).x, y: S.y + box(m).y } }],
  [/^Shop/, async (P, S) => {
    let row = await chipRow(P, S); if (!row) return null
    // The chip row scrolls on narrow windows: drag it until the Shop chip is in view (TM_SCROLL chips <scroll>).
    let scroll = +(/TM_SCROLL chips ([\d.]+)/.exec(lastLine(P, /TM_SCROLL chips/) ?? '')?.[1] ?? 0)
    for (let i = 0; i < 4 && row.shopX - scroll > S.w - 40; i++) {
      const from = P.lines.length
      await drag(P, { x: S.x + S.w - 60, y: row.y }, { x: S.x + S.w - 360, y: row.y })
      const sc = await waitLine(P, /^TM_SCROLL chips/, 2000, from); if (sc) scroll = +/TM_SCROLL chips ([\d.]+)/.exec(sc)[1]
    }
    return { x: S.x + row.shopX - scroll, y: row.y }
  }],
  [/^Done/, async (P, S) => { const m = /done=([\d.]+),([\d.]+),([\d.]+),([\d.]+)/.exec(lastLine(P, /^TM_BUTTONS /) ?? ''); return m && { x: S.x + box(m).x, y: S.y + box(m).y } }],
  [/^Try /, async (P, S, label) => { const c = entries(lastLine(P, /^TM_CARDART /)).find(named(label)); return c && { x: S.x + c.x, y: S.y + c.y } }],
  [/^Place the /, async (P, S, label) => { const c = entries(lastLine(P, /^TM_CARDS /)).find(named(label)); return c && { x: S.x + c.x, y: S.y + c.y } }],
  [/flip/i, async (P, S) => { const m = /flip=(-?[\d.]+),(-?[\d.]+),([\d.]+),([\d.]+)/.exec(lastLine(P, /^TM_TOOLBAR_RECT /) ?? ''); return m && { x: S.x + box(m).x, y: S.y + box(m).y } }],
  [/away/i, async (P, S) => { const m = /away=(-?[\d.]+),(-?[\d.]+),([\d.]+),([\d.]+)/.exec(lastLine(P, /^TM_TOOLBAR_RECT /) ?? ''); return m && { x: S.x + box(m).x, y: S.y + box(m).y } }],
]
// Where to press the control the web labels `re`: the web's DOM rect on the web, Defold's own probe on Defold.
async function spot(P, m, re, label) {
  if (P.side === 'web') return find(m, re)
  const name = label ?? Object.keys(m ?? {}).find((k) => re.test(k)) ?? re.source.replace(/[\^$\\]/g, '')
  const hit = DEFOLD.find(([k]) => k.test(name))
  const S = await rect(P)
  for (let i = 0; hit && i < 20; i++) { const at = await hit[1](P, S, name); if (at) return at; await sleep(500) }
  P.note?.(`Defold: no probe for "${name}" (a release build prints none); pressed the web's point`)
  return find(m, re)
}
// A thing Defold drew in the room while decorating (TM_PROPS id:ref@left,middle), matched by the web's card label.
async function prop(P, label) {
  const S = await rect(P)
  for (let i = 0; i < 10; i++) { const c = entries(lastLine(P, /^TM_PROPS /), 1).filter(named(label)).pop(); if (c) return { x: S.x + c.x + 24, y: S.y + c.y }; await sleep(500) }
  return null
}

// The web's controls in the plain room, in Decorate, and in the Shop tab of the drawer.
const ui = (P, slug) => measure(P, 'room:' + slug, async (P2) => {
  await enter(P2, slug, 10000)
  const base = await chatToo(P2)
  await press(P2, base, /Decorate/); const decor = await hereWith(P2, /^Shop/)
  await press(P2, decor, /^Shop/); const shop = await hereWith(P2, /^(Try|Buy)|stamps/)
  return { base, decor, shop }
})
// Drag the round table's card into the room at `to` and select it; returns where it was selected.
async function placeTable(P, decor, to) {
  const from = await spot(P, decor, /^Place the round table/), mark = P.lines.length
  await drag(P, from, { x: to[0], y: to[1] }, 60); await sleep(1500)
  // A dropped thing may already be selected (its toolbar shows): a tap would deselect it.
  const shown = P.side === 'web' ? Object.keys(await here(P)).some((k) => /flip/i.test(k)) : P.lines.slice(mark).some(([, t]) => /^TM_TOOLBAR_RECT /.test(t))
  if (shown) { P.note?.('the dropped table is selected (its toolbar shows); no extra tap'); return { x: to[0], y: to[1] - 230 } }
  if (P.side === 'defold') {
    const sel = await prop(P, 'Place the round table') || { x: to[0], y: to[1] - 178 }
    P.note?.(`round table card at ${Math.round(from.x)},${Math.round(from.y)}; selected at ${Math.round(sel.x)},${Math.round(sel.y)}; ${lastLine(P, /^TM_CARDS /)?.slice(0, 200)} / ${lastLine(P, /^TM_PROPS /)?.slice(0, 200)}`)
    await mouseTap(P, sel.x, sel.y, 100); await sleep(1500)
    return sel
  }
  // placeNew() drops a new thing in the middle of the view (not at the pointer), so try the table's
  // drawn top/centre and stop at the first point whose tap shows the Flip toolbar. The web asks, the
  // harness then uses the same toolbar rect on both sides (ev.find in R2-14).
  const candidates = [[to[0], to[1] - 178], [to[0], to[1] - 150], [to[0], to[1] - 205], [to[0] + 55, to[1] - 178], [to[0] - 55, to[1] - 178]]
  let sel = { x: candidates[0][0], y: candidates[0][1] }
  for (const [x, y] of candidates) {
    await mouseTap(P, x, y, 100); await sleep(1200)
    if (Object.keys(await here(P)).some((k) => /flip/i.test(k))) { sel = { x, y }; break }
  }
  P.note?.(`round table card at ${Math.round(from.x)},${Math.round(from.y)}; selected at ${Math.round(sel.x)},${Math.round(sel.y)}`)
  return sel
}
// `lift`: rise that many px straight up first, as a hand lifts a card out of the drawer (Defold takes a
// sideways first move as a row scroll: main/room/decor.gui_script).
async function drag(P, a, b, lift = 0) {
  const pts = []
  for (let i = 1; i <= 4 && lift; i++) pts.push({ x: a.x, y: a.y - (lift * i) / 4 })
  const s = pts.at(-1) ?? a
  for (let i = 1; i <= 14; i++) pts.push({ x: s.x + ((b.x - s.x) * i) / 14, y: s.y + ((b.y - s.y) * i) / 14 })
  if (P.vp === 'd1080') { await P.page.mouse.move(a.x, a.y); await P.page.mouse.down(); for (const p of pts) { await P.page.mouse.move(p.x, p.y); await sleep(30) } await P.page.mouse.up(); return }
  const cdp = await P.ctx.newCDPSession(P.page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y }] })
  for (const p of pts) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [p] }); await sleep(30) }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach()
}
const cursorAt = (P, x, y) => P.page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? getComputedStyle(e).cursor + ' on <' + e.tagName.toLowerCase() + '>' : 'none' }, [x, y])

export const area = 'room'
export const steps = {
  'R2-1': { title: 'The chat button is dead to the mouse', sizes: ['d1080'], async run(P, ev) {
    const { base } = await ui(P, ROOM)
    await enter(P, ROOM); await ev.snap('room')
    const c = find(base, /^Chat|Say something/); await mouseTap(P, c.x, c.y, 100); await sleep(1500); await ev.snap('after-click-chat')
    ev.note(`mouse click at the web's chat button ${Math.round(c.x)},${Math.round(c.y)}; report: only Enter opened it on Defold`)
  } },
  'R2-2': { title: 'The Flip / Put away bar jitters', sizes: ['d1080'], async run(P, ev) { try {
    const to = [1000, 700]
    await enter(P, ROOM); const U = await ui(P, ROOM); await press(P, U.base, /Decorate/, 100, 2500)
    const sel = await placeTable(P, U.decor, to)
    await drag(P, sel, { x: 1800, y: sel.y }); await sleep(1200)
    await ev.burst('bar-at-room-edge', 14, 60)
    ev.note(`round table dragged from the drawer to ${to}, selected at ${Math.round(sel.x)},${Math.round(sel.y)}, dragged to x 1800 near the right room edge, then 14 frames`)
    const away = await ev.find('put-away', '.decor-toolbar [aria-label="Put away"]', { optional: true, wait: 1500 }); if (away) await ev.tapRect(away, 100)
    } finally { await resetDraft(ROOM).catch(() => {}) }
  } },
  'R2-3': { title: 'Tidy-mode glow is wrong', sizes: ALL, async run(P, ev) {
    const { base } = await ui(P, ROOM)
    await enter(P, ROOM); await ev.snap('room')
    await press(P, base, /broom/i, 100, 2000); await ev.snap('tidy-mode')
  } },
  'R2-4': { title: 'Desktop room UI is a phone column', sizes: ['d1080'], async run(P, ev) {
    const { base, decor } = await ui(P, ROOM)
    await enter(P, ROOM); await ev.snap('room')
    await press(P, base, /Letters/, 100, 2500); await ev.snap('letter')
    await P.page.keyboard.down('Escape'); await sleep(120); await P.page.keyboard.up('Escape'); await sleep(1500)
    await press(P, base, /Decorate/, 100, 2500); await ev.snap('decorate')
    const card = find(decor, /Place the cubby/); await tapAt(P, card.x, card.y); await sleep(1500); await ev.snap('card-tapped')
  } },
  'R2-5': { title: 'The curtain can stay stuck over the room', sizes: ['d1080'], async run(P, ev) {
    P.who = owner(ROOM); await signIn(P, member(P.who), { pad: false })
    await load(P, `/museum/r/${ROOM}`, '', 0)
    for (const t of [2, 5, 9, 16, 25]) { await sleep(t * 1000 - (P._t ?? 0)); P._t = t * 1000; await ev.snap(`t${t}s`) }
    ev.note('report: 2 of 11 loads leave the curtain as a centre column; one load per run may not reproduce it')
  } },
  'R2-6': { title: 'No URL or history', sizes: ['d1080', 'se'], async run(P, ev) {
    P.who = owner(ROOM); await signIn(P, member(P.who), { pad: false })
    await load(P, '/museum', '', P.side === 'web' ? 8000 : 14000)
    const hallUI = await measure(P, 'hall', async (P2) => { await load(P2, '/museum', '', 8000); return here(P2) })
    const home = Object.entries(hallUI).find(([k]) => /home|my room|your room/i.test(k)); if (!home) throw new Error('web hall has no home/room button: ' + Object.keys(hallUI).join(' | '))
    await tapAt(P, home[1].x, home[1].y); await sleep(7000); await ev.snap('in-room')
    ev.note('url after entering: ' + P.page.url()); await P.page.reload({ waitUntil: 'domcontentloaded' }); await sleep(12000); await ev.snap('after-reload'); ev.note('url after reload: ' + P.page.url())
    await P.page.goBack().catch(() => {}); await sleep(5000); await ev.snap('after-back'); ev.note('url after Back: ' + P.page.url())
  } },
  'R2-7': { title: 'Garbage frames when entering a room from the hall', sizes: ALL, async run(P, ev) {
    P.who = owner(ROOM); await signIn(P, member(P.who), { pad: false })
    const hallUI = await measure(P, 'hall', async (P2) => { await load(P2, '/museum', '', 8000); return here(P2) })
    await load(P, '/museum', '', P.side === 'web' ? 8000 : 14000)
    const home = Object.entries(hallUI).find(([k]) => /home|my room|your room/i.test(k)); if (!home) throw new Error('web hall has no home/room button')
    await tapAt(P, home[1].x, home[1].y, 100)
    await ev.burst('enter', 20, 100)
  } },
  'R2-8': { title: 'Quick clicks and hover', sizes: ['d1080'], async run(P, ev) {
    const { base } = await ui(P, ROOM)
    await enter(P, ROOM)
    const mail = find(base, /Letters/)
    await P.page.mouse.move(mail.x, mail.y); await sleep(400)
    for (const [l, re] of [['mailbox', /Letters/], ['broom', /broom/i], ['decorate', /Decorate/], ['chat', /^Chat|Say something/], ['gear', /Settings/]]) { const c = find(base, re); await P.page.mouse.move(c.x, c.y); await sleep(250); ev.note(`cursor over ${l}: ${await cursorAt(P, c.x, c.y)}`) }
    await P.page.mouse.move(mail.x, mail.y); await sleep(300); await ev.snap('hover-mailbox')
    for (let i = 1; i <= 4; i++) {
      await P.page.mouse.move(mail.x, mail.y); await P.page.mouse.down(); await P.page.mouse.up(); await sleep(1600); await ev.snap(`click0ms-${i}`)
      await P.page.keyboard.down('Escape'); await sleep(120); await P.page.keyboard.up('Escape'); await sleep(1500)
    }
    ev.note('four 0 ms mailbox clicks; each still shows whether the letter opened (report: Defold opened 2 of 8)')
  } },
  'R2-9': { title: 'One-frame cream band after Done', sizes: ['se', 'ph'], async run(P, ev) {
    const { base, decor } = await ui(P, ROOM)
    await enter(P, ROOM); await press(P, base, /Decorate/, 100, 2500); await ev.snap('decorating')
    const d = find(decor, /^Done/); await tapAt(P, d.x, d.y, 100)
    await ev.burst('after-done', 20, 60)
  } },
  'R2-10': { title: 'Shop Try does not respond on its art', sizes: ['d1080'], async run(P, ev) {
    const { base, decor, shop } = await ui(P, ROOM)
    await enter(P, ROOM); await press(P, base, /Decorate/, 100, 2500); await press(P, decor, /^Shop/, 100, 2000); await ev.snap('shop')
    const a = await spot(P, shop, /Try Pink stripes/), b = await spot(P, shop, /Try Blue floral/)
    await tapAt(P, a.x, a.y); await sleep(1500); await ev.snap('after-try-pink-stripes')
    await tapAt(P, b.x, b.y); await sleep(1500); await ev.snap('after-try-blue-floral')
    ev.note(`pressed the Try art at ${Math.round(a.x)},${Math.round(a.y)} and ${Math.round(b.x)},${Math.round(b.y)} (this side's own positions)`)
  } },
  'R2-11': { title: 'Trying a wallpaper empties the room', sizes: ALL, async run(P, ev) {
    const { base, decor, shop } = await ui(P, BIG)
    await enter(P, BIG); await ev.snap('room')
    await press(P, base, /Decorate/, 100, 2500); await press(P, decor, /^Shop/, 100, 2000); await ev.snap('shop')
    if (Object.keys(shop).some((k) => /^Try /.test(k))) await press(P, shop, /^Try /, 100, 2500); else ev.note('the web drew no Try control in the shop at this size; shop controls: ' + Object.keys(shop).slice(0, 15).join(' | ')); await ev.snap('after-try')
    if (Object.keys(shop).some((k) => /^Done/.test(k))) await press(P, shop, /^Done/, 100, 2500); await ev.snap('after-done')
    ev.note('big 24-item room (the "defold" dev member owns it); both sides view it as that owner, so nothing is edited')
  } },
  'R2-12': { title: 'Larger rooms overflow the sprite pool', sizes: ALL, async run(P, ev) {
    await enter(P, BIG, P.side === 'web' ? 9000 : 15000); await ev.snap('big-room')
    await P.page.keyboard.down('ArrowRight'); await sleep(3000); await P.page.keyboard.up('ArrowRight'); await sleep(1000); await ev.snap('big-room-after-walk')
    ev.note('console errors on this side: ' + P.lines.filter(([, t]) => /buffer is full|max_instances|could not find component/.test(t)).length)
  } },
  'R2-13': { title: 'Drawer drag-scroll runs at a quarter speed', sizes: ['d1080'], async run(P, ev) {
    // The Shop tab: its row holds more cards than fit at 1920 px, so a drag has room to scroll.
    const { base, decor, shop } = await ui(P, ROOM)
    await enter(P, ROOM); await press(P, base, /Decorate/, 100, 2500); await press(P, decor, /^Shop/, 100, 2000); await ev.snap('drawer-before')
    if (P.side === 'web') ev.note('web rows wider than their box: ' + (await P.page.evaluate(() => [...document.querySelectorAll('*')].filter((e) => e.scrollWidth > e.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(e).overflowX)).map((e) => `${String(e.className).split(' ')[0]} ${e.scrollWidth}/${e.clientWidth}`).join(', ') || 'none')))
    const c = await spot(P, shop, /^Try /), from = P.lines.length
    await P.page.mouse.move(c.x, c.y); await P.page.mouse.down()
    for (let i = 1; i <= 20; i++) { await P.page.mouse.move(c.x - 10 * i, c.y); await sleep(20) }
    await P.page.mouse.up(); await sleep(800); await ev.snap('drawer-after-200px-drag')
    if (P.side === 'defold') ev.note('Defold card scroll after the drag (scroll, max): ' + (P.lines.slice(from).map(([, t]) => t).filter((t) => /^TM_SCROLL cards/.test(t)).pop() ?? 'no TM_SCROLL line (release build)'))
    ev.note('dragged 200 px left on the first shop card; the cards should move 200 px')
  } },
  'R2-14': { title: 'Clicking Flip puts the item away', sizes: ['d1080'], async run(P, ev) { try {
    const to = [1400, 700] // clear of the visitor, who stands in the middle of the room
    await enter(P, ROOM); const U = await ui(P, ROOM); await press(P, U.base, /Decorate/, 100, 2500)
    await placeTable(P, U.decor, to); await ev.snap('table-selected')
    const flip = await ev.find('flip', '.decor-toolbar [aria-label="Flip"]', { optional: true, wait: 3000 })
    if (flip) { await ev.tapRect(flip, 100); await sleep(1500); await ev.snap('after-flip'); ev.note(`clicked Flip at ${Math.round(flip.cx)},${Math.round(flip.cy)} (the web's toolbar rect on both sides)`) }
    else ev.note('the web drew no Flip toolbar after the table was selected')
    const away = await ev.find('put-away', '.decor-toolbar [aria-label="Put away"]', { optional: true, wait: 1500 })
    if (away) { await ev.tapRect(away, 100); await sleep(800) }
    } finally { await resetDraft(ROOM).catch(() => {}) }
  } },
  'R2-15': { title: 'Home and gear draw over the chat panel', sizes: ['se', 'ph'], async run(P, ev) {
    const { base } = await ui(P, ROOM)
    await enter(P, ROOM); await press(P, base, /^Chat|Say something/, 100, 2500); await ev.snap('chat-open')
  } },
  'R2-16': { title: 'Private, missing and failed rooms', sizes: ALL, async run(P, ev) {
    // private: a guest opens a closed room
    P.who = 'none'; await load(P, `/museum/r/${BIG}`, '', P.side === 'web' ? 7000 : 14000); await ev.snap('private-as-guest')
    await load(P, '/museum/r/r-nothere0', '', P.side === 'web' ? 7000 : 14000); await ev.snap('missing')
    await P.ctx.route(/\/api\/bootstrap/, (r) => r.fulfill({ status: 500, json: { error: 'boom' } }))
    await load(P, `/museum/r/${BIG}`, '', P.side === 'web' ? 7000 : 14000); await ev.snap('server-error')
    ev.note('server-error = /api/bootstrap answered 500 on this side (the web may not call it for this route)')
  } },
  'R2-17': { title: 'Leaving a room looks broken on desktop', sizes: ['d1080'], async run(P, ev) {
    await enter(P, ROOM); await ev.snap('room')
    // The middle of the door (lua/room.lua DOOR_X 1.0, base -0.02, height 2.8; the web's room is the same world)
    // with the camera at the room's left bound on arrival.
    const S = await rect(P), fh = Math.max(6.4, 3.6 / (S.w / S.h)), cx = (fh * S.w / S.h) / 2, cy = fh * (0.7766 - 0.5)
    const s = { x: S.x + S.w / 2 + (1.0 - cx) * S.h / fh, y: S.y + S.h / 2 - (1.38 - cy) * S.h / fh }
    await tapAt(P, s.x, s.y, 120); await ev.burst('leaving', 24, 100)
    ev.note(`tapped the door at ${Math.round(s.x)},${Math.round(s.y)}`)
  } },
  'R2-18': { title: 'Other visitors look wrong', sizes: ['d1080'], async run(P, ev) {
    ev.note('NOT SCRIPTED: needs a second live visitor in the room and a presence relay on the Defold side; neither is available without live services. Snapped the empty room only.')
    await enter(P, ROOM); await ev.snap('room-no-peer')
  } },
  'R2-19': { title: 'A failed Decorate open says nothing', sizes: ['se', 'ph'], async run(P, ev) {
    const { base } = await ui(P, ROOM)
    await enter(P, ROOM)
    await P.ctx.route(new RegExp(`/api/rooms/${ROOM}$`), (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 500, json: { error: 'boom' } }) : r.fallback()))
    const c = find(base, /Decorate/); await tapAt(P, c.x, c.y, 100)
    await sleep(800); await ev.snap('after-0.8s'); await sleep(9000); await ev.snap('after-10s')
  } },
}

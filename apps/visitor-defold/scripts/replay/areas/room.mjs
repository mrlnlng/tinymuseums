// Personal-room findings R2-1..R2-19 (report: out/parity-audit-2/room/REPORT.md), except R2-18 (needs a
// second live visitor; see the step's note). Both sides run at once, so a side never shares a draft-
// writing account with the other unless the step only reads (the normal room belongs to the "web" dev
// member, the 24-item room to the "defold" dev member; both are local dev accounts from the audit).
// Where the web draws a control is read from the web DOM on a throwaway page (same size, same session)
// and the same screen point is pressed on both sides.
import { resetDraft, sleep, signIn, load, tapAt, mouseTap, measure, boxes, centre, member } from '../lib-a3.mjs'

const ALL = ['d1080', 'se', 'ph']
const ROOM = 'r-ugq1g4id', BIG = 'r-jwt26rps'
const owner = (slug) => (slug === BIG ? 'defold' : 'web')

async function enter(P, slug, settle) {
  P.who = owner(slug)
  await signIn(P, member(P.who), { pad: false })
  await load(P, `/museum/r/${slug}`, `&room=${slug}`, settle ?? (P.side === 'web' ? 9000 : 15000))
}
const map = (bx) => Object.fromEntries(bx.filter((b) => b.width > 0 && b.label).map((b) => [b.label, { ...centre(b), w: b.width, h: b.height }]))
const find = (m, re, what = String(re)) => { const e = Object.entries(m ?? {}).find(([k]) => re.test(k)); if (!e) throw new Error(`the web draws no control matching ${what}; it draws: ${Object.keys(m ?? {}).slice(0, 25).join(' | ')}`); return e[1] }
const here = (P) => boxes(P.page, 'button, [role=button]').then(map)
// Under 3 parallel jobs the page can be slow: poll until a control matching `re` is drawn.
async function hereWith(P, re, ms = 45000) { const end = Date.now() + ms; let m; do { m = await here(P); if (Object.keys(m).some((k) => re.test(k))) return m; await sleep(700) } while (Date.now() < end); return m }
const chatToo = async (P) => { await hereWith(P, /^Chat|Say something/, 20000); return hereWith(P, /Decorate/, 5000) }
async function press(P, m, re, hold = 100, after = 1500) { const c = find(m, re); await tapAt(P, c.x, c.y, hold); await sleep(after) }

// The web's controls in the plain room, in Decorate, and in the Shop tab of the drawer.
const ui = (P, slug) => measure(P, 'room:' + slug, async (P2) => {
  await enter(P2, slug, 10000)
  const base = await chatToo(P2)
  await press(P2, base, /Decorate/); const decor = await hereWith(P2, /^Shop/)
  await press(P2, decor, /^Shop/); const shop = await hereWith(P2, /^(Try|Buy)|stamps/)
  return { base, decor, shop }
})
// A drawer card dragged into the room, then the controls the web shows for the selected item.
const placed = (P, slug, card, to) => measure(P, `placed:${slug}:${card}:${to.join(',')}`, async (P2) => {
  await enter(P2, slug, 10000)
  let m = await hereWith(P2, /Decorate/); await press(P2, m, /Decorate/); m = await hereWith(P2, card)
  await drag(P2, find(m, card), { x: to[0], y: to[1] }); await sleep(1500)
  await mouseTap(P2, to[0], to[1] - 225, 100); await sleep(1500)
  return here(P2)
})
async function drag(P, a, b) {
  if (P.vp === 'd1080') { await P.page.mouse.move(a.x, a.y); await P.page.mouse.down(); for (let i = 1; i <= 14; i++) { await P.page.mouse.move(a.x + ((b.x - a.x) * i) / 14, a.y + ((b.y - a.y) * i) / 14); await sleep(30) } await P.page.mouse.up(); return }
  const cdp = await P.ctx.newCDPSession(P.page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y }] })
  for (let i = 1; i <= 14; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + ((b.x - a.x) * i) / 14, y: a.y + ((b.y - a.y) * i) / 14 }] }); await sleep(30) }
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
    const to = [1000, 700], m = await placed(P, ROOM, /^Place the round table/, to)
    await resetDraft(ROOM).catch(() => {}) // the probe page placed the table; the drawer needs its card back
    await enter(P, ROOM); const U = await ui(P, ROOM); await press(P, U.base, /Decorate/, 100, 2500); const b = U.decor
    await drag(P, find(b, /^Place the round table/), { x: to[0], y: to[1] }); await sleep(1500)
    await mouseTap(P, to[0], to[1] - 225, 100); await sleep(1200)
    await drag(P, { x: to[0], y: to[1] - 225 }, { x: 1800, y: to[1] - 225 }); await sleep(1200)
    await ev.burst('bar-at-room-edge', 14, 60)
    ev.note(`round table dragged from the drawer to ${to}, near the right room edge, then 14 frames; web controls then: ${Object.keys(m).filter((k) => /flip|away/i.test(k)).join(', ') || 'none labelled'}`)
    const away = Object.entries(m).find(([k]) => /away/i.test(k)); if (away) await tapAt(P, away[1].x, away[1].y)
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
    await load(P, `/museum/r/${ROOM}`, `&room=${ROOM}`, 0)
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
    const a = find(shop, /Try Pink stripes/), b = find(shop, /Try Blue floral/)
    await tapAt(P, a.x, a.y); await sleep(1500); await ev.snap('after-try-pink-stripes')
    await tapAt(P, b.x, b.y); await sleep(1500); await ev.snap('after-try-blue-floral')
    ev.note(`pressed the web's Try art at ${Math.round(a.x)},${Math.round(a.y)} and ${Math.round(b.x)},${Math.round(b.y)}`)
  } },
  'R2-11': { title: 'Trying a wallpaper empties the room', sizes: ALL, async run(P, ev) {
    const { base, decor, shop } = await ui(P, BIG)
    await enter(P, BIG); await ev.snap('room')
    await press(P, base, /Decorate/, 100, 2500); await press(P, decor, /^Shop/, 100, 2000); await ev.snap('shop')
    const tryRe = Object.keys(shop).find((k) => /^Try /.test(k)); if (tryRe) await press(P, shop, /^Try /, 100, 2500); else ev.note('the web drew no Try control in the shop at this size; shop controls: ' + Object.keys(shop).slice(0, 15).join(' | ')); await ev.snap('after-try')
    const d = Object.entries(shop).find(([k]) => /^Done/.test(k))?.[1]; if (d) { await tapAt(P, d.x, d.y); await sleep(2500) } await ev.snap('after-done')
    ev.note('big 24-item room (the "defold" dev member owns it); both sides view it as that owner, so nothing is edited')
  } },
  'R2-12': { title: 'Larger rooms overflow the sprite pool', sizes: ALL, async run(P, ev) {
    await enter(P, BIG, P.side === 'web' ? 9000 : 15000); await ev.snap('big-room')
    await P.page.keyboard.down('ArrowRight'); await sleep(3000); await P.page.keyboard.up('ArrowRight'); await sleep(1000); await ev.snap('big-room-after-walk')
    ev.note('console errors on this side: ' + P.lines.filter(([, t]) => /buffer is full|max_instances|could not find component/.test(t)).length)
  } },
  'R2-13': { title: 'Drawer drag-scroll runs at a quarter speed', sizes: ['d1080'], async run(P, ev) {
    const { base, decor } = await ui(P, ROOM)
    await enter(P, ROOM); await press(P, base, /Decorate/, 100, 2500); await ev.snap('drawer-before')
    const c = find(decor, /Place the window/)
    await P.page.mouse.move(c.x, c.y); await P.page.mouse.down()
    for (let i = 1; i <= 20; i++) { await P.page.mouse.move(c.x - 10 * i, c.y); await sleep(20) }
    await P.page.mouse.up(); await sleep(800); await ev.snap('drawer-after-200px-drag')
    ev.note('dragged 200 px left on the cards; the cards should move 200 px')
  } },
  'R2-14': { title: 'Clicking Flip puts the item away', sizes: ['d1080'], async run(P, ev) { try {
    const to = [1000, 700], m = await placed(P, ROOM, /^Place the round table/, to)
    await resetDraft(ROOM).catch(() => {}) // the probe page placed the table; the drawer needs its card back
    await enter(P, ROOM); const U = await ui(P, ROOM); await press(P, U.base, /Decorate/, 100, 2500); const b = U.decor
    await drag(P, find(b, /^Place the round table/), { x: to[0], y: to[1] }); await sleep(1500)
    await mouseTap(P, to[0], to[1] - 225, 100); await sleep(1500); await ev.snap('table-selected')
    const flip = Object.entries(m).find(([k]) => /flip/i.test(k))?.[1]
    if (flip) { await tapAt(P, flip.x, flip.y); await sleep(1500); await ev.snap('after-flip'); ev.note(`clicked the web's Flip at ${Math.round(flip.x)},${Math.round(flip.y)}`) }
    else ev.note('the web draws no labelled Flip control after selecting the table; controls: ' + Object.keys(m).join(' | ').slice(0, 400))
    const away = Object.entries(m).find(([k]) => /away/i.test(k)); if (away) { await tapAt(P, away[1].x, away[1].y); await sleep(800) }
    } finally { await resetDraft(ROOM).catch(() => {}) }
  } },
  'R2-15': { title: 'Home and gear draw over the chat panel', sizes: ['se', 'ph'], async run(P, ev) {
    const { base } = await ui(P, ROOM)
    await enter(P, ROOM); await press(P, base, /^Chat|Say something/, 100, 2500); await ev.snap('chat-open')
  } },
  'R2-16': { title: 'Private, missing and failed rooms', sizes: ALL, async run(P, ev) {
    // private: a guest opens a closed room
    P.who = 'none'; await load(P, `/museum/r/${BIG}`, `&room=${BIG}`, P.side === 'web' ? 7000 : 14000); await ev.snap('private-as-guest')
    await load(P, '/museum/r/r-nothere0', '&room=r-nothere0', P.side === 'web' ? 7000 : 14000); await ev.snap('missing')
    await P.ctx.route(/\/api\/bootstrap/, (r) => r.fulfill({ status: 500, json: { error: 'boom' } }))
    await load(P, `/museum/r/${BIG}`, `&room=${BIG}`, P.side === 'web' ? 7000 : 14000); await ev.snap('server-error')
    ev.note('server-error = /api/bootstrap answered 500 on this side (the web may not call it for this route)')
  } },
  'R2-17': { title: 'Leaving a room looks broken on desktop', sizes: ['d1080'], async run(P, ev) {
    await enter(P, ROOM); await ev.snap('room')
    const s = { x: 270, y: 330 } // the door body, right of the hanging signs (about 190..285 wide at 1920x1080)
    await tapAt(P, s.x, s.y, 120); await ev.burst('leaving', 24, 100)
    ev.note(`tapped the door at ${s.x},${s.y} (fixed point from the web layout at 1920x1080)`)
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

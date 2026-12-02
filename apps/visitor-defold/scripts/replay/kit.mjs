// Shared locating and flows for the desktop-feel and hall replays. Not an area file (the runner loads
// every .mjs in areas/), so it lives beside run.mjs.
//
// Locating: web controls come from the DOM (ev.find); the Defold side presses the same offset from its
// canvas (its GUI is laid out in the web's CSS px; measured equal for the gear, Home, chat, minimap and
// the volume track at 1920x1080). World points use the camera estimate from identical arrow-key holds.

// Web selectors (DOM). Defold mirrors their stage-relative rects.
export const SEL = {
  gear: '.settings-toggle',
  home: '.chrome-button[aria-label="My room"]',
  chat: '.chat-toggle',
  mapHead: '.minimap-place',
  mapBody: '.minimap-window',
  rowAccount: '.settings-row[aria-label="Your account"]',
  rowBug: '.settings-row[aria-label="Report a problem"]',
  rowEntrance: '.settings-row[aria-label="Back to the entrance"]',
  volume: 'input[aria-label="Volume"]',
  sheetCard: '.bug-report-card',
  sheetQuiet: '.bug-report-card .button.quiet', // Close (sign-in) / Cancel (bug)
  sheetMain: '.bug-report-card .button:not(.quiet)', // Sign in / Send
  email: '.bug-report-card input[aria-label="Email"]',
  password: '.bug-report-card input[aria-label="Password"]',
  bugText: '.bug-report-card textarea',
  homeOpenAccount: '.personal-home-card .button',
  landingStart: '.landing-button.is-start',
  chatInput: '.chat-input',
  chatSend: '.chat-send',
  viewerClose: '.wt-icon[aria-label="Close"]',
  viewerShop: '.wt-shop',
  viewerWallpaper: '.wt-wallpaper',
  computerApp: '.gamedesktop-app',
  computerClose: '.sketchbook-close',
  boardAdd: '.guestboard-button--add',
  noteField: '.sticky-note-field, .sticky-note textarea, .sticky-note input',
}

// World points (hall units) from the hooks build's TM_WORLD probes, lab-views.mjs and lua/hall.lua.
export const AT = {
  painting: { x: 11.8908, y: 2.326, title: "Totoro's Starry Night" },
  wide: { x: 16.2604, y: 1.9736, title: "Mononoke's Meadow" },
  glyph: { x: 64.677, y: 2.326, title: 'Garden Symphony' },
  computer: { x: 57.685, y: 0.936 },
  board: { x: 56.736, y: 1.93 },
  cafe: { x: 51.5612, y: 0.77 },
  cat: { x: 52.1112, y: 1.25 },
  matcha: { x: 52.211, y: 0.868 },
  frontDoor: { x: -0.09, y: 1.0 },
  atelierDoor: { x: -3.6, y: 1.0 },
  pondDoor: { x: 17.3, y: 1.0 }, // from the web's "To the pond" sign at camera 11.25 (d1080)
  pillar: { x: -1.84, y: 0.31 },
}

export const pause = (ev, ms) => ev.sleep(ms)

export async function press(ev, name, sel, opts = {}) {
  const r = await ev.find(name, sel, opts)
  if (!r) return null
  await ev.tapRect(r, opts.hold, opts.after)
  return r
}

export async function settings(ev) {
  await press(ev, 'gear', SEL.gear)
  await ev.sleep(700)
}
// Open Settings and press a row. If the web's expected view (a sheet card, the landing) has not appeared,
// close everything and do it once more; the decision comes from the web and both sides follow it.
const ROW_EXPECT = { 'row-account': SEL.sheetCard, 'row-bug': SEL.sheetCard, 'row-entrance': SEL.landingStart }
export async function settingsRow(ev, name, sel) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    await settings(ev)
    await press(ev, `${name}-${attempt}`, sel)
    await ev.sleep(1200)
    const expect = ROW_EXPECT[name]
    if (!expect || await ev.find(`${name}-opened-${attempt}`, expect, { optional: true, wait: 3000 })) return
    ev.note(`${name}: the web view had not opened after attempt ${attempt}`)
    await escape(ev); await escape(ev)
  }
}

// Give the keyboard back to the scene (after typing in a chat or sheet field), as the runner does at start.
export async function refocus(P, ev) {
  await P.page.evaluate(() => { document.activeElement?.blur?.(); document.querySelector('#canvas, canvas')?.focus() }).catch(() => {})
  await ev.sleep(200)
}
export async function escape(ev, hold = 120) { await ev.key('Escape', hold); await ev.sleep(700) }

// Walk so the target is near the middle of the view, then tap it.
export async function tapThing(ev, p, opts = {}) {
  await ev.walkTo(p.x)
  return ev.tapWorld(p.x, p.y, opts.hold, opts.after)
}

export async function openViewer(ev, p = AT.painting, opts = {}) {
  await tapThing(ev, p, opts)
  if (opts.after !== 0) await ev.sleep(2500)
}

export async function noteWebCursor(ev, P, x, y, what) {
  await P.page.mouse.move(x, y)
  await ev.sleep(400)
  const c = await P.page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? `${getComputedStyle(e).cursor} on ${e.tagName.toLowerCase()}${e.className ? '.' + String(e.className.baseVal ?? e.className).split(' ')[0] : ''}` : 'none' }, [x, y])
  ev.note(`cursor over ${what}: ${c}`)
}

export async function noteFocus(ev, P, what) {
  const f = await P.page.evaluate(() => { const e = document.activeElement; if (!e) return 'none'; return `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${e.className ? '.' + String(e.className.baseVal ?? e.className).split(' ')[0] : ''} "${(e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 30)}"` })
  ev.note(`focus ${what}: ${f}`)
}

// Intercept writes so a replay never posts a bug report or a guest note to the dev database.
export async function interceptWrites(P, ev) {
  const posts = []
  await P.ctx.route('**/api/bugs*', (route) => { posts.push('bugs ' + (route.request().postData() ?? '').slice(0, 120)); return route.fulfill({ status: 204, body: '' }) })
  await P.ctx.route('**/api/guestboard*', (route) => {
    if (route.request().method() !== 'POST') return route.fallback() // GETs go on to the Defold proxy / network
    posts.push('guestboard ' + (route.request().postData() ?? '').slice(0, 120))
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ note: { id: 'replay', name: 'Replay', message: 'replay', color: 'pink' } }) })
  })
  return posts
}

export const apiList = (ev, re = /./) => ev.requests.filter((r) => re.test(r.url)).map((r) => `${r.t}ms ${r.method} ${r.url}`).join(' | ') || 'none'

// Open the chat panel; a press before the page is ready can be lost on either side, so press again once
// if the web's field did not appear (the same second press is made on both sides).
export async function openChat(ev) {
  await press(ev, 'chat', SEL.chat); await ev.sleep(900)
  if (await ev.find('chat-input-1', SEL.chatInput, { optional: true, wait: 3000 })) return true
  if (await ev.find('chat-panel-1', '.chat-panel', { optional: true, wait: 500 })) {
    await ev.snap('chat-panel-without-field')
    ev.note('the web chat panel opened without its text field (presence not connected?); chat typing skipped on both sides')
    return false
  }
  await press(ev, 'chat', SEL.chat); await ev.sleep(1200); ev.note('chat pressed a second time (web field had not appeared)')
  if (await ev.find('chat-input-2', SEL.chatInput, { optional: true, wait: 4000 })) return true
  ev.note('the web chat panel never showed its field (presence may be refused under load); chat typing skipped on both sides')
  return false
}

// The always-visible room chat strip: page DOM over the game. Serves a test-hooks bundle and checks
// the computer placement, the sideways-phone column (with and without safe insets), the opaque chip
// states, the in-strip settings card (mute all, visitor mute, visit alone), sending without walking,
// the scrollable history, and the strip hiding under the viewer/cover. The in-scene chat button must
// stand down only while the page strip is actually up.
//
//   flock apps/visitor-defold/build/.build.lock env SETTINGS=bench/defold/test-hooks.settings VARIANT=debug \
//     bash scripts/build.sh html5 dist/html5-hooks-chat
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-chat-strip.mjs dist/html5-hooks-chat
//
// Screenshots: out/chat-strip/<size>-<state>.png (or OUT=<dir>).
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { artistPieces, bootstrap, hallPage } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const arg = process.argv[2] ?? join(app, 'dist/html5-hooks-chat')
const root = existsSync(join(arg, 'index.html')) ? arg : join(arg, 'TinyMuseums')
const outRoot = process.env.OUT ? resolve(process.env.OUT) : join(app, 'out/chat-strip')
mkdirSync(outRoot, { recursive: true })

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const pieces = join(app, 'assets/pieces')
const fixtureMedia = join(app, 'out/fixture-media/pieces')
const pieceMap = Object.fromEntries([fixtureMedia, pieces].flatMap((d) => (existsSync(d) ? readdirSync(d) : []).map((f) => [`/pieces/${f}`, join(d, f)])))
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/me') return json(res, 200, { member: null })
  if (path === '/api/me/slots') return res.writeHead(409).end()
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/guestboard') return json(res, 200, { notes: [], nextCursor: null })
  if (path === '/api/rooms/hall') return json(res, 200, { slug: 'hall', kind: 'hall', published: [], canEdit: false, open: true })
  if (path === '/api/presence/ticket') return json(res, 404, { error: 'off' })
  if (path === '/api/wallet') return json(res, 200, { is_member: false, balance: 0, items: [], bait: {}, today: { coin: 0, games: 0, note: 0 } })
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  if (artist) {
    const body = artistPieces(decodeURIComponent(artist[1]))
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(404).end()
  }
  if (path === '/api/hall') {
    const body = hallPage(req.url)
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end()
  }
  const file = pieceMap[path] ?? join(root, path)
  try {
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'access-control-allow-origin': '*' }).end(body)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}`

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const last = (lines, re) => { for (let i = lines.length - 1; i >= 0; i--) { const m = re.exec(lines[i]); if (m) return m } return null }
async function waitFor(P, re, ms = 20000) {
  const end = Date.now() + ms
  while (Date.now() < end) { const m = last(P.lines, re); if (m) return m; await sleep(80) }
  return null
}
async function waitValue(fn, ms = 8000) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (await fn()) return true; await sleep(100) }
  return false
}
const checks = []
const allShots = []
function check(size, ok, what, detail = '') {
  checks.push({ size, ok: !!ok, what, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} [${size}] ${what}${detail ? ' — ' + detail : ''}`)
}
async function shot(P, name) {
  await mkdir(P.dir, { recursive: true })
  const file = join(P.dir, `${P.size.id}-${name}.png`)
  await P.page.screenshot({ path: file, scale: 'css' })
  P.shots.push(file)
  allShots.push(file)
  return file
}
const near = (a, b, tol = 2.5) => Math.abs(a - b) <= tol

const seed = (() => {
  const now = Date.now()
  const names = [['pid-ada', 'Ada'], ['pid-bo', 'Bo'], ['pid-cy', 'Cy'], ['pid-dee', 'Dee'], ['pid-eli', 'Eli'], ['pid-fay', 'Fay']]
  const text = [
    'The light in here is lovely this afternoon, especially over by the tall window.',
    'I found a tiny brass key under the bench and left it on the front desk.',
    'Has anyone seen the new painting in the east room yet? It is worth a slow look.',
    'I am going to sit with the pond picture for a while and then find a cup of tea.',
    'The cat by the door has decided that my coat is its bed now.',
    'I left a note in the guest book about the garden painting from last spring.',
    'Does the atelier keep stamps in the little blue box or the wooden drawer?',
    'A quiet museum morning is my favourite kind of morning, honestly.',
    'The little mushroom drawing near the stairs made me smile on the way in.',
    'I am collecting postcards of every room, one small print at a time.',
    'The bench in the hall is the best place to watch people find a painting.',
    'If you are new, start with the pond and work your way back to the hall.',
    'I think the frame in the corner room is older than the painting inside it.',
    'Someone should tell the bunny that the teacup is not a hat.',
    'The gift shop has a new postcard of the pond, and I bought two of them.',
    'If you stand very still by the cafe, the cat will come and sit with you.',
    'I keep meaning to ask who paints the tiny labels under every picture.',
    'The hall is quieter than usual today, which suits the rain outside.',
    'I left my umbrella by the door and hope it is still there when I leave.',
    'A visitor told me the atelier mirror is the best place to adjust a bow.',
  ]
  return text.map((t, i) => ({ pid: names[i % names.length][0], name: names[i % names.length][1], text: t, at: now - (text.length - i) * 1000 }))
})()
function historySeedJson() { return JSON.stringify(seed) }

async function newPage(browser, size) {
  const phone = size.phone
  const ctx = await browser.newContext({
    viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr ?? (phone ? 3 : 1),
    hasTouch: phone, isMobile: phone,
  })
  const page = await ctx.newPage()
  const P = { size, ctx, page, lines: [], dir: join(outRoot, size.id), shots: [] }
  mkdirSync(P.dir, { recursive: true })
  page.on('console', (m) => P.lines.push(m.text()))
  page.on('pageerror', (e) => P.lines.push('pageerror ' + String(e)))
  await page.addInitScript(({ key, value }) => {
    try { sessionStorage.setItem(key, value) } catch (e) {}
  }, { key: 'tiny:chat-history:hall', value: historySeedJson() })
  const query = '?tm=1&nodebug=1' + (phone && size.insets ? `&insets=${size.insets}` : '')
  await page.goto(base + query, { waitUntil: 'domcontentloaded', timeout: 120000 })
  if (!await waitFor(P, /TM_HUD screen /, 45000)) throw new Error('game did not start: ' + P.lines.filter((l) => /error|fail/i.test(l)).slice(-3).join(' | '))
  if (!await waitFor(P, /TM_STATS /, 60000)) throw new Error('hall did not load')
  // The first-visit swipe hint suspends walking for about five seconds; the walk check needs it gone.
  await waitFor(P, /TM_SWIPE show/, 8000)
  await sleep(5200)
  return P
}

async function stripState(P) {
  return P.page.evaluate(() => {
    const strip = document.getElementById('tm-chat-strip')
    const list = document.getElementById('tm-chat-strip-list')
    const form = document.getElementById('tm-chat-strip-form')
    const compose = document.getElementById('tm-chat-strip-compose')
    const input = document.getElementById('tm-chat-strip-text')
    const hide = document.getElementById('tm-chat-strip-hide')
    const people = document.getElementById('tm-chat-strip-people')
    const count = document.getElementById('tm-chat-strip-people-count')
    const send = document.getElementById('tm-chat-strip-send')
    const notice = list.querySelector('.tm-chat-strip-notice')
    const first = list.querySelector('.tm-chat-strip-chip')
    const settingsEl = document.getElementById('tm-chat-strip-settings')
    const settingsHere = document.getElementById('tm-chat-strip-settings-here')
    const settingsState = document.getElementById('tm-chat-strip-settings-state')
    const mute = document.getElementById('tm-chat-strip-mute')
    const muteValue = document.getElementById('tm-chat-strip-mute-value')
    const alone = document.getElementById('tm-chat-strip-alone')
    const aloneHint = document.getElementById('tm-chat-strip-alone-hint')
    const joy = document.getElementById('tm-joy-base')
    const app = document.getElementById('app-container')
    const canvas = document.getElementById('canvas')
    const r = strip.getBoundingClientRect(), a = app.getBoundingClientRect(), j = joy.getBoundingClientRect(), c = canvas.getBoundingClientRect()
    const fr = form.getBoundingClientRect(), sr = send.getBoundingClientRect(), pr = people.getBoundingClientRect()
    const fs = first ? getComputedStyle(first) : getComputedStyle(form)
    const ls = getComputedStyle(list), ss = getComputedStyle(strip), gs = getComputedStyle(settingsEl)
    const safe = window.get_safe_area ? window.get_safe_area() : { top: 0, right: 0, bottom: 0, left: 0 }
    return {
      on: strip.classList.contains('tm-on'), expanded: strip.classList.contains('tm-expanded'), phone: strip.classList.contains('tm-phone'),
      rect: { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom },
      app: { x: a.x, y: a.y, w: a.width, h: a.height, right: a.right, bottom: a.bottom },
      canvas: { x: c.x, y: c.y, w: c.width, h: c.height, right: c.right, bottom: c.bottom },
      joy: { on: joy.classList.contains('tm-on'), x: j.x, y: j.y, w: j.width, h: j.height, top: j.top, bottom: j.bottom },
      safe, vw: innerWidth, vh: innerHeight,
      list: { scrollTop: list.scrollTop, scrollHeight: list.scrollHeight, clientHeight: list.clientHeight },
      form: { x: fr.x, y: fr.y, w: fr.width, h: fr.height, right: fr.right },
      send: { w: sr.width, h: sr.height },
      people: { w: pr.width, h: pr.height, count: count.textContent, aria: people.getAttribute('aria-label') },
      notice: notice ? notice.textContent : '',
      chip: first ? { whiteSpace: fs.whiteSpace, height: first.getBoundingClientRect().height, lineHeight: parseFloat(fs.lineHeight) || 0 } : null,
      formShown: getComputedStyle(form).display !== 'none',
      composeShown: getComputedStyle(compose).display !== 'none',
      hideShown: getComputedStyle(hide).display !== 'none', hideText: hide.textContent,
      inputShown: getComputedStyle(input).display !== 'none', value: input.value, placeholder: input.placeholder,
      inputDisabled: input.disabled, sendDisabled: send.disabled,
      kb: document.getElementById('tm-kb').classList.contains('tm-on'),
      kbInputmode: input.getAttribute('inputmode'),
      active: document.activeElement && document.activeElement.id,
      chips: [...list.querySelectorAll('.tm-chat-strip-chip')].map((n) => ({ name: n.querySelector('b')?.textContent || '', text: n.textContent })),
      listMask: ls.maskImage || ls.webkitMaskImage || 'none',
      chipOpacity: first ? fs.opacity : null,
      noticeOpacity: notice ? getComputedStyle(notice).opacity : null,
      settings: {
        shown: settingsEl.hidden === false && gs.display !== 'none',
        font: gs.fontFamily,
        radius: gs.borderRadius,
        bg: gs.backgroundColor,
        here: settingsHere.textContent,
        state: settingsState.hidden ? '' : settingsState.textContent,
        mute: { pressed: mute.getAttribute('aria-pressed'), value: muteValue.textContent },
        alone: { checked: alone.getAttribute('aria-checked'), on: alone.classList.contains('tm-on'), hint: aloneHint.textContent },
        people: [...document.querySelectorAll('#tm-chat-strip-people-list button[data-pid]')].map((n) => ({
          pid: n.getAttribute('data-pid'), name: n.querySelector('.tm-chat-strip-setting-label')?.textContent || '',
          action: n.querySelector('.tm-chat-strip-setting-value')?.textContent || '', pressed: n.getAttribute('aria-pressed'),
        })),
      },
      stripFont: ss.fontFamily,
    }
  })
}

async function startStrip(P, mode = 'ready') {
  // Hooks builds give the hall a random room key; seed the history under the one it actually joined.
  const join = await waitFor(P, /TM_PRESENCE join (\S+)/, 10000)
  const room = join ? join[1] : 'hall'
  await P.page.evaluate(({ key, value }) => { try { sessionStorage.setItem(key, value) } catch (e) {} },
    { key: 'tiny:chat-history:' + room, value: historySeedJson() })
  await P.page.evaluate((mode) => { window.__tmChatStripTest = mode }, mode)
  await sleep(500)
}

async function setMode(P, mode) {
  await P.page.evaluate((mode) => { window.__tmChatStripTest = mode }, mode)
  await sleep(350)
}

async function waitButton(P, state, ms = 6000) {
  return !!(await waitFor(P, new RegExp('TM_CHAT button ' + state), ms))
}

async function focusStrip(P) {
  const input = P.page.locator('#tm-chat-strip-text')
  if (P.size.phone) await input.tap()
  else await input.click()
  await sleep(300)
}

async function sendMessage(P, text) {
  await focusStrip(P)
  const focused = await stripState(P)
  check(P.size.id, focused.active === 'tm-chat-strip-text', 'the strip input takes the focus', `active=${focused.active}`)
  if (P.size.phone) check(P.size.id, focused.kb, 'the page keyboard tray opens for the strip field', `kb=${focused.kb}`)
  if (P.size.phone) check(P.size.id, focused.kbInputmode === 'none', 'the strip field uses the in-game tray (inputmode none)', `inputmode=${focused.kbInputmode}`)
  await P.page.keyboard.type(text)
  const typed = await stripState(P)
  check(P.size.id, typed.value === text, 'typing fills the strip field', JSON.stringify(typed.value))
  await P.page.keyboard.press('Enter')
  const sent = await waitFor(P, new RegExp('TM_PRESENCE sent ' + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 8000)
  check(P.size.id, !!sent, 'Enter sends through the presence send path', sent ? sent[0] : 'no TM_PRESENCE sent')
  const chip = await waitValue(async () => {
    const s = await stripState(P)
    return s.chips.some((c) => c.text.includes(text) && c.name === 'You')
  }, 8000)
  check(P.size.id, chip, 'the sent message appears as a "You" chip')
  const after = await stripState(P)
  check(P.size.id, after.value === '', 'the strip field clears after the room accepts it', JSON.stringify(after.value))
  check(P.size.id, after.active === 'tm-chat-strip-text', 'focus stays in the strip field after Enter', `active=${after.active}`)
  await shot(P, 'sent')
}

function lastCam(P) {
  const m = last(P.lines, /TM_STATS .*camera=([\d.-]+)/)
  return m ? +m[1] : null
}
async function camAfter(P, mark, ms = 3000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    for (let i = mark; i < P.lines.length; i++) {
      const m = /TM_STATS .*camera=([\d.-]+)/.exec(P.lines[i])
      if (m) return +m[1]
    }
    await sleep(80)
  }
  return null
}

async function typingDoesNotWalk(P) {
  const c0 = lastCam(P)
  await focusStrip(P)
  const mark = P.lines.length
  await P.page.keyboard.down('ArrowRight')
  await sleep(1300)
  await P.page.keyboard.up('ArrowRight')
  const c1 = await camAfter(P, mark)
  check(P.size.id, c0 != null && c1 != null && near(c1, c0, 0.02), 'arrow keys do not move the character while the strip field has focus', `camera ${c0} -> ${c1}`)
  await P.page.keyboard.press('Escape')
  await sleep(300)
  const blurred = await stripState(P)
  check(P.size.id, blurred.active !== 'tm-chat-strip-text', 'Esc blurs the strip field', `active=${blurred.active}`)
  // The hint or the opening intro can still hold the walk for a moment; retry the same key hold.
  let c2 = null
  for (let attempt = 0; attempt < 3 && !(c2 != null && c1 != null && c2 > c1 + 0.05); attempt++) {
    await P.page.evaluate(() => { const c = document.getElementById('canvas'); if (c) c.focus() })
    await sleep(attempt ? 900 : 400)
    const mark2 = P.lines.length
    await P.page.keyboard.down('ArrowRight')
    await sleep(1500)
    await P.page.keyboard.up('ArrowRight')
    c2 = await camAfter(P, mark2)
  }
  check(P.size.id, c1 != null && c2 != null && c2 > c1 + 0.05, 'arrow keys walk again after the field blurs', `camera ${c1} -> ${c2}`)
  if (!(c2 != null && c1 != null && c2 > c1 + 0.05)) console.log('  WALK DEBUG ' + P.lines.filter((l) => /TM_STATS|TM_IN|TM_SWIPE|TM_ROOM|TM_OPEN/.test(l)).slice(-10).join(' | '))
}

async function openSettings(P) {
  const before = await stripState(P)
  await P.page.locator('#tm-chat-strip-people').click()
  const opened = await waitValue(async () => {
    const s = await stripState(P)
    return s.on && s.settings.shown
  }, 6000)
  const s = await stripState(P)
  check(P.size.id, opened, 'the settings control opens the in-strip settings card', JSON.stringify({ on: s.on, shown: s.settings.shown }))
  check(P.size.id, s.on, 'the strip stays up while its settings are open')
  check(P.size.id, !last(P.lines, /TM_CHAT open/), 'the old in-scene chat panel does not open', last(P.lines, /TM_CHAT open/)?.[0] || 'no TM_CHAT open')
  check(P.size.id, s.settings.font === s.stripFont, 'settings use the strip font', `${s.settings.font} vs ${s.stripFont}`)
  check(P.size.id, s.settings.bg !== 'rgba(0, 0, 0, 0)', 'settings card uses the strip panel colour', s.settings.bg)
  check(P.size.id, s.settings.mute.pressed === 'false' && s.settings.alone.checked === 'false',
    'settings show the current mute and visit-alone state', JSON.stringify({ mute: s.settings.mute, alone: s.settings.alone }))
  check(P.size.id, s.settings.people.length === 2 && s.settings.people[0].name === 'Ada' && s.settings.people[1].name === 'Bo',
    'settings list the other visitors with a mute control', JSON.stringify(s.settings.people))
  check(P.size.id, s.settings.here === '3 here', 'settings show how many are here', s.settings.here)
  await shot(P, 'settings')

  await P.page.locator('#tm-chat-strip-people-list button[data-pid="pid-ada"]').click()
  const person = await waitValue(async () => {
    const x = await stripState(P)
    const row = x.settings.people.find((p) => p.pid === 'pid-ada')
    return row && row.pressed === 'true' && row.action === 'Unmute' && !x.chips.some((c) => c.name === 'Ada')
  }, 6000)
  check(P.size.id, person, 'a visitor can be muted from the strip settings and their lines leave the strip')
  check(P.size.id, !!(await waitFor(P, /TM_CHAT strip person pid-ada muted/, 3000)), 'the visitor mute goes through Lua')

  await P.page.locator('#tm-chat-strip-mute').click()
  const muted = await waitValue(async () => {
    const x = await stripState(P)
    return x.settings.mute.pressed === 'true' && x.settings.mute.value === 'Muted' && x.notice === 'Chat is muted'
      && x.settings.state === 'Chat is muted' && x.inputDisabled
  }, 6000)
  check(P.size.id, muted, 'Mute chat works from the strip settings and updates the notice')
  check(P.size.id, !!(await waitFor(P, /TM_CHAT strip mute on/, 3000)), 'the mute setting is saved through Lua')

  await P.page.locator('#tm-chat-strip-alone').click()
  const alone = await waitValue(async () => {
    const x = await stripState(P)
    return x.settings.alone.checked === 'true' && x.settings.alone.on && x.notice === 'Visiting alone'
      && x.settings.state === 'Visiting alone' && x.inputDisabled && /won't see other visitors/.test(x.settings.alone.hint)
  }, 6000)
  check(P.size.id, alone, 'Visit alone works from the strip settings and updates the notice')
  check(P.size.id, !!(await waitFor(P, /TM_CHAT strip alone on/, 3000)), 'the visit-alone setting is saved through Lua')
  if (alone) await shot(P, 'settings-alone')

  // Put the room back in its ready state for the rest of the run.
  await P.page.locator('#tm-chat-strip-alone').click()
  await waitValue(async () => (await stripState(P)).settings.alone.checked === 'false', 5000)
  await P.page.locator('#tm-chat-strip-people-list button[data-pid="pid-ada"]').click()
  await waitValue(async () => (await stripState(P)).settings.people.find((p) => p.pid === 'pid-ada')?.pressed === 'false', 5000)
  await P.page.locator('#tm-chat-strip-mute').click()
  await waitValue(async () => {
    const x = await stripState(P)
    return x.settings.mute.pressed === 'false' && x.notice === '' && !x.inputDisabled
  }, 5000)

  await P.page.locator('#tm-chat-strip-settings-close').click()
  const closed = await waitValue(async () => {
    const x = await stripState(P)
    return !x.settings.shown && x.on && x.formShown
  }, 4000)
  check(P.size.id, closed, 'closing the strip settings returns the message pill')
  const after = await stripState(P)
  check(P.size.id, after.chips.length === 3 && after.chips.some((c) => c.name === 'Ada'),
    'the chat lines are back after settings close', `${before.chips.length} -> ${after.chips.length}`)
}

async function expandDesktop(P) {
  const s = await stripState(P)
  await P.page.mouse.move(s.rect.x + s.rect.w / 2, s.rect.y + s.rect.h / 2)
  await P.page.mouse.wheel(0, -120)
  const open = await waitValue(async () => (await stripState(P)).expanded, 4000)
  check(P.size.id, open, 'mouse-wheel up over the folded strip expands it')
  const e = await stripState(P)
  check(P.size.id, !e.composeShown, 'the message pill hides while expanded')
  check(P.size.id, e.hideShown && e.hideText === 'Hide history', 'the expanded strip shows the "Hide history" chip', `text=${JSON.stringify(e.hideText)}`)
  check(P.size.id, e.list.scrollHeight > e.list.clientHeight + 2, 'the expanded history is taller than its window (scrollable)', `${e.list.scrollHeight} > ${e.list.clientHeight}`)
  const before = e.list.scrollTop
  await P.page.mouse.move(e.rect.x + e.rect.w / 2, e.rect.y + Math.min(e.rect.h - 10, 120))
  await P.page.mouse.wheel(0, -200)
  await sleep(300)
  const scrolled = await stripState(P)
  check(P.size.id, scrolled.list.scrollTop < before - 1, 'the wheel scrolls the history inside the strip', `scrollTop ${before} -> ${scrolled.list.scrollTop}`)
  await shot(P, 'expanded')
  await P.page.locator('#tm-chat-strip-hide').click()
  const folded = await waitValue(async () => !(await stripState(P)).expanded, 4000)
  check(P.size.id, folded, '"Hide history" folds the strip back')
  const f = await stripState(P)
  check(P.size.id, f.formShown && !f.hideShown, 'collapsed shows the pill and hides the Hide chip')
}

async function expandByChipAndSceneClick(P) {
  const chips = P.page.locator('#tm-chat-strip-list .tm-chat-strip-chip')
  if (!await chips.count()) { check(P.size.id, false, 'a chip can be tapped to expand'); return }
  if (P.size.phone) await chips.last().tap()
  else await chips.last().click()
  const open = await waitValue(async () => (await stripState(P)).expanded, 4000)
  check(P.size.id, open, 'tapping a chip expands the strip')
  const p = await emptyCanvasPoint(P)
  await P.page.mouse.click(p.x, p.y)
  const folded = await waitValue(async () => !(await stripState(P)).expanded, 3000)
  check(P.size.id, folded, 'clicking the scene collapses an expanded strip')
}

async function phoneTouchScroll(P) {
  const s = await stripState(P)
  const cdp = await P.ctx.newCDPSession(P.page)
  const x = s.rect.x + s.rect.w / 2
  const y = s.rect.y + Math.min(40, s.rect.h - 60)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }] })
  for (let i = 1; i <= 6; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + i * 11, id: 1, radiusX: 4, radiusY: 4, force: 1 }] })
    await sleep(30)
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await sleep(350)
  const after = await stripState(P)
  check(P.size.id, after.list.scrollTop < s.list.scrollTop - 1, 'touch dragging scrolls the expanded history', `scrollTop ${s.list.scrollTop} -> ${after.list.scrollTop}`)
}

async function joystickStillWorks(P) {
  const s = await stripState(P)
  check(P.size.id, s.joy.on, 'the joystick is still shown while the strip is expanded', `joy=${s.joy.on}`)
  check(P.size.id, s.rect.bottom <= s.joy.top - 14, 'the strip sits above the joystick and its MOVE label', `strip bottom=${s.rect.bottom.toFixed(1)} label top=${(s.joy.top - 14).toFixed(1)}`)
  const geo = await P.page.evaluate(() => {
    const b = document.getElementById('tm-joy-base').getBoundingClientRect()
    const k = document.getElementById('tm-joy-knob').getBoundingClientRect()
    return { cx: b.x + b.width / 2, cy: b.y + b.height / 2, travel: b.width / 2 - k.width / 2 - 2 }
  })
  const cdp = await P.ctx.newCDPSession(P.page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: Math.round(geo.cx), y: Math.round(geo.cy), id: 2, radiusX: 4, radiusY: 4, force: 1 }] })
  await sleep(60)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: Math.round(geo.cx + geo.travel * 0.7), y: Math.round(geo.cy), id: 2, radiusX: 4, radiusY: 4, force: 1 }] })
  await sleep(250)
  const active = await P.page.evaluate(() => !!window.__tmJoystick && window.__tmJoystick.active === true)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  check(P.size.id, active, 'the joystick still takes a drag while the strip is expanded')
}

async function checkModes(P) {
  await setMode(P, 'muted')
  const muted = await waitValue(async () => {
    const s = await stripState(P)
    return s.notice === 'Chat is muted' && s.inputDisabled && s.sendDisabled
  }, 5000)
  check(P.size.id, muted, 'the muted state shows its chip and disables the input')
  if (muted) {
    const s = await stripState(P)
    check(P.size.id, s.noticeOpacity === '1', 'the muted notice is fully opaque', `opacity=${s.noticeOpacity}`)
    await shot(P, 'muted')
  }
  await setMode(P, 'alone')
  const alone = await waitValue(async () => {
    const s = await stripState(P)
    return s.notice === 'Visiting alone' && s.inputDisabled && s.sendDisabled
  }, 5000)
  check(P.size.id, alone, 'the visiting-alone state shows its chip and disables the input')
  if (alone) {
    const s = await stripState(P)
    check(P.size.id, s.noticeOpacity === '1', 'the visiting-alone notice is fully opaque', `opacity=${s.noticeOpacity}`)
    await shot(P, 'alone')
  }
  await setMode(P, 'connecting')
  const connecting = await waitValue(async () => {
    const s = await stripState(P)
    return s.notice === 'Finding the other visitors…' && s.inputDisabled && s.sendDisabled
  }, 5000)
  check(P.size.id, connecting, 'the connecting/closed state shows its notice and disables the input')
  if (connecting) {
    const s = await stripState(P)
    check(P.size.id, s.noticeOpacity === '1', 'the connecting notice is fully opaque', `opacity=${s.noticeOpacity}`)
    await shot(P, 'connecting')
  }
  await setMode(P, 'ready')
  const ready = await waitValue(async () => {
    const s = await stripState(P)
    return s.on && !s.inputDisabled && !s.sendDisabled
  }, 5000)
  check(P.size.id, ready, 'the ready state restores an enabled input')
}

function worldToScreen(rect, wx, wy, camX) {
  const fh = Math.max(6.4, 3.6 / (rect.w / rect.h))
  const camY = fh * (0.7766 - 0.5)
  return { x: rect.x + rect.w / 2 + (wx - camX) * rect.h / fh, y: rect.y + rect.h / 2 - (wy - camY) * rect.h / fh }
}

// A point of the canvas that is neither one of the game's published buttons nor under the strip.
async function emptyCanvasPoint(P) {
  return P.page.evaluate(() => {
    const c = document.getElementById('canvas').getBoundingClientRect()
    const st = window.__tmScreen, lay = window.__tmLayout || { w: st.cssW, h: st.cssH }
    const s = document.getElementById('tm-chat-strip').getBoundingClientRect()
    const list = window.__tmButtons || []
    const inButton = (x, y) => {
      const lx = (x - c.left) * lay.w / c.width, ly = (y - c.top) * lay.h / c.height
      for (let i = 0; i + 3 < list.length; i += 4) if (lx >= list[i] && lx <= list[i] + list[i + 2] && ly >= list[i + 1] && ly <= list[i + 1] + list[i + 3]) return true
      return false
    }
    const samples = [[0.5, 0.2], [0.5, 0.4], [0.35, 0.3], [0.65, 0.3], [0.5, 0.7], [0.25, 0.6], [0.75, 0.6]]
    for (const [fx, fy] of samples) {
      const x = c.left + c.width * fx, y = c.top + c.height * fy
      if (inButton(x, y)) continue
      if (x >= s.x && x <= s.x + s.width && y >= s.y && y <= s.y + s.height) continue
      return { x, y }
    }
    return { x: c.left + c.width / 2, y: c.top + c.height * 0.2 }
  })
}

async function openViewer(P) {
  await P.page.evaluate(() => { window.__tmHook = 'where' })
  if (!await waitFor(P, /TM_WHERE piece /, 8000)) return false
  const pieces = []
  for (const line of P.lines) {
    const m = /TM_WHERE piece ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)/.exec(line)
    if (m && !pieces.some((q) => q.x === +m[1] && q.y === +m[2])) pieces.push({ x: +m[1], y: +m[2], w: +m[3], h: +m[4] })
  }
  for (const piece of pieces) {
    await P.page.evaluate((x) => { window.__tmHook = 'goto:' + x }, piece.x)
    await sleep(1600)
    const st = await stripState(P)
    const cam = lastCam(P) ?? 0
    const at = worldToScreen(st.canvas, piece.x + piece.w / 2, piece.y + piece.h / 2, cam)
    if (at.x < st.canvas.x || at.x > st.canvas.right || at.y < st.canvas.y || at.y > st.canvas.bottom) continue
    if (at.x >= st.rect.x && at.x <= st.rect.right && at.y >= st.rect.y && at.y <= st.rect.bottom) continue
    const mark = P.lines.length
    await P.page.mouse.click(at.x, at.y)
    const end = Date.now() + 5000
    while (Date.now() < end) {
      for (let i = mark; i < P.lines.length; i++) {
        if (/TM_VIEWER show/.test(P.lines[i])) {
          await waitValue(() => P.page.evaluate(() => window.__tmViewerFull === true), 5000)
          return true
        }
      }
      await sleep(120)
    }
  }
  return false
}

async function runDesktop(browser) {
  const size = { id: '1366x768', w: 1366, h: 768, dpr: 1, phone: false }
  let P
  try {
    P = await newPage(browser, size)
    await startStrip(P)
    const visible = await waitValue(async () => (await stripState(P)).on, 8000)
    check(size.id, visible, 'the strip is visible on a computer')
    const s = await stripState(P)
    check(size.id, s.rect.x >= s.app.x && s.rect.right <= s.app.right && s.rect.y >= s.app.y && s.rect.bottom <= s.app.bottom,
      'the strip is inside the game stage', JSON.stringify(s.rect) + ' in ' + JSON.stringify(s.app))
    check(size.id, near(s.rect.x - s.app.x, 36, 3), 'about 36 px from the stage left', `${(s.rect.x - s.app.x).toFixed(1)}px`)
    check(size.id, near(s.app.bottom - s.rect.bottom, 30, 3), 'about 30 px from the stage bottom', `${(s.app.bottom - s.rect.bottom).toFixed(1)}px`)
    check(size.id, near(s.rect.w, 280, 3), 'about 280 px wide', `${s.rect.w.toFixed(1)}px`)
    check(size.id, s.phone === false, 'the computer uses the cream chip styling')
    check(size.id, s.chips.length === 3, 'the folded strip shows the last 3 lines', `chips=${s.chips.length}`)
    check(size.id, s.listMask === 'none', 'the chat list has no top fade mask', s.listMask)
    check(size.id, s.chipOpacity === '1.0000' || s.chipOpacity === '1', 'every visible chat line is fully opaque', `opacity=${s.chipOpacity}`)
    check(size.id, s.placeholder === 'Say hi… (Enter)', 'the computer placeholder names Enter', JSON.stringify(s.placeholder))
    check(size.id, s.people.count === '3' && s.people.aria === 'Chat settings and people here', 'the people/settings control shows the count and its label', JSON.stringify(s.people))
    check(size.id, await waitButton(P, 'hidden'), 'the in-scene chat button is hidden while the strip is up')
    await shot(P, 'collapsed')
    await typingDoesNotWalk(P)
    await sendMessage(P, 'Hello from the strip')
    await openSettings(P)
    await expandDesktop(P)
    await expandByChipAndSceneClick(P)
    const opened = await openViewer(P)
    if (opened) {
      const hidden = await waitValue(async () => !(await stripState(P)).on, 4000)
      check(size.id, hidden, 'the strip hides while the painting viewer is open')
      await shot(P, 'viewer')
      await P.page.keyboard.press('Escape')
      const back = await waitValue(async () => (await stripState(P)).on, 6000)
      check(size.id, back, 'the strip returns when the viewer closes')
    } else {
      await P.page.evaluate(() => { window.__tmViewerFull = true })
      const hidden = await waitValue(async () => !(await stripState(P)).on, 4000)
      check(size.id, hidden, 'the strip hides behind __tmViewerFull (real viewer tap not reachable)')
      await shot(P, 'viewer-flag')
      await P.page.evaluate(() => { window.__tmViewerFull = false })
      check(size.id, false, 'the painting viewer opened from a real painting tap')
    }
    await P.page.evaluate(() => { window.__tmChatStripCovered = true })
    const coverHidden = await waitValue(async () => !(await stripState(P)).on, 4000)
    check(size.id, coverHidden, 'the strip hides under a full-screen cover')
    await P.page.evaluate(() => { window.__tmChatStripCovered = false })
    const coverBack = await waitValue(async () => (await stripState(P)).on, 4000)
    check(size.id, coverBack, 'the strip returns when the cover clears')
    await waitButton(P, 'hidden', 6000)
    await checkModes(P)
  } catch (e) {
    check(size.id, false, 'desktop run completed', String(e && e.message || e))
  } finally { if (P) await P.ctx.close() }
}

async function runPhone(browser, size) {
  let P
  try {
    P = await newPage(browser, size)
    await startStrip(P)
    await waitValue(async () => (await stripState(P)).joy.on, 6000)
    await sleep(300)
    const s = await stripState(P)
    const rightBar = s.vw - s.app.right - s.safe.right
    if (!size.expectVisible) {
      check(size.id, rightBar < 76, 'the usable right bar is below 76 px', `${rightBar.toFixed(1)}px`)
      check(size.id, !s.on, 'no strip when the bar is too narrow (the chat button remains)')
      check(size.id, await waitButton(P, 'shown'), 'the in-scene chat button stays when the strip is hidden')
      check(size.id, s.joy.on, 'the joystick still fills the narrow bar')
      await shot(P, 'hidden-narrow-bar')
      return
    }
    check(size.id, rightBar >= 76, 'the usable right bar is at least 76 px wide', `${rightBar.toFixed(1)}px`)
    check(size.id, s.on, 'the strip is visible in the sideways phone right bar')
    check(size.id, s.phone, 'the phone uses the white chip styling')
    check(size.id, s.rect.x >= s.app.right - 1, 'the strip sits in the bar right of the stage', `strip x=${s.rect.x.toFixed(1)} stage right=${s.app.right.toFixed(1)}`)
    check(size.id, s.rect.right <= s.vw - s.safe.right + 1, 'the strip stays inside the right safe inset', `right=${s.rect.right.toFixed(1)} safe edge=${(s.vw - s.safe.right).toFixed(1)}`)
    check(size.id, s.rect.bottom <= s.joy.top - 14, 'the strip sits above the joystick and its MOVE label', `strip bottom=${s.rect.bottom.toFixed(1)} label top=${(s.joy.top - 14).toFixed(1)}`)
    check(size.id, s.form.x >= s.rect.x && s.form.right <= s.rect.right + 0.5 && s.form.w >= 40, 'the input pill fits the narrow column', JSON.stringify(s.form) + ' in ' + s.rect.w.toFixed(1) + 'px')
    check(size.id, s.send.w <= 16, 'the send button is shrunk for the narrow column', `${s.send.w.toFixed(1)}px`)
    check(size.id, s.chip && s.chip.whiteSpace === 'normal' && s.chip.height >= s.chip.lineHeight * 1.6, 'the narrow chips wrap to more than one line', JSON.stringify(s.chip))
    check(size.id, s.chips.length === 3, 'the folded strip shows the last 3 lines', `chips=${s.chips.length}`)
    check(size.id, s.listMask === 'none', 'the chat list has no top fade mask', s.listMask)
    check(size.id, s.chipOpacity === '1.0000' || s.chipOpacity === '1', 'every visible chat line is fully opaque', `opacity=${s.chipOpacity}`)
    check(size.id, s.placeholder === 'Say hi…', 'the phone placeholder is "Say hi…"', JSON.stringify(s.placeholder))
    check(size.id, s.hideText === 'Hide', 'the phone Hide chip says "Hide"', JSON.stringify(s.hideText))
    check(size.id, s.people.count === '3' && s.people.aria === 'Chat settings and people here', 'the phone people/settings control shows the count and its label', JSON.stringify(s.people))
    check(size.id, await waitButton(P, 'hidden'), 'the in-scene chat button is hidden while the strip is up')
    await shot(P, 'collapsed')
    await openSettings(P)
    await sendMessage(P, 'Hi from the phone')
    await P.page.keyboard.press('Escape')
    await sleep(350)
    const chips = P.page.locator('#tm-chat-strip-list .tm-chat-strip-chip')
    await chips.last().tap()
    const open = await waitValue(async () => (await stripState(P)).expanded, 4000)
    check(size.id, open, 'tapping a chip expands the phone strip')
    const e = await stripState(P)
    check(size.id, !e.composeShown && e.hideShown, 'expanded hides the pill and shows Hide', JSON.stringify({ compose: e.composeShown, hide: e.hideShown, hideText: e.hideText }))
    check(size.id, e.list.scrollHeight > e.list.clientHeight + 2, 'the phone history is scrollable', `${e.list.scrollHeight} > ${e.list.clientHeight}`)
    await shot(P, 'expanded')
    await phoneTouchScroll(P)
    await joystickStillWorks(P)
    await P.page.locator('#tm-chat-strip-hide').tap()
    const folded = await waitValue(async () => !(await stripState(P)).expanded, 4000)
    check(size.id, folded, 'the phone Hide chip folds the strip back')
    await shot(P, 'folded')
    if (size.modes) await checkModes(P)
  } catch (e) {
    check(size.id, false, 'phone run completed', String(e && e.message || e))
  } finally { if (P) await P.ctx.close() }
}

const ONLY = process.env.ONLY || ''
const PHONES = [
  { id: '844x390-nomins', w: 844, h: 390, dpr: 3, phone: true, insets: null, expectVisible: true, modes: true },
  { id: '932x430', w: 932, h: 430, dpr: 3, phone: true, insets: null, expectVisible: true },
  { id: '844x390-insets', w: 844, h: 390, dpr: 3, phone: true, insets: '47,47,0,21', expectVisible: false },
  { id: '844x280', w: 844, h: 280, dpr: 3, phone: true, insets: '47,47,0,21', expectVisible: true },
]
await mkdir(outRoot, { recursive: true })
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
try {
  if (!ONLY || ONLY.includes('desktop')) await runDesktop(browser)
  for (const p of PHONES) {
    if (ONLY && !ONLY.split(',').includes(p.id)) continue
    await runPhone(browser, p)
  }
} finally {
  await browser.close()
  server.close()
}
const failed = checks.filter((c) => !c.ok)
console.log(`\n${checks.length - failed.length} passed, ${failed.length} failed`)
if (failed.length) {
  console.log('\nFAILURES')
  for (const f of failed) console.log(`- [${f.size}] ${f.what}${f.detail ? ': ' + f.detail : ''}`)
}
await writeFile(join(outRoot, 'report.json'), JSON.stringify({ root, checks, shots: allShots }, null, 2), 'utf8')
console.log('\nscreenshots:')
for (const f of allShots) console.log('  ' + f)
process.exit(failed.length ? 1 : 0)

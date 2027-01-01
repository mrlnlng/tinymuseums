// The links a game shares (lua/share.lua) on a staged test-hook bundle (scripts/stage-amplify-web.mjs), for someone who was
// never here before: each opens its own game by itself, its card's Share button hands over the score and the same link,
// the museum is never seen on the way there, and leaving gives back a room with a plain address. The server is scripts/fixture-hall.mjs's guest.
// Usage: node scripts/lab-game-links.mjs <staged hooks bundle> <out-dir>   (ONLY=odyssey-desk,... ; ANGLE=gl-egl with a GPU)
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { artistPieces, bootstrap, hallPage } from './fixture-hall.mjs'
import { serve } from './staged-server.mjs'

const bundle = resolve(process.argv[2]), out = process.argv[3]
mkdirSync(out, { recursive: true })
const only = process.env.ONLY?.split(',')
const browser = await chromium.launch({ args: [`--use-angle=${process.env.ANGLE ?? 'swiftshader'}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
let failed = 0
const check = (ok, what, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${ok ? '' : ' — ' + detail}`) }

function api(path, req) {
  const url = new URL(req.url.replace(/^\/__defold/, ''), 'http://x')
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  const body = path === '/api/bootstrap' ? bootstrap() : path === '/api/hall' ? hallPage(url.href) : artist && artistPieces(artist[1])
  if (body) return [200, JSON.parse(body)]
  return path === '/api/me' ? [200, { member: null }] : [404, { error: 'not_found' }]
}

// `sheet`: the browser has a share sheet; without one the words go to the clipboard.
async function run(name, path, [width, height], sheet, fn) {
  if (only && !only.includes(name)) return
  const site = await serve(bundle)
  site.api = api
  const phone = Math.min(width, height) < 500
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: phone, isMobile: phone })
  await ctx.addInitScript((has) => {
    // What the opening curtain said, and when it began to lift.
    window.__said = []
    const look = () => {
      const b = document.getElementById('tm-boot'), t = b && document.getElementById('tm-boot-load-text')?.textContent
      if (t && window.__said.at(-1) !== t) window.__said.push(t)
      for (const e of b ? document.querySelectorAll('#tm-toolbar, #tm-toolbar-mail, #tm-chat, #tm-chat-open, #tm-joy-base') : [])
        if (e.checkVisibility({ visibilityProperty: true })) window.__over = e.id
      if (b?.__tmHiding) return console.log('TM_COVER off')
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
    window.__shared = []
    // As a real browser: nothing is shared without a finished tap.
    const take = (how) => async (d) => {
      if (!navigator.userActivation.isActive) throw new DOMException('no tap', 'NotAllowedError')
      window.__shared.push([how, d.text ?? d])
    }
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: has ? () => true : undefined })
    Object.defineProperty(navigator, 'share', { configurable: true, value: has ? take('sheet') : undefined })
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: take('clipboard') } })
  }, sheet)
  const page = await ctx.newPage(), lines = [], at = {}
  page.on('console', (m) => { const t = m.text(); lines.push(t); at[t.split(' ').slice(0, 2).join(' ')] ??= Date.now(); if (/^ERROR/.test(t)) check(false, `${name}: no script error`, t.slice(0, 300)) })
  const until = async (re, from = 0, ms = 60000) => {
    const end = Date.now() + ms
    while (Date.now() < end) { const line = lines.slice(from).find((l) => re.test(l)); if (line) return line; await page.waitForTimeout(50) }
    throw new Error(`no ${re}: ${lines.filter((l) => /^(TM_(PACK|ROOM|ODYSSEY|FISH (open|closed|phase)|POND|READY|TURN|SHARE)|ERROR)/.test(l)).slice(-12).join(' | ')}`)
  }
  const press = async (x, y) => {
    // The game's CSS px: a sideways phone shows a larger page, shrunk.
    const box = await page.locator('#canvas').boundingBox(), k = box.width / (await page.evaluate(() => window.__tmLayout.w))
    x *= k; y *= k
    if (phone) await page.touchscreen.tap(box.x + x, box.y + y)
    else await page.mouse.click(box.x + x, box.y + y, { delay: 80 })
  }
  // Called once the game is open: the curtain with its name was up until then, and is gone now.
  const direct = async (open, game) => {
    await until(/^TM_COVER off/)
    const [said, over] = await page.evaluate(() => [window.__said, window.__over]), gap = at['TM_COVER off'] - at[open]
    check(Math.abs(gap) < 700, `${name}: the curtain lifts on the game`, `${gap} ms from its opening`)
    check(!over, `${name}: none of the room's buttons show over it`, over)
    check(said.length > 1 && said.every((t, i) => t.includes(game) && (!i || parseInt(t.match(/\d+/)) >= parseInt(said[i - 1].match(/\d+/)))), `${name}: and only ever named it, counting up once`, said.join(' | '))
  }
  // A first visit by a game's link downloads the small build, and the museum only once the game is left.
  const first = () => page.evaluate(() => [!!window.__tmGameLink, performance.getEntriesByType('resource').filter((r) => /arcd/.test(r.name)).reduce((n, r) => n + r.encodedBodySize, 0) / 1e6])
  const small = async () => { const [link, mb] = await first(); check(link && mb > 5 && mb < 12, `${name}: without the museum's download`, `${mb.toFixed(1)} MB`) }
  const museum = async () => {
    await page.waitForFunction(() => window.__tmRoute && !window.__tmGameLink, null, { timeout: 20000 }); await until(/^TM_ROOM enter/, lines.length - 1)
    const [, mb] = await first(); check(mb > 20, `${name}: leaving it loads the museum`, `${mb.toFixed(1)} MB`)
  }
  const v = {
    direct, small, museum,
    page, lines, until, press,
    shot: (n) => page.screenshot({ path: join(out, `${name}-${n}.png`) }),
    playing: () => new URL(page.url()).searchParams.get('play'),
    shared: async () => { await until(/^TM_SHARE (shared|copied)/); return page.evaluate(() => window.__shared) },
    origin: site.base,
  }
  let film
  try {
    const t = Date.now()
    await page.goto(site.base + path, { waitUntil: 'domcontentloaded' })
    film = setInterval(() => { if (!at['TM_COVER off']) v.shot('way').catch(() => {}) }, 2500)
    await fn(v, () => ((Date.now() - t) / 1000).toFixed(1))
  } catch (e) { check(false, name, String(e).slice(0, 1200)); await v.shot('failed').catch(() => {}) }
  clearInterval(film); await ctx.close(); site.close()
}

const gave = (list, sheet, words, link) => list.length === 1 && list[0][0] === (sheet ? 'sheet' : 'clipboard') && words.test(list[0][1]) && list[0][1].endsWith('\n' + link)

const odyssey = (name, size, sheet) => run(name, '/museum?play=odyssey&tm=1', size, sheet, async (v, secs) => {
  const { page, lines, until, press, shot, playing } = v
  await until(/^TM_ODYSSEY open/); console.log(`${name}: open after ${secs()} s`)
  await v.direct('TM_ODYSSEY open', 'The Odyssey Dash')
  await v.small()
  await page.waitForTimeout(1000); await shot('open')
  check(!lines.some((l) => /^TM_WELCOME (open|show)/.test(l)), `${name}: no welcome card under the game`)
  check(playing() === 'odyssey', `${name}: the address names the game`, page.url())
  check(!lines.some((l) => /^TM_TURN upright/.test(l)), `${name}: no asking to hold the phone upright on the way`)
  check(!await page.locator('#tm-turn').isVisible(), `${name}: no turn card over the game`)
  const hit = async (label) => {
    const at = lines.filter((l) => /^TM_ODYSSEY_HITS/.test(l)).at(-1).match(new RegExp(` ${label}:([\\d.,-]+)`))
    if (!at) throw new Error(`no ${label}: ${lines.filter((l) => /^TM_ODYSSEY_HITS/.test(l)).at(-1)}`)
    const [x, y, w, h] = at[1].split(',').map(Number)
    await press(x + w / 2, y + h / 2)
  }
  await hit('start'); await page.waitForTimeout(700)
  await page.keyboard.press('Escape'); await page.waitForTimeout(700)
  await hit('start'); await until(/^TM_ODYSSEY intro/); await page.waitForTimeout(600)
  await press(size[0] / 3, size[1] / 3); await shot('intro'); await until(/^TM_ODYSSEY run/)
  await page.waitForTimeout(2500); await shot('run')
  await page.evaluate(() => { window.__tmOdyssey = 3 })
  const points = Number((await until(/^TM_ODYSSEY game_over/)).match(/points=(\d+)/)[1])
  await page.waitForTimeout(1600); await shot('card')
  await page.waitForTimeout(4500) // the last tap no longer counts as the browser's "just tapped"
  await hit('share')
  const list = await v.shared()
  check(gave(list, sheet, new RegExp(`I scored ${points.toLocaleString('en-US')} points`), `${v.origin}/museum?play=odyssey`), `${name}: Share hands over the score and the link`, JSON.stringify(list))
  await page.waitForTimeout(400); await shot('shared')
  await hit(size[0] < size[1] ? 'close' : 'museum'); await until(/^TM_ODYSSEY close/); await v.museum()
  check(playing() === null, `${name}: leaving takes the game out of the address`, page.url())
  await until(/^TM_WELCOME (open|show)/); check(true, `${name}: Peanut's welcome comes once the hall is back`)
})

const fishing = (name, size, sheet, upright) => run(name, '/museum/pond?play=fishing&tm=1', size, sheet, async (v, secs) => {
  const { page, lines, until, press, shot, playing } = v
  await until(/^TM_FISH open/); console.log(`${name}: open after ${secs()} s`)
  await v.direct('TM_FISH open', 'the fishing pond')
  await v.small()
  await page.waitForTimeout(1500); await shot('open')
  check(!lines.some((l) => /^TM_TURN upright/.test(l)), `${name}: no asking to hold the phone upright on the way`)
  check(playing() === 'fishing', `${name}: the address names the game`, page.url())
  // Upright: boxes are in px of a window 402 wide. One whole catch is played on its big button.
  const [f, bx, by] = upright ? (await until(/^TM_FISH upright/)).match(/[\d.]+/g).map(Number) : []
  const screen = ([x, y, w, h]) => [x * f, y * f, w * f, h * f]
  if (upright) {
    const [x, y] = screen([bx, by, 0, 0])
    await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(450); await shot('cast'); await page.waitForTimeout(130); await page.mouse.up()
    await until(/^TM_FISH phase waiting/); await shot('wait')
    await until(/^TM_FISH phase bite/); await page.evaluate(() => { window.__tmFishAuto = 1 })
    await page.mouse.down(); await page.mouse.up(); await shot('bite')
    await until(/^TM_FISH phase reeling/); await page.waitForTimeout(700); await shot('reel')
    await until(/^TM_FISH card/); await page.waitForTimeout(600); await shot('caught')
    check(true, `${name}: a fish is caught with the one big button`)
  }
  const seen = lines.length
  await page.evaluate(() => { window.__tmFishForce = 'reveal crab uncommon shiny 14.2' })
  let at = (await until(/^TM_FISH rect share/, seen)).split(' ').slice(3).map(Number)
  if (upright) at = screen(at)
  await page.waitForTimeout(600); await shot('card')
  await page.waitForTimeout(4500)
  await press(at[0] + at[2] / 2, at[1] + at[3] / 2)
  const list = await v.shared()
  check(gave(list, sheet, /^My catch at the .* pond: Hermit Palette \(Uncommon\)! Can you beat it\?/, `${v.origin}/museum/pond?play=fishing`), `${name}: Share hands over the catch and the link`, JSON.stringify(list))
  await page.waitForTimeout(400); await shot('shared')
  check(!lines.some((l) => /^TM_FISH kept/.test(l)), `${name}: sharing leaves the card up`)
  let from = lines.length
  if (upright) await press(...screen([37, 38, 0, 0])) // the X, with the catch card still up
  else await page.evaluate(() => { window.__tmFishClose = '1' })
  await until(/^TM_POND fishing closed/, from); await v.museum(); await until(/^TM_ROOM enter hall/, from); await page.waitForTimeout(600); await shot('left')
  check(playing() === null && new URL(page.url()).pathname === '/museum', `${name}: leaving it is the museum, with a plain address`, page.url())
  check(lines.filter((l) => /^TM_FISH open /.test(l)).length === 1, `${name}: it opened once`)
  from = lines.length
  await page.goto(v.origin + '/museum/pond?tm=1'); await until(/^TM_ROOM enter pond/, from); await page.waitForTimeout(1500)
  await page.evaluate(() => { window.__tmPond = 'spot 2' }); await until(/^TM_FISH open/, from)
  check(playing() === 'fishing', `${name}: fishing opened by hand is in the address too`, page.url())
  await page.evaluate(() => { window.__tmFishClose = '1' }); await until(/^TM_POND fishing closed/, from); await page.waitForTimeout(600)
  check(playing() === null && new URL(page.url()).pathname === '/museum/pond', `${name}: and leaving that one stays at the pond`, page.url())
})

await odyssey('odyssey-desk', [1366, 768], false)
await odyssey('odyssey-phone', [844, 390], true)
await odyssey('odyssey-upright', [390, 844], true)
await fishing('fishing-desk', [1366, 768], false)
await fishing('fishing-phone', [844, 390], true)
await fishing('fishing-upright', [390, 844], true, true)
// The fishing link without /pond: still the game, not the hall.
await run('fishing-short', '/museum?play=fishing&tm=1', [390, 844], true, async ({ page, until, playing, direct }) => {
  await until(/^TM_FISH open/); await direct('TM_FISH open', 'the fishing pond')
  check(playing() === 'fishing' && new URL(page.url()).pathname === '/museum/pond', 'fishing-short: opens the game at the pond', page.url())
})
// Leave works in the middle of a run too.
await run('odyssey-leave', '/museum?play=odyssey&tm=1', [390, 844], true, async ({ page, lines, until, press, museum, playing }) => {
  const hit = async (label) => {
    const [x, y, w, h] = lines.filter((l) => /^TM_ODYSSEY_HITS/.test(l)).at(-1).match(new RegExp(` ${label}:([\\d.,-]+)`))[1].split(',').map(Number)
    await press(x + w / 2, y + h / 2)
  }
  await until(/^TM_COVER off/); await page.waitForTimeout(1500)
  await hit('start'); await page.waitForTimeout(700); await page.keyboard.press('Escape'); await page.waitForTimeout(700)
  await hit('start'); await until(/^TM_ODYSSEY intro/); await page.waitForTimeout(600); await press(130, 280); await until(/^TM_ODYSSEY run/); await page.waitForTimeout(800)
  await hit('close'); await until(/^TM_ODYSSEY close/); await museum()
  check(playing() === null, 'odyssey-leave: one tap leaves a run', page.url())
})
await browser.close()
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)

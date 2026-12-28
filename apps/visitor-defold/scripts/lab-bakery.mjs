// Icing on Top over the hall, on a staged test-hook bundle (scripts/stage-amplify-web.mjs): its own download from the
// computer's tile and from ?play=bakery, Not now, Try again, reopening, the hidden tab, both ways up on a phone, and
// a hall that works afterwards. The hall is scripts/fixture-hall.mjs's, so nothing else has to run.
// Usage: node scripts/lab-bakery.mjs <staged hooks bundle> <out-dir>   (ONLY=tile,link,retry,sideways,back; ANGLE=gl-egl with a GPU)
import { mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { artistPieces, bootstrap, hallPage } from './fixture-hall.mjs'
import { serve } from './staged-server.mjs'

const bundle = resolve(process.argv[2]), out = process.argv[3]
mkdirSync(out, { recursive: true })
const only = process.env.ONLY?.split(',')
const parts = JSON.parse(readFileSync(join(bundle, 'packs/manifest.json'), 'utf8')).packs.bakery.parts.map((part) => part.file)
const isPack = (path) => parts.some((file) => path.endsWith(file))
const browser = await chromium.launch({ args: [`--use-angle=${process.env.ANGLE ?? 'swiftshader'}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
let failed = 0
const check = (ok, what, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${ok ? '' : ' — ' + detail}`) }

function api(path, req) {
  const url = new URL(req.url.replace(/^\/__defold/, ''), 'http://x')
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  const body = path === '/api/bootstrap' ? bootstrap() : path === '/api/hall' ? hallPage(url.href) : artist && artistPieces(artist[1])
  if (body) return [200, JSON.parse(body)]
  return path === '/api/me' ? [200, { member: null }] : [404, { error: 'not_found' }]
}

/** One visitor. `fresh`: never here before, so Peanut's welcome is due. */
async function run(name, path, size, fn, { rule = null, fresh = false, phone = Math.min(...size) < 500 } = {}) {
  if (only && !only.includes(name)) return
  const site = await serve(bundle)
  site.api = api
  site.rule = rule
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, hasTouch: phone, isMobile: phone })
  if (!fresh) await ctx.addInitScript(() => sessionStorage.setItem('tiny-museum:peanut-welcome', '1'))
  const page = await ctx.newPage(), lines = []
  page.on('console', (m) => { const t = m.text(); lines.push(t); if (/^ERROR/.test(t)) check(false, `${name}: no script error`, t.slice(0, 300)) })
  const until = async (re, from = 0, ms = 60000) => {
    const end = Date.now() + ms
    while (Date.now() < end) { const line = lines.slice(from).find((l) => re.test(l)); if (line) return line; await page.waitForTimeout(50) }
    throw new Error(`no ${re}: ${lines.filter((l) => /^(TM_(PACK|ROOM|BAK|MG|READY|TURN)|ERROR)/.test(l)).slice(-8).join(' | ')}`)
  }
  // The game's CSS px: a sideways phone shows a larger page, shrunk.
  const frame = () => page.evaluate(() => window.__tmLayout)
  const tap = async (x, y) => {
    const box = await page.locator('#canvas').boundingBox(), k = box.width / (await frame()).w
    if (phone) await page.touchscreen.tap(box.x + x * k, box.y + y * k)
    else await page.mouse.click(box.x + x * k, box.y + y * k, { delay: 80 })
  }
  const v = {
    site, page, lines, until, tap, frame,
    packs: () => site.requests.filter(isPack).length,
    opened: (from = 0) => lines.slice(from).filter((l) => /^TM_BAKERY open/.test(l)).length,
    playing: () => new URL(page.url()).searchParams.get('play'),
    hook: () => page.evaluate(() => { window.__tmBakery = 1 }),
    shot: (n) => page.screenshot({ path: join(out, `${name}-${n}-${size.join('x')}.png`) }),
    card: page.locator('#tm-pack'),
    /** The game's own close, where it last said it is. */
    leave: async () => {
      // These rects are in the canvas's own CSS px, so they need no frame scale.
      const press = async (button) => {
        const at = lines.filter((l) => /^TM_BAKERY_HITS/.test(l)).at(-1)?.match(new RegExp(` ${button}:([\\d.,]+)`))
        if (!at) return false
        const [x, y, w, h] = at[1].split(',').map(Number), box = await page.locator('#canvas').boundingBox()
        if (phone) await page.touchscreen.tap(box.x + x + w / 2, box.y + y + h / 2)
        else await page.mouse.click(box.x + x + w / 2, box.y + y + h / 2, { delay: 80 })
        return true
      }
      const from = lines.length
      if (!await press('leave')) { await press('pause'); await page.waitForTimeout(500); await press('leave') }
      await until(/^TM_BAKERY close/, from)
      await page.waitForTimeout(800)
    },
    /** The bunny answers the arrow keys. */
    walks: async (when) => {
      const at = async () => { const from = lines.length; await page.evaluate(() => { window.__tmHook = 'where' }); return Number((await until(/^TM_WHERE character/, from)).split(' ')[2]) }
      const was = await at()
      await page.keyboard.down('ArrowRight'); await page.waitForTimeout(1500); await page.keyboard.up('ArrowRight')
      const now = await at()
      check(now - was > 0.3, `${name}: the hall can be walked ${when}`, `${was} -> ${now}`)
    },
  }
  try {
    await page.goto(site.base + path, { waitUntil: 'domcontentloaded' })
    await until(/^TM_READY/)
    await fn(v)
  } catch (e) { check(false, name, String(e).slice(0, 600)); await v.shot('failed').catch(() => {}) }
  await ctx.close(); site.close()
}

await Promise.all([
  // The computer's tile; a name in ?play= that is no game of ours does nothing.
  ...[[1366, 768], [390, 844], [844, 390], [844, 390, 'mouse']].map(([w, h, mouse]) => [[w, h], mouse]).map(([size, mouse]) => run('tile', '/museum?tm=1&play=cake', size, async ({ site, page, lines, until, tap, frame, packs, opened, hook, shot, card, leave, walks }) => {
    const at = size.join('x') + (mouse ? ' window' : '')
    await until(/^TM_INTRO done/)
    await page.waitForTimeout(1500)
    check(packs() === 0 && opened() === 0, `tile ${at}: the hall asks for no bakery and opens none`, String(packs()))
    const sideways = page.getByText('Keep playing sideways')
    if (await sideways.isVisible()) { await sideways.click(); await page.waitForTimeout(500) }
    site.rule = (path) => (isPack(path) ? { wait: 3000 } : null)
    await page.evaluate(() => { window.__tmOdyssey = 2 })
    const hits = await until(/^TM_MG desktop.* bakery:/)
    const boxes = [...hits.matchAll(/ [\w ]+:([\d.,-]+)/g)].map((m) => m[1].split(',').map(Number))
    const { w: W, h: H } = await frame()
    check(boxes.length >= 4 && boxes.every(([x, y, w, h]) => x >= 0 && y >= 0 && x + w <= W && y + h <= H),
      `tile ${at}: every tile and button is on the screen`, `${W}x${H} ${hits}`)
    await page.waitForTimeout(600); await shot(mouse ? 'computer-window' : 'computer')
    const [x, y, w, h] = hits.match(/ bakery:([\d.,]+)/)[1].split(',').map(Number)
    await tap(x + w / 2, y + h / 2)
    await until(/^TM_PACK download bakery/)
    check(/Icing on Top/.test(await card.innerText()), `tile ${at}: a card says what is coming`)
    await page.getByRole('button', { name: 'Not now' }).click()
    await page.waitForTimeout(400)
    check(await card.count() === 0, `tile ${at}: Not now puts the card away`)
    await until(/^TM_PACK ready bakery/)
    await page.waitForTimeout(1000)
    check(opened() === 0 && await card.count() === 0, `tile ${at}: the game does not open by itself afterwards`)
    const had = packs()
    for (let i = 0; i < 2; i++) {
      const from = lines.length
      await hook(); await until(/^TM_BAKERY open/, from); await page.waitForTimeout(600)
      if (!i) await shot('game')
      await leave()
    }
    check(packs() === had && had > 0, `tile ${at}: opening it again downloads nothing`, `${had} -> ${packs()}`)
    await walks(`after leaving at ${at}`)
  }, mouse ? { phone: false } : {})),
  // The direct link, for someone never here before.
  run('link', '/museum?play=bakery&tm=1', [1366, 768], async ({ page, lines, until, opened, playing, shot, leave, walks }) => {
    await until(/^TM_BAKERY open/); await page.waitForTimeout(4000); await shot('game')
    check(opened() === 1, 'link: the game opens once', String(opened()))
    check(!lines.some((l) => /^TM_WELCOME (open|show)/.test(l)), 'link: no welcome card under the game')
    check(playing() === 'bakery', 'link: the address keeps the game while it is open', page.url())
    const hide = (on) => page.evaluate((hidden) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
      document.dispatchEvent(new Event('visibilitychange'))
    }, on)
    await hide(true); await until(/^TM_BAKERY suspend/); await hide(false)
    check(true, 'link: a hidden tab suspends the game')
    let from = lines.length
    await page.reload(); await until(/^TM_BAKERY open/, from); await page.waitForTimeout(1000)
    check(true, 'link: a reload comes back to the game')
    await leave()
    check(playing() === null && /tm=1/.test(page.url()), 'link: leaving takes the game out of the address', page.url())
    await until(/^TM_WELCOME open/, from)
    check(true, "link: Peanut's welcome comes once the hall is back")
    from = lines.length
    await page.reload(); await until(/^TM_INTRO done/, from); await page.waitForTimeout(1500)
    check(opened(from) === 0, 'link: a reload after leaving stays in the hall')
    await walks('after leaving and a reload')
  }, { fresh: true }),
  run('retry', '/museum?play=bakery&tm=1', [390, 844], async ({ site, page, lines, until, opened, playing, shot, card, leave }) => {
    await until(/^TM_PACK fail bakery/)
    check(/Icing on Top couldn't open/.test(await card.innerText()), 'retry: a failed download says so', await card.innerText())
    await shot('failed')
    site.rule = null
    await page.getByRole('button', { name: 'Try again' }).click()
    await until(/^TM_BAKERY open/); await page.waitForTimeout(1200); await shot('game')
    check(await card.count() === 0 && opened() === 1, 'retry: Try again opens the game')
    check(!lines.some((l) => /^TM_TURN (up|side)/.test(l)), 'retry: an upright phone is asked for nothing')
    await leave()
    check(playing() === null, 'retry: leaving takes the game out of the address', page.url())
  }, { rule: (path) => (isPack(path) ? { status: 503 } : null) }),
  run('sideways', '/museum?play=bakery&tm=1', [844, 390], async ({ page, lines, until, shot, leave }) => {
    await until(/^TM_BAKERY open/); await page.waitForTimeout(1200); await shot('game')
    check(!await page.locator('#tm-turn').isVisible(), 'sideways: no turn card over the game')
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(1200); await shot('turned-upright')
    check(!await page.locator('#tm-turn').isVisible(), 'sideways: nor after turning the phone upright')
    await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(1200)
    const from = lines.length
    await leave(); await until(/^TM_TURN upright/, from)
    check(true, 'sideways: the hall asks again after leaving')
  }),
  run('back', '/museum?tm=1', [1366, 768], async ({ page, lines, until, hook, playing, opened }) => {
    await page.evaluate(() => { window.__tmRoom = 'atelier' }); await until(/^TM_ROOM enter atelier/)
    await page.waitForTimeout(1500)
    let from = lines.length
    await page.evaluate(() => { window.__tmRoom = 'hall' }); await until(/^TM_READY/, from)
    await hook(); await until(/^TM_BAKERY open/, from); await page.waitForTimeout(500)
    from = lines.length
    await page.goBack(); await until(/^TM_ROOM enter atelier/, from); await page.waitForTimeout(1500)
    check(playing() === null && opened(from) === 0, "back: the browser's Back closes the game with the hall", page.url())
    await hook(); await until(/^TM_BAKERY open/, from)
    check(true, 'back: and the game can be opened again')
  }),
])
await browser.close()
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)

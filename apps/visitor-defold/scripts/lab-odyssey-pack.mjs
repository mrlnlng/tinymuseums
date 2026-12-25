// The Odyssey Dash as a download of its own, on staged test-hook bundles (scripts/stage-amplify-web.mjs): the card
// while it comes, Not now, Try again, reopening without a second download, and a tab left open over a release.
// Usage: node scripts/lab-odyssey-pack.mjs <staged hooks bundle> <out-dir> [<another staged bundle, as the next release>]   (ONLY=back,retry,release,shots)
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { serve } from './staged-server.mjs'

const [bundle, out, nextRelease] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const only = process.env.ONLY?.split(',')
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required'] })
let failed = 0
const check = (ok, what, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${ok ? '' : ' — ' + detail}`) }

async function run(name, path, size, fn) {
  if (only && !only.includes(name.split('-')[0])) return
  const site = await serve(bundle)
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, hasTouch: size[0] < 900, isMobile: size[0] < 900 })
  // A visitor who has been here: no welcome or account card over what is being looked at.
  await ctx.addInitScript(() => {
    localStorage.setItem('tm.account.nudge', '1')
    sessionStorage.setItem('tiny-museum:peanut-welcome', '1')
    localStorage.setItem('tm:letters:guest', JSON.stringify({ delivered: [0, 1, 2, 3, 4], opened: [0, 1, 2, 3, 4], completed: [0, 1, 2, 3], counters: {}, seen: {} }))
  })
  const page = await ctx.newPage(), lines = []
  page.on('console', (m) => { const t = m.text(); lines.push(t); if (/^ERROR/.test(t)) check(false, `${name}: no script error`, t.slice(0, 300)) })
  const until = async (re, from = 0, ms = 45000) => {
    const end = Date.now() + ms
    while (Date.now() < end) { if (lines.slice(from).some((l) => re.test(l))) return true; await page.waitForTimeout(50) }
    check(false, `${name}: ${re}`, lines.filter((l) => /^TM_(PACK|ROOM|ODY)/.test(l)).slice(-8).join(' | '))
    return false
  }
  const packs = () => site.requests.filter((p) => p.endsWith('/pack.bin')).length
  const open = () => page.evaluate(() => { window.__tmOdyssey = 1 })
  const shot = (n) => page.screenshot({ path: join(out, `${n}-${size.join('x')}.png`) })
  try {
    await page.goto(site.base + path, { waitUntil: 'domcontentloaded' })
    await until(/^TM_ROOM enter/)
    await page.waitForTimeout(2500)
    await fn({ site, page, lines, until, packs, open, shot })
  } catch (e) { check(false, name, String(e).slice(0, 300)) }
  await ctx.close(); site.close()
}
const playing = (lines, from = 0) => lines.slice(from).some((l) => /^TM_ODYSSEY open/.test(l))
/** The game's red X, where it last said it is. */
async function leave(page, lines) {
  const at = lines.filter((l) => /^TM_ODYSSEY_HITS/.test(l)).at(-1)?.match(/ close:([\d.]+),([\d.]+),([\d.]+),([\d.]+)/)?.slice(1).map(Number)
  const box = await page.locator('#canvas').boundingBox()
  if (at) await page.mouse.click(box.x + at[0] + at[2] / 2, box.y + at[1] + at[3] / 2, { delay: 80 })
  await page.waitForTimeout(1200)
}
const card = (page) => page.locator('#tm-pack')
const slowPacks = (ms) => (path) => (path.endsWith('/pack.bin') ? { wait: ms } : null)

await Promise.all([
  run('back', '/museum?tm=1', [1366, 768], async ({ site, page, lines, until, packs, open, shot }) => {
    check(packs() === 0, 'the hall asks for no pack', String(packs()))
    await shot('hall')
    site.rule = slowPacks(3000)
    await open()
    await until(/^TM_PACK download odyssey/)
    check(await card(page).isVisible() && /Odyssey Dash/.test(await card(page).innerText()), 'a card says what is coming')
    await shot('card')
    await page.getByRole('button', { name: 'Not now' }).click()
    await page.waitForTimeout(400)
    check(await card(page).count() === 0, 'Not now puts the card away')
    await until(/^TM_PACK ready odyssey/)
    await page.waitForTimeout(1500)
    check(!playing(lines) && await card(page).count() === 0, 'the game does not open by itself afterwards')
    const had = packs()
    for (let i = 0; i < 2; i++) {
      const from = lines.length
      await open()
      await until(/^TM_ODYSSEY open/, from)
      await page.waitForTimeout(1500)
      if (!i) await shot('game')
      await leave(page, lines)
    }
    check(packs() === had, 'opening it again downloads nothing', `${packs() - had}`)
  }),
  run('retry', '/museum?tm=1', [390, 844], async ({ site, page, lines, until, open, shot }) => {
    site.rule = (path) => (path.endsWith('/pack.bin') ? { status: 503 } : null)
    await open()
    await until(/^TM_PACK fail odyssey/)
    check(/Odyssey Dash couldn't open/.test(await card(page).innerText()), 'a failed download says so', await card(page).innerText())
    await shot('failed')
    site.rule = null
    await page.getByRole('button', { name: 'Try again' }).click()
    await until(/^TM_ODYSSEY open/)
    await page.waitForTimeout(1500)
    check(await card(page).count() === 0, 'Try again opens the game')
    await shot('game')
  }),
  nextRelease && run('release', '/museum?tm=1', [1366, 768], async ({ site, page, until, open, lines }) => {
    site.use(nextRelease)
    await open()
    await until(/^TM_ODYSSEY open/)
    const from = lines.length
    await leave(page, lines)
    await page.evaluate(() => { window.__tmRoom = 'pond' })
    await until(/^TM_ROOM enter pond/, from)
    check(!lines.some((l) => /^TM_PACK fail/.test(l)), 'a tab from before a release opens its own rooms', lines.filter((l) => /TM_PACK fail/.test(l)).join())
  }),
  // What moved out of the first download, or into smaller sets of pictures, as a visitor sees it.
  ...(process.env.SIZES ?? '1366x768,390x844').split(',').map((size) => size.split('x').map(Number)).map((size) =>
    run('shots', '/museum?tm=1', size, async ({ page, until, shot, lines }) => {
      await page.evaluate(() => { window.__tmHook = 'where' }); await page.waitForTimeout(800)
      const door = lines.filter((l) => /^TM_WHERE/.test(l) && /odyssey/.test(l)).at(-1)
      const x = Number(process.env.DOOR ?? door?.match(/ (-?\d+\.\d+)/)?.[1] ?? 19.5)
      const sideways = page.getByText('Keep playing sideways')
      if (await sideways.isVisible()) { await sideways.click(); await page.waitForTimeout(800) }
      await page.evaluate((to) => { window.__tmHook = `goto:${to}` }, x); await page.waitForTimeout(3500)
      await shot('sailing-door')
      await page.locator('#tm-toolbar-mail').click({ timeout: 5000 }); await page.waitForTimeout(1500)
      await shot('letter')
      await page.evaluate(() => { window.__tmSheet = 'help' }); await page.waitForTimeout(2500)
      await shot('help')
    })),
  ...(process.env.SIZES ?? '1366x768,390x844').split(',').map((size) => size.split('x').map(Number)).map((size) =>
    run('painting', '/museum?tm=1', size, async ({ site, page, until, shot, lines }) => {
      await page.evaluate(() => { window.__tmRoom = 'atelier' })
      await until(/^TM_ROOM enter atelier/); await page.waitForTimeout(2500)
      // Walk the room, trying the wall, until a painting opens.
      const box = await page.locator('#canvas').boundingBox()
      const shown = () => lines.some((l) => /^TM_VIEWER show atelier/.test(l))
      for (let to = 1; to < 16 && !shown(); to += 1.2) {
        await page.evaluate((x) => { window.__tmAtelier = `warp ${x}` }, to); await page.waitForTimeout(700)
        for (const y of [0.42, 0.5]) if (!shown()) { await page.mouse.click(box.x + box.width / 2, box.y + box.height * y, { delay: 60 }); await page.waitForTimeout(350) }
      }
      await page.waitForTimeout(2000)
      check(shown() && site.requests.some((p) => /scenery-atelier-/.test(p)), `an atelier painting opens at ${size.join('x')}`)
      await shot('atelier-painting')
    })),
  ...(process.env.SIZES ?? '1366x768,390x844').split(',').map((size) => size.split('x').map(Number)).map((size) =>
    run('shots', '/?tm=1', size, async ({ page, until, shot, lines }) => {
      await page.evaluate(() => { window.__tmRoom = 'landing' })
      await until(/^TM_ROOM enter landing/); await page.waitForTimeout(2500); await shot('entrance')
    })),
])
await browser.close()
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)

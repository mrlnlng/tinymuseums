// The computer games' top 10s on a staged test-hook bundle: the boards, a Color Recall and a Sketch Guess streak sent as
// a member, the rock, paper, scissors panel's button, a guest, and a board that will not load. The scores live in this
// script; sketch rounds and the hall come from the dev server on :3000, read only.
// Usage: node scripts/lab-top10.mjs <staged hooks bundle> <out-dir> [WxH,WxH,…]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { open } from './character-visit.mjs'
import { serve } from './staged-server.mjs'

const [bundle, out, sizes = '1366x768'] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
let failed = 0
const check = (ok, what, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${ok ? '' : ` — ${detail}`}`) }
const NAMES = ['Mossy Pebble', 'Petite Daisy', 'Captain Marshmallow of the Seven Seas', 'Fern', 'Lab', 'Sir Biscuit', 'Juniper Moon', 'Olive', 'Tiny Turnip', 'Poppy Seed']
const full = (mine) => ({ rows: NAMES.map((name, i) => ({ rank: i + 1, name, points: 41 - i * 3 })), me: mine })
const epoch = (await (await fetch('http://localhost:3000/api/hall?stable=1&limit=1')).json()).epochId

async function visit(name, size, o) {
  const [width, height] = size.split('x').map(Number)
  const site = await serve(bundle), posts = []
  const v = await open(site, { width, height, touch: width < 1366, scale: 1, ...o, api: async (path, request) => {
    const game = path.match(/^\/api\/minigames\/(\w+)\/(\w+)/)
    if (game?.[2] === 'score') {
      const chunks = []
      for await (const c of request) chunks.push(c)
      const body = JSON.parse(Buffer.concat(chunks))
      posts.push({ game: game[1], member: request.headers['x-tm-member'], ...body })
      return [200, { best: body.points, rank: 3 }]
    }
    if (game && o.broken) return [400, {}]
    if (game) return [200, { sketch: full({ rank: 5, name: 'Lab', points: 29 }), colorrecall: full({ rank: 12, name: 'Lab', points: 4 }), rps: { rows: [], me: null } }[game[1]]]
    if (path.startsWith('/api/sketch')) {
      const round = new URL(request.url, 'http://x').searchParams.get('round')
      const dto = await (await fetch(`http://localhost:3000/api/sketch?epoch=${epoch}&round=${round}`)).json()
      const local = (u) => u && site.base + new URL(u, 'http://x').pathname
      const a = dto.answer
      a.sketch.url = local(a.sketch.url)
      for (const k of ['image', 'detail']) if (a[k]) a[k] = { url: local(a[k].url), jpgUrl: local(a[k].jpgUrl ?? a[k].url.replace(/\.webp$/, '.jpg')) }
      return [200, dto]
    }
  } })
  const { page } = v
  const last = () => v.lines.findLast((l) => l.t.startsWith('TM_MG ') && !l.t.startsWith('TM_MG screen'))?.t ?? ''
  const at = async (re, what, ms = 30000) => {
    const end = Date.now() + ms
    while (Date.now() < end) { if (re.test(last())) return true; await page.waitForTimeout(40) }
    check(false, `${name}: ${what}`, last().slice(0, 160)); throw new Error(what)
  }
  const press = async (x, y) => {
    const [r, s] = [await page.evaluate(() => { const b = document.getElementById('canvas').getBoundingClientRect(); return [b.x, b.y, b.width, b.height] }),
      v.lines.findLast((l) => l.t.startsWith('TM_MG screen')).t.match(/screen ([\d.]+)x([\d.]+)/).slice(1).map(Number)]
    await page.mouse.move(r[0] + x * r[2] / s[0], r[1] + y * r[3] / s[1])
    await page.mouse.down(); await page.waitForTimeout(110); await page.mouse.up(); await page.waitForTimeout(160)
  }
  const tap = async (label) => {
    const hit = last().split(' ').find((p) => p.startsWith(label + ':') || (label === '*-right' && /-right:/.test(p)))
    if (!hit) { check(false, `${name}: ${label} can be tapped`, last()); throw new Error(label) }
    const [x, y, w, h] = hit.slice(hit.lastIndexOf(':') + 1).split(',').map(Number)
    await press(x + w / 2, y + h / 2)
  }
  const shot = async (what) => { await page.waitForTimeout(550); await page.screenshot({ path: join(out, `${name}-${what}.png`) }) }
  const computer = async () => { await page.evaluate(() => { window.__tmOdyssey = 2 }); await at(/^TM_MG desktop/, 'the computer opens') }
  const color = async (right) => {
    await tap('start')
    for (let i = 0; i <= right; i++) {
      await at(/^TM_MG color pick .*swatch1/, `round ${i + 1}`)
      const answer = Number(v.lines.findLast((l) => l.t.startsWith('TM_COLOR pick')).t.match(/answer (\d)/)[1])
      await tap('swatch' + (i < right ? answer : answer % 4 + 1))
      if (i < right) await at(/^TM_MG color (show|mask)/, 'the next colour')
    }
    await at(/^TM_MG color over/, 'the run ends')
  }
  check(!!(await v.wait(/^TM_RIG ready/, 90000)), `${name}: the hall opens`)
  if (width < 1000 && width > height) await page.getByRole('button', { name: 'Keep playing sideways' }).click({ timeout: 5000 }).catch(() => {})
  await page.waitForTimeout(1200)
  return { v, page, posts, at, tap, shot, computer, color, press, close: async () => {
    const errors = v.errors.filter((e) => !/Empty resource path/.test(e)) // the engine's own, on every page
    check(errors.length === 0, `${name}: no errors`, errors.slice(0, 2).join(' | ').slice(0, 400)); await v.close(); site.close() } }
}

async function member(size) {
  const t = await visit(size, size, {})
  try {
    await t.computer(); await t.shot('1-computer')
    await t.tap('top10'); await t.at(/^TM_MG top10 sketch/, 'the boards open'); await t.v.wait(/^TM_TOP10 sketch ready rows=10/); await t.shot('2-sketch-board')
    await t.tap('top-colorrecall'); await t.v.wait(/^TM_TOP10 colorrecall ready/); await t.shot('3-color-board')
    await t.tap('top-rps'); await t.v.wait(/^TM_TOP10 rps ready/); await t.shot('4-rps-board')
    await t.tap('close'); await t.at(/^TM_MG desktop/, 'the board closes to the computer')
    await t.tap('color'); await t.at(/^TM_MG color intro/, 'Color Recall opens'); await t.shot('5-color-intro')
    await t.tap('top10'); await t.at(/^TM_MG top10 colorrecall/, 'its board opens'); await t.tap('close'); await t.at(/^TM_MG color intro/, 'and closes back')
    await t.color(2)
    check(!!(await t.v.wait(/^TM_TOP10 colorrecall placed rank=3 best=2/, 5000)), `${size}: a streak of 2 is placed`); await t.shot('6-color-over')
    await t.tap('back'); await t.at(/^TM_MG desktop/, 'back to the computer')
    await t.tap('sketch'); await t.at(/^TM_MG sketch choosing/, 'Sketch Guess opens'); await t.shot('7-sketch-choose')
    await t.tap('level-medium')
    for (let i = 1; i <= 3; i++) {
      await t.at(/^TM_MG sketch guessing .*-right/, `painting ${i}`); await t.page.waitForTimeout(500); await t.tap('*-right')
      await t.at(/^TM_MG sketch answered .*next/, 'answered'); await t.tap('next')
    }
    await t.at(/^TM_MG sketch done/, 'three paintings')
    check(!!(await t.v.wait(/^TM_TOP10 sketch placed rank=3 best=3/, 5000)), `${size}: three in a row is placed`); await t.shot('8-sketch-done')
    await t.tap('top10'); await t.at(/^TM_MG top10 sketch/, 'its board opens'); await t.page.keyboard.press('Escape'); await t.at(/^TM_MG sketch done/, 'Escape closes it to the card')
    await t.tap('back'); await t.page.waitForTimeout(900)
    check(t.posts.length === 2 && t.posts.every((p) => p.member === 'lab-member' && Number.isInteger(p.seconds)) && t.posts[0].game === 'colorrecall' && t.posts[0].points === 2 &&
      t.posts[1].game === 'sketch' && t.posts[1].points === 3, `${size}: exactly the two streaks were sent`, JSON.stringify(t.posts))
    check(t.posts[0].seconds + 1 >= t.posts[0].points * 1.5 && t.posts[1].seconds + 1 >= t.posts[1].points * 0.5, `${size}: the server would take both`, JSON.stringify(t.posts))
    await t.page.evaluate(() => { window.__tmAskTest = 'rps-win' })
    const panel = await t.v.wait(/^TM_RPS panel result/, 8000)
    check(!!panel, `${size}: the rock, paper, scissors panel shows`)
    if (panel) {
      await t.shot('9-rps-result')
      const [x, y, , k] = panel.t.match(/at (.*)/)[1].split(' ').map(Number)
      const from = t.v.lines.length
      await t.press(x + 455 * k, y + 555 * k)
      check(!!(await t.v.wait(/^TM_MG top10 rps/, 5000, from)), `${size}: its Top 10 opens over it`); await t.shot('10-rps-over')
      await t.tap('close'); await t.page.waitForTimeout(500); await t.shot('11-rps-back')
    }
  } catch (e) { check(false, `${size}: finished`, e.message); await t.shot('stuck') }
  await t.close()
}

async function guest() {
  const t = await visit('guest', '390x844', { guest: true })
  try {
    await t.computer(); await t.tap('top10'); await t.v.wait(/^TM_TOP10 sketch ready/); await t.shot('board')
    await t.tap('close'); await t.tap('color'); await t.at(/^TM_MG color intro/, 'Color Recall opens'); await t.color(1); await t.shot('over')
    check(t.posts.length === 0, 'guest: nothing is sent', JSON.stringify(t.posts))
  } catch (e) { check(false, 'guest: finished', e.message) }
  await t.close()
}

async function broken() {
  const t = await visit('broken', '1366x768', { broken: true })
  try {
    await t.computer(); await t.tap('top10'); check(!!(await t.v.wait(/^TM_TOP10 sketch failed/)), 'broken: the board says so'); await t.shot('board')
    await t.tap('close'); await t.at(/^TM_MG desktop/, 'and still closes')
  } catch (e) { check(false, 'broken: finished', e.message) }
  await t.close()
}

for (const size of sizes.split(',')) await (size === 'guest' ? guest() : size === 'broken' ? broken() : member(size))
console.log(failed ? `${failed} failed` : 'all ok')
process.exit(failed ? 1 : 0)

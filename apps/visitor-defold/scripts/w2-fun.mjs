import { open, waitFor, goto, where, world, check, out, finish, base, browser } from './w2-base.mjs'
import { join } from 'node:path'
const VPS = { desktop: { width: 1280, height: 800, deviceScaleFactor: 1, touch: false }, phone: { width: 844, height: 390, deviceScaleFactor: 2, touch: true } }
const tag = process.env.W2_TAG ?? 'after'
async function session(vp) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.deviceScaleFactor, hasTouch: vp.touch, isMobile: vp.touch })
  await ctx.addInitScript(() => { try { sessionStorage.setItem('tiny-museum:peanut-welcome', '1'); sessionStorage.setItem('tiny-museum:swipe-hint', '1') } catch {} })
  const page = await ctx.newPage()
  const lines = []; page.on('console', (m) => lines.push({ t: m.text().trim(), at: Date.now() }))
  await page.goto(base + '?tm=1', { waitUntil: 'domcontentloaded' })
  const p = { page, lines, vp }
  await waitFor(p, /^TM_BOOT/, 0, 30000); await waitFor(p, /^TM_RIG ready bunny/, 0, 20000)
  await page.waitForTimeout(2500)
  if (vp.touch) { await page.getByText('Keep playing sideways').click({ timeout: 5000 }).catch(() => {}); await page.waitForTimeout(1500) }
  return { p, ctx }
}
async function geom(p) {
  const r = await p.page.evaluate(() => { const c = document.querySelector('canvas').getBoundingClientRect(); return { x: c.x, y: c.y, w: c.width, h: c.height } })
  const w = await world(p)
  const cam = w.lines.map((t) => /^TM_WORLD camera (\S+) (\S+) (\S+) (\S+) (\S+)/.exec(t)).find(Boolean)
  const st = [...p.lines].reverse().map((l) => /TM_STATS .* camera=(-?[\d.]+)/.exec(l.t)).find(Boolean)
  const fh = Math.max(6.4, 3.6 / (r.w / r.h)), scale = r.h / fh
  return { r, viewTop: +cam[4], camX: +st[1], scale }
}
const toScreen = (g, x, y) => ({ x: g.r.x + g.r.w / 2 + (x - g.camX) * g.scale, y: g.r.y + (g.viewTop - y) * g.scale })
async function tap(p, s) {
  if (p.vp.touch) await p.page.touchscreen.tap(s.x, s.y)
  else { await p.page.mouse.move(s.x, s.y); await p.page.mouse.down(); await p.page.waitForTimeout(80); await p.page.mouse.up() }
  await p.page.waitForTimeout(1800)
}
const quiet = (lines, from) => lines.slice(from).map((l) => l.t).filter((t) => /^TM_/.test(t) && !/STATS|WORLD|WHERE|NPC face|HUD|CURSOR|AUDIO|ART_BUSY|NPC_LOAD|NPC (shown|idle|ready)/.test(t))
for (const [name, vp] of Object.entries(VPS)) {
  const { p, ctx } = await session(vp)
  let at = await where(p)
  console.log(name, 'where', JSON.stringify({ computer: at.computer, board: at.b1, helm: at['helm-stand'], odyssey: at.op }))
  const bx = at.b1.x
  await goto(p, bx - 1.2); await p.page.waitForTimeout(2500)
  await p.page.screenshot({ path: join(out, `fun-${tag}-${name}.png`) })
  let g = await geom(p)
  let from = p.lines.length
  const c = at.computer
  await tap(p, toScreen(g, c.x, c.y))
  console.log(name, 'tap computer ->', JSON.stringify(quiet(p.lines, from).slice(0, 8)))
  await p.page.screenshot({ path: join(out, `fun-${tag}-${name}-menu.png`) })
  await ctx.close()
}
await finish()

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

const res = []
const ck = (n, ok, x = '') => { res.push(ok); console.log(ok ? 'ok  ' : 'FAIL', n, x) }
VPS.upright = { width: 390, height: 844, deviceScaleFactor: 3, touch: true }
for (const [name, vp] of Object.entries(VPS)) {
  const { p, ctx } = await session(vp); const pg = p.page
  const at = await where(p); await goto(p, at.op.x); await pg.waitForTimeout(3000)
  const g = await geom(p); let from = p.lines.length
  await tap(p, toScreen(g, at.op.x, at.op.y)); await pg.waitForTimeout(3000)
  const txt = () => p.lines.map((l) => l.t)
  const level = () => +(txt().filter((t) => /^TM_VIEWER zoom level=/.test(t)).pop() ?? 'x=NaN').split('=')[1]
  const pan = () => txt().filter((t) => /^TM_VIEWER zoom pan=/.test(t)).pop()
  const n = (re) => txt().slice(from).filter((t) => re.test(t)).length
  ck(name + ' painting loads', n(/^TM_VIEWER (image \S+ \d|texture reuse|first wall)/) > 0)
  const c = { x: g.r.x + g.r.w / 2, y: g.r.y + g.r.h * 0.45 }
  await tap(p, c); ck(name + ' tap enters zoom at 1x', n(/zoom on/) > 0 && level() === 1, level())
  const cdp = await ctx.newCDPSession(pg)
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((q, id) => ({ ...q, id })) })
  if (vp.touch) {
    await touch('touchStart', [{ x: c.x - 20, y: c.y }, { x: c.x + 20, y: c.y }])
    for (let k = 1; k <= 8; k++) { await touch('touchMove', [{ x: c.x - 20 - k * 8, y: c.y }, { x: c.x + 20 + k * 8, y: c.y }]); await pg.waitForTimeout(40) }
    await touch('touchEnd', []); await pg.waitForTimeout(600)
    ck(name + ' pinch zooms in', level() > 1.5, level())
    const b = pan(); await touch('touchStart', [c]); for (let k = 1; k <= 8; k++) { await touch('touchMove', [{ x: c.x - k * 8, y: c.y - k * 6 }]); await pg.waitForTimeout(30) } await touch('touchEnd', []); await pg.waitForTimeout(400)
    ck(name + ' drag pans', pan() !== b, pan())
  } else {
    await pg.mouse.move(c.x, c.y); for (let k = 0; k < 4; k++) { await pg.mouse.wheel(0, -300); await pg.waitForTimeout(80) } await pg.waitForTimeout(500)
    const up = level(); ck(name + ' wheel zooms in', up > 1.5, up)
    const b = pan(); await pg.mouse.down(); await pg.mouse.move(c.x - 80, c.y - 60, { steps: 8 }); await pg.mouse.up(); await pg.waitForTimeout(400)
    ck(name + ' drag pans', pan() !== b, pan())
    await pg.mouse.wheel(0, 300); await pg.waitForTimeout(400); ck(name + ' wheel zooms out', level() < up, level())
  }
  await pg.waitForTimeout(1500); await pg.screenshot({ path: join(out, `zoom-${name}.png`) })
  console.log(name, txt().filter((t) => /zoom (choice|sharp)/.test(t)).join(' | '))
  await ctx.close()
}
console.log(res.every(Boolean) ? 'PASS' : 'FAILED')
await finish()

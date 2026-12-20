import { open, waitFor, goto, where, world, check, out, finish } from './w2-base.mjs'
import { join } from 'node:path'
const VPS = { desktop: { width: 1280, height: 800, deviceScaleFactor: 1, touch: false }, phone: { width: 844, height: 390, deviceScaleFactor: 2, touch: true } }
const tag = process.env.W2_TAG ?? 'after'
async function geom(p) {
  const r = await p.page.evaluate(() => { const c = document.querySelector('canvas').getBoundingClientRect(); return { x: c.x, y: c.y, w: c.width, h: c.height } })
  const w = await world(p)
  const cam = w.lines.map((t) => /^TM_WORLD camera (\S+) (\S+) (\S+) (\S+) (\S+)/.exec(t)).find(Boolean)
  const st = [...p.lines].reverse().map((l) => /TM_STATS .* camera=(-?[\d.]+)/.exec(l.t)).find(Boolean)
  const aspect = r.w / r.h, fh = Math.max(6.4, 3.6 / aspect), scale = r.h / fh
  return { r, viewTop: +cam[4], camX: +st[1], scale }
}
const toScreen = (g, x, y) => ({ x: g.r.x + g.r.w / 2 + (x - g.camX) * g.scale, y: g.r.y + (g.viewTop - y) * g.scale })
async function tap(p, vp, s) {
  if (vp.touch) await p.page.touchscreen.tap(s.x, s.y)
  else { await p.page.mouse.move(s.x, s.y); await p.page.mouse.down(); await p.page.waitForTimeout(80); await p.page.mouse.up() }
  await p.page.waitForTimeout(1500)
}
for (const [name, vp] of Object.entries(VPS)) {
  const targets = { wade: [15.78, 0.2], plaque: [16.6, 0.6], door: [17.3, 0.3] }
  for (const [what, [x, y]] of Object.entries(targets)) {
    const ctx = await (await import('./w2-base.mjs')).browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.deviceScaleFactor, hasTouch: vp.touch, isMobile: vp.touch })
    await ctx.addInitScript(() => { try { sessionStorage.setItem('tiny-museum:peanut-welcome', '1'); sessionStorage.setItem('tiny-museum:swipe-hint', '1') } catch {} })
    const page = await ctx.newPage()
    const lines = []; page.on('console', (m) => lines.push({ t: m.text().trim(), at: Date.now() }))
    await page.goto((await import('./w2-base.mjs')).base + '?tm=1', { waitUntil: 'domcontentloaded' })
    const p = { page, lines, vp }
    await waitFor(p, /^TM_BOOT/, 0, 30000); await waitFor(p, /^TM_RIG ready bunny/, 0, 20000)
    await page.waitForTimeout(2500)
    if (vp.touch) { await page.getByText('Keep playing sideways').click({ timeout: 5000 }).catch(() => {}); await page.waitForTimeout(1500) }
    await goto(p, 14.4); await page.waitForTimeout(2500)
    const g = await geom(p)
    if (what === 'wade') await page.screenshot({ path: join(out, `wade-${tag}-${name}.png`) })
    const from = lines.length
    const s = toScreen(g, x, y)
    await tap(p, vp, s)
    const after = lines.slice(from).map((l) => l.t).filter((t) => /^TM_/.test(t) && !/STATS|WORLD|WHERE|NPC face|HUD|CURSOR|AUDIO|ART_BUSY/.test(t))
    console.log(name, JSON.stringify(g.r), what, 'tap', s.x.toFixed(0), s.y.toFixed(0), '->', JSON.stringify(after.slice(0, 12)))
    await page.screenshot({ path: join(out, `wade-${tag}-${name}-tap-${what}.png`) })
    await ctx.close()
  }
}
await finish()

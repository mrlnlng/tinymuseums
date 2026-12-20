import { open, waitFor, goto, where, world, check, out, finish, base, browser } from './w2-base.mjs'
import { join } from 'node:path'
const VPS = { desktop: { width: 1280, height: 800, deviceScaleFactor: 1, touch: false }, phone: { width: 844, height: 390, deviceScaleFactor: 2, touch: true } }
const tag = process.env.W2_TAG ?? 'after'
async function session(vp) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.deviceScaleFactor, hasTouch: vp.touch, isMobile: vp.touch, reducedMotion: process.env.RM ? 'reduce' : 'no-preference' })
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
  await goto(p, 0.6); await p.page.waitForTimeout(2500)
  await p.page.screenshot({ path: join(out, `season-${tag}-${name}-0-before.png`) })
  let g = await geom(p)
  let from = p.lines.length
  const clip = { x: Math.max(0, toScreen(g, 2.02, 0).x - 160), y: Math.max(0, toScreen(g, 2.02, 4).y), width: 320, height: Math.min(vp.height, toScreen(g, 2.02, -0.3).y) - Math.max(0, toScreen(g, 2.02, 4).y) }
  // first tap: frames of the tree
  const s0 = toScreen(g, 2.02, 1.6)
  if (vp.touch) await p.page.touchscreen.tap(s0.x, s0.y); else { await p.page.mouse.move(s0.x, s0.y); await p.page.mouse.down(); await p.page.waitForTimeout(60); await p.page.mouse.up() }
  for (let k = 0; k < 8; k++) { await p.page.screenshot({ path: join(out, `season-${tag}-${name}-tree-${k}.png`), clip }); await p.page.waitForTimeout(40) }
  await p.page.waitForTimeout(1500)
  console.log(name, 'tree tap 1 ->', JSON.stringify(quiet(p.lines, from).filter((t) => /SEASONAL|TREE|PICK/.test(t))))
  await p.page.screenshot({ path: join(out, `season-${tag}-${name}-1-after-start.png`) })
  const boxes = {}
  for (const l of p.lines.slice(from)) { const m = /^TM_SEASONAL box (\w+) (\S+) (\S+) (\S+) (\S+)/.exec(l.t); if (m) boxes[m[1]] = { x: +m[2], y: +m[3], w: +m[4], h: +m[5] } }
  console.log(name, 'boxes', JSON.stringify(boxes))
  // second tree tap: no second start
  from = p.lines.length
  await tap(p, s0)
  console.log(name, 'tree tap 2 ->', JSON.stringify(quiet(p.lines, from).filter((t) => /SEASONAL|PICK/.test(t))))
  let n = 0
  const HIT = { wreath: [1.2, 1.55], star: [3.14, -0.1], tree: [-1.4, 0.2] }
  for (const [id] of Object.entries(boxes)) {
    from = p.lines.length
    await tap(p, toScreen(g, HIT[id][0], HIT[id][1]))
    console.log(name, 'tap', id, '->', JSON.stringify(quiet(p.lines, from).filter((t) => /SEASONAL (found|feedback)|PICK|QUEST/.test(t))))
    await p.page.screenshot({ path: join(out, `season-${tag}-${name}-2-found-${n++}-${id}.png`) })
    // after finding one, a tree tap must not restart
    if (n === 1) { from = p.lines.length; await tap(p, s0); console.log(name, 'tree tap after 1 found ->', JSON.stringify(quiet(p.lines, from).filter((t) => /SEASONAL start/.test(t)))) }
  }
  await ctx.close()
}
await finish()

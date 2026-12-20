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
const KINDS = (process.env.KINDS ?? 'bunny,cat,otter,bruce').split(',')
const VP = VPS[process.env.VPN ?? 'desktop']
for (const kind of KINDS) {
  const { p, ctx } = await session(VP)
  await p.page.evaluate((k) => { window.__tmHook = 'wear:' + k }, kind)
  await waitFor(p, new RegExp('^TM_RIG ready ' + kind), 0, 20000)
  await p.page.waitForTimeout(1500)
  await goto(p, 30); await p.page.waitForTimeout(3500); await goto(p, 45); await p.page.waitForTimeout(3500); await goto(p, 51); await p.page.waitForTimeout(4000)
  const at = await where(p)
  const hs = at['helm-stand']
  if (!hs) { console.log(kind, 'no helm stand'); await ctx.close(); continue }
  await goto(p, hs.x - 0.4); await p.page.waitForTimeout(2500)
  let g = await geom(p)
  let from = p.lines.length
  await tap(p, toScreen(g, hs.x, hs.y + 0.2))
  await p.page.waitForTimeout(1500)
  const helm = quiet(p.lines, from).filter((t) => /HELM|PICK/.test(t))
  console.log(kind, 'helm tap ->', JSON.stringify(helm))
  const shots = []
  const snap = async (label) => {
    g = await geom(p)
    const w = await where(p)
    const c = w.character
    const sc = toScreen(g, c.x, c.y + 0.1)
    const half = 0.9 * g.scale
    const clip = { x: Math.max(0, sc.x - half), y: Math.max(0, sc.y - half * 1.15), width: 2 * half, height: 2 * half * 1.15 }
    const f = join(out, `helm-${tag}-${kind}-${label}.png`)
    await p.page.screenshot({ path: f, clip })
    shots.push(f)
  }
  await snap('idle-a')
  for (const dir of ['ArrowRight', 'ArrowLeft']) {
    await p.page.keyboard.down(dir); await p.page.waitForTimeout(700)
    await snap('walk-' + dir.slice(5).toLowerCase() + '-1'); await p.page.waitForTimeout(120); await snap('walk-' + dir.slice(5).toLowerCase() + '-2')
    await p.page.keyboard.up(dir); await p.page.waitForTimeout(1200)
    await snap('idle-' + dir.slice(5).toLowerCase())
  }
  await ctx.close()
}
await finish()

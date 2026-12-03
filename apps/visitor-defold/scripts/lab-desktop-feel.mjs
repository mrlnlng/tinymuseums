// D2-4 and D2-6 at 1920x1080 DPR 1 (mouse), web against Defold:
//   D2-4: the computer's full-window card (web .sketch-guess z-index 40, scrim over chrome z 30) dims
//         Home, the gear and the chat; the card's scrim takes the gear's press too.
//   D2-6: a .chrome-button's rest pulse 1 -> 1.035, :hover scale 1 + translateY(-1px) +
//         brightness(1.08), :active scale(.92), and the 3 px var(--wall) ring (32 -> 38 px visual).
//         Home and the chat button are measured against the web's own computed styles.
// Usage: node scripts/lab-desktop-feel.mjs [hooks-bundle] [out-dir]   (ONLY=d1080)
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const app = fileURLToPath(new URL('..', import.meta.url))
const bundle = process.argv[2] ?? app + '/dist/html5-hooks/TinyMuseums'
const out = process.argv[3] ?? app + '/out/lab-desktop-feel'
mkdirSync(out, { recursive: true })
process.env.OUT = out
const { launch, open } = await import('./verify-lib.mjs')

let failed = 0, total = 0
const check = (ok, what, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${ok || !detail ? '' : ' — ' + detail}`) }
const lines = (P) => P.lines.map(([, t]) => t)
const last = (P, re) => { let m = null; for (const t of lines(P)) { const x = re.exec(t); if (x) m = x } return m }
const waitLine = async (P, re, ms = 60000, from = 0) => {
  for (const end = Date.now() + ms; Date.now() < end; await P.page.waitForTimeout(100)) {
    const m = lines(P).slice(from).map((t) => re.exec(t)).find(Boolean)
    if (m) return m
  }
  return null
}
const settle = (P, ms) => P.page.waitForTimeout(ms)

const pair = async () => {
  const W = await open(b, 'web', 'd1080', { settle: 12000 })
  const D = await open(b, 'defold', 'd1080', { bundle, settle: 1200 })
  await waitLine(D, /^TM_HUD screen/, 60000)
  await settle(D, 11000)
  return [W, D]
}
const webBox = (P, sel) => P.page.evaluate((sel) => {
  const e = document.querySelector(sel)
  if (!e) return null
  const r = e.getBoundingClientRect()
  return { x: r.x, y: r.y, w: r.width, h: r.height }
}, sel)
const webStyle = (P, sel) => P.page.evaluate((sel) => {
  const e = document.querySelector(sel)
  if (!e) return null
  const s = getComputedStyle(e), r = e.getBoundingClientRect()
  return { w: r.width, h: r.height, transform: s.transform, filter: s.filter, shadow: s.boxShadow, bg: s.backgroundColor }
}, sel)
const defBox = async (P, re) => {
  const m = last(P, re)
  if (!m) return null
  return { x: P.rect.x + +m[1], y: P.rect.y + +m[2], w: +m[3], h: +m[4] }
}
const mean = async (P, r, name) => {
  const buf = await P.page.screenshot({ clip: { x: Math.round(r.x - 6), y: Math.round(r.y - 6), width: Math.round(r.w + 12), height: Math.round(r.h + 12) }, scale: 'css' })
  if (name) await sharp(buf).toFile(`${out}/${name}-${P.side}.png`)
  const { data } = await sharp(buf).greyscale().raw().toBuffer({ resolveWithObject: true })
  return data.reduce((a, v) => a + v, 0) / data.length
}
const hoverAt = async (P, r) => {
  await P.page.mouse.move(r.x + r.w / 2, r.y + r.h / 2, { steps: 4 })
  await settle(P, 350)
}
const pressAt = async (P, r) => {
  await P.page.mouse.move(r.x + r.w / 2, r.y + r.h / 2, { steps: 2 })
  await P.page.mouse.down()
  await settle(P, 300)
}
const away = async (P) => { await P.page.mouse.move(40, 500, { steps: 3 }); await P.page.mouse.up(); await settle(P, 300) }

// The computer's bay; the replay and lab-hall-art use the same world point.
const COMPUTER = { x: 57.685, y: 0.936 }
async function openComputer(P) {
  // The hall's hook walk is a few seconds per call; walk it in until the camera reaches its bound.
  for (let i = 0; i < 10; i++) {
    const c = await P.goto(56.74)
    if (typeof c === 'number' && Math.abs(c - 56.74) < 0.6) break
  }
  await P.page.waitForTimeout(800)
  if (P.side === 'defold') P.cam = P.cam || 56.74
  await P.tapWorld(COMPUTER.x, COMPUTER.y)
  if (P.side === 'web') return P.page.waitForSelector('.sketch-guess', { timeout: 12000 }).then(() => true).catch(() => false)
  return !!(await waitLine(P, /^TM_MINIGAME desktop/, 12000))
}
async function closeComputer(P) {
  await P.page.keyboard.press('Escape')
  await settle(P, 1200)
}

const b = await launch()
{
  const [W, D] = await pair()
  const HOME = '.screen-chrome .chrome-button[aria-label="My room"]'
  const GEAR = '.settings-toggle'
  const CHAT = '.chat-toggle'
  const homeW = await webBox(W, HOME), gearW = await webBox(W, GEAR), chatW = await webBox(W, CHAT)
  const homeD = await defBox(D, /TM_HOME rect ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
  const gearD = await defBox(D, /TM_HUD rect gear ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
  const chatD = await defBox(D, /TM_CHAT rect button ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
  check(!!homeW && !!homeD && !!gearW && !!gearD && !!chatW && !!chatD, 'D2-4/D2-6 both sides have measured Home, gear and chat rects',
    JSON.stringify({ homeW, homeD, gearW, gearD, chatW, chatD }))

  // ---- D2-4: the computer card dims the chrome ------------------------------------------------
  const before = {
    homeW: await mean(W, homeW), gearW: await mean(W, gearW), chatW: await mean(W, chatW),
    homeD: await mean(D, homeD), gearD: await mean(D, gearD), chatD: await mean(D, chatD),
  }
  const openedW = await openComputer(W), openedD = await openComputer(D)
  check(openedW && openedD, 'the computer card opens on both sides')
  await settle(W, 800); await settle(D, 800)
  const after = {
    homeW: await mean(W, homeW, 'computer-home-web'), gearW: await mean(W, gearW, 'computer-gear-web'), chatW: await mean(W, chatW, 'computer-chat-web'),
    homeD: await mean(D, homeD, 'computer-home-defold'), gearD: await mean(D, gearD, 'computer-gear-defold'), chatD: await mean(D, chatD, 'computer-chat-defold'),
  }
  const gone = (a, b) => a / b < 0.95
  check(gone(after.homeW, before.homeW), 'D2-4 web: Home dims under the computer card', `light=${(after.homeW / before.homeW).toFixed(2)}`)
  check(gone(after.homeD, before.homeD), 'D2-4 Defold: Home dims under the computer card', `light=${(after.homeD / before.homeD).toFixed(2)}`)
  check(gone(after.chatW, before.chatW) && gone(after.chatD, before.chatD), 'D2-4 the chat button dims on both sides',
    `web=${(after.chatW / before.chatW).toFixed(2)} defold=${(after.chatD / before.chatD).toFixed(2)}`)
  check(gone(after.gearW, before.gearW), 'D2-4 web: the gear dims under the computer card', `light=${(after.gearW / before.gearW).toFixed(2)}`)
  check(gone(after.gearD, before.gearD), 'D2-4 Defold: the gear dims under the computer card', `light=${(after.gearD / before.gearD).toFixed(2)}`)
  // The card's scrim takes the press as the web's z-40 scrim does: the gear never opens the menu.
  let from = D.lines.length
  await D.page.mouse.move(gearD.x + gearD.w / 2, gearD.y + gearD.h / 2, { steps: 2 })
  await D.page.mouse.down(); await settle(D, 120); await D.page.mouse.up()
  const opened = await waitLine(D, /TM_HUD panel opened/, 1500, from)
  check(!opened, 'D2-4 Defold: the gear takes no press under the computer card')
  await closeComputer(W); await closeComputer(D)

  // ---- D2-6: the chrome button's rest pulse, hover and press ----------------------------------
  // The web's rest pulse over one 2.4 s cycle.
  const pulse = []
  for (let i = 0; i < 16; i++) {
    const s = await webStyle(W, HOME)
    pulse.push(s.w); await settle(W, 150)
  }
  check(Math.max(...pulse) / Math.min(...pulse) > 1.02, 'D2-6 web: Home pulses at rest', `${Math.min(...pulse).toFixed(2)}..${Math.max(...pulse).toFixed(2)} px`)
  const homeRest = last(D, /^TM_HOME visual ([\d.]+) state=rest/)
  check(homeRest && +homeRest[1] >= 38 && +homeRest[1] <= 39.4, 'D2-6 Defold: Home draws the 38 px ring at rest and pulses', homeRest?.[1])
  const chatRest = last(D, /^TM_CHAT visual ([\d.]+) state=rest/)
  check(chatRest && +chatRest[1] >= 62 && +chatRest[1] <= 64.2, 'D2-6 Defold: the chat draws its 62 px ring at rest and pulses', chatRest?.[1])

  await hoverAt(W, homeW); await hoverAt(D, homeD)
  const hw = await webStyle(W, HOME), hd = last(D, /^TM_HOME visual ([\d.]+) state=(\w+)/)
  check(/brightness\(1\.08\)/.test(hw.filter) && /matrix\(1, 0, 0, 1, 0, -1\)/.test(hw.transform), 'D2-6 web: Home hover freezes scale 1, lifts 1 px and brightens',
    `${hw.transform} ${hw.filter}`)
  check(hd && hd[2] === 'hover' && Math.abs(+hd[1] - 38) < 0.1, 'D2-6 Defold: Home hover is 38 px at scale 1', hd && `${hd[1]} ${hd[2]}`)
  await pressAt(W, homeW); await pressAt(D, homeD)
  const aw = await webStyle(W, HOME), ad = last(D, /^TM_HOME visual ([\d.]+) state=(\w+)/)
  check(/matrix\(0\.92,/.test(aw.transform), 'D2-6 web: Home :active is scale(.92)', aw.transform)
  check(ad && ad[2] === 'press' && Math.abs(+ad[1] - 34.96) < 0.1, 'D2-6 Defold: Home press is 34.96 px (38 * .92)', ad && `${ad[1]} ${ad[2]}`)
  await away(W); await away(D)

  await hoverAt(W, chatW); await hoverAt(D, chatD)
  const cw = await webStyle(W, CHAT), cd = last(D, /^TM_CHAT visual ([\d.]+) state=(\w+)/)
  check(/brightness\(1\.08\)/.test(cw.filter) && /matrix\(1, 0, 0, 1, 0, -1\)/.test(cw.transform), 'D2-6 web: chat hover freezes scale 1, lifts 1 px and brightens',
    `${cw.transform} ${cw.filter}`)
  check(cd && cd[2] === 'hover' && Math.abs(+cd[1] - 62) < 0.1, 'D2-6 Defold: chat hover is 62 px at scale 1', cd && `${cd[1]} ${cd[2]}`)
  await pressAt(W, chatW); await pressAt(D, chatD)
  const cwp = await webStyle(W, CHAT), cdp = last(D, /^TM_CHAT visual ([\d.]+) state=(\w+)/)
  check(/matrix\(0\.92,/.test(cwp.transform), 'D2-6 web: chat :active is scale(.92)', cwp.transform)
  check(cdp && cdp[2] === 'press' && Math.abs(+cdp[1] - 57.04) < 0.1, 'D2-6 Defold: chat press is 57.04 px (62 * .92)', cdp && `${cdp[1]} ${cdp[2]}`)
  await away(W); await away(D)

  await W.ctx.close(); await D.ctx.close()
}
await b.close()
console.log(`\n${total - failed}/${total} checks passed`)
process.exit(failed ? 1 : 0)

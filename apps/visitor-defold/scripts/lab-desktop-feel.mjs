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
const appProbe = (P, id) => last(P, new RegExp(`^TM_MG_APP ${id} hover (\\d) h ([\\d.]+) blurb (\\d) natural ([\\d.]+)`))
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
  // The pointer rested on the computer's bay, which is over the pond row: the browser's :hover is
  // already on when the card appears, and Defold reads the last mouse point for the same state.
  const openHoverW = await W.page.evaluate(() => getComputedStyle(document.querySelectorAll('.gamedesktop-app')[2]).borderColor)
  const openHoverD = appProbe(D, 'pond')
  check(openHoverW === 'rgb(249, 138, 171)' && openHoverD?.[1] === '1',
    'NEW the pond row is hovered as soon as the card opens under the pointer, like the web',
    `web=${openHoverW} defold=${openHoverD && `hover ${openHoverD[1]}`}`)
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

  // ---- D2-10 / NEW: the computer card's folded minimap and the games' rows ------------------
  // The web's .gamedesktop-app:hover turns the pond row pink (the pointer sat on the computer's bay
  // when the card opened); its blurb is one 236 px line. Defold must show the same at rest.
  const pondW = await W.page.evaluate(() => {
    const e = document.querySelectorAll('.gamedesktop-app')[2], r = e.getBoundingClientRect()
    const b = document.querySelectorAll('.gamedesktop-app-blurb')[2], br = b.getBoundingClientRect(), bc = getComputedStyle(b)
    return { x: r.x, y: r.y, w: r.width, h: r.height, blurbH: br.height, blurbLh: parseFloat(bc.lineHeight) }
  })
  const pondD = last(D, /^TM_MG desktop .*?pond:([\d.]+),([\d.]+),([\d.]+),([\d.]+)/)
  const pondDr = pondD && { x: D.rect.x + +pondD[1], y: D.rect.y + +pondD[2], w: +pondD[3], h: +pondD[4] }
  check(!!pondW && !!pondDr && !!appProbe(D, 'pond'), 'D2-10/NEW both sides have measured the pond row and its blurb',
    JSON.stringify({ pondW, pondDr, app: appProbe(D, 'pond')?.slice(1) }))
  if (pondW && pondDr) {
    await hoverAt(W, pondW); await hoverAt(D, pondDr)
    const hoverW = await W.page.evaluate(() => {
      const c = getComputedStyle(document.querySelectorAll('.gamedesktop-app')[2]); return { border: c.borderColor, bg: c.backgroundColor }
    })
    const hoverD = appProbe(D, 'pond')
    check(hoverW.border === 'rgb(249, 138, 171)' && hoverW.bg === 'rgb(255, 255, 255)' && hoverD?.[1] === '1',
      'NEW the computer\'s pond row takes the web\'s pink hover border and white fill',
      `web=${hoverW.border}/${hoverW.bg} defold=${hoverD && `hover ${hoverD[1]}`}`)
    await away(W); await away(D)
    const restD = appProbe(D, 'pond')
    check(restD?.[1] === '0', 'NEW the pond row drops the hover border when the pointer leaves', `hover=${restD?.[1]}`)
    const wLines = Math.round(pondW.blurbH / pondW.blurbLh)
    check(wLines === 1 && restD?.[3] === '1', 'NEW "Monets Lily Pond" is one blurb line on both sides',
      `web lines=${wLines} defold lines=${restD?.[3]}`)
    check(Math.abs(+restD[2] - pondW.h) <= 1, 'NEW the pond row is the web\'s 84 px high', `web=${pondW.h} defold=${restD?.[2]}`)
  }

  // Tab then Enter folds the map on both (the evidence's D2-10 step), with the card still open.
  const focusMap = async (P, web) => {
    for (let i = 0; i < 14; i++) {
      await P.page.keyboard.press('Tab')
      await settle(P, web ? 120 : 160)
      const on = web
        ? await P.page.evaluate(() => document.activeElement?.classList?.contains('minimap-place') === true)
        : lines(P).some((t) => /^TM_HUD focus minimap:fold/.test(t))
      if (on) return true
    }
    return false
  }
  const atMapW = await focusMap(W, true), atMapD = await focusMap(D, false)
  await W.page.keyboard.press('Enter'); await D.page.keyboard.press('Enter')
  await settle(W, 500); await settle(D, 600)
  const foldW = await W.page.evaluate(() => {
    const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }
    const root = document.querySelector('.minimap'), p = document.querySelector('.minimap-place')
    const c = getComputedStyle(p)
    return { folded: root.classList.contains('is-collapsed'), focus: document.activeElement === p, vis: p.matches(':focus-visible'),
      root: box(root), place: box(p), title: box(document.querySelector('.minimap-title')), fold: box(document.querySelector('.minimap-fold')),
      ow: parseFloat(c.outlineWidth), oo: parseFloat(c.outlineOffset), oc: c.outlineColor }
  })
  const panelD = last(D, /^TM_MAP box panel [\d.]+ [\d.]+ ([\d.]+) ([\d.]+) title [\d.]+ [\d.]+ [\d.]+ [\d.]+ fold ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
  const ringD = last(D, /^TM_MAP ring ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) (\d+) (\w+)/)
  const titleD = last(D, /^TM_MAP text title ([\d.]+)/)
  check(foldW.folded && lines(D).some((t) => /^TM_MAP folded/.test(t)), 'D2-10 Tab then Enter folds the minimap on both sides',
    `web=${foldW.folded} defold=${lines(D).filter((t) => /^TM_MAP folded/.test(t)).length > 0}`)
  check(atMapW && atMapD && foldW.focus && foldW.vis, 'D2-10 the folded header keeps the keyboard focus on both sides')
  check(foldW.root.w === 118 && panelD && Math.abs(+panelD[1] - 118) < 1, 'NEW the folded panel is the web\'s 118 px wide',
    `web=${foldW.root.w} defold=${panelD?.[1]}`)
  const off = { x: foldW.root.x - 10, y: foldW.root.y - 10 }
  const chev = panelD && { x: off.x + +panelD[3], y: off.y + +panelD[4] }
  check(!!chev && Math.abs(chev.x - foldW.fold.x) <= 1.5 && Math.abs(chev.y - foldW.fold.y) <= 1.5,
    'NEW the folded chevron sits at the web\'s right edge, clear of the title',
    `web=${JSON.stringify(foldW.fold)} defold=${JSON.stringify(chev)}`)
  const wGap = foldW.fold.x - (foldW.title.x + foldW.title.w)
  const dGap = panelD && titleD ? +panelD[3] - (21 + +titleD[1]) : null
  check(wGap >= 8 && dGap !== null && dGap >= 8, 'NEW "The hall" leaves the web\'s gap before the chevron',
    `web gap=${wGap.toFixed(1)} px (title ${foldW.title.w.toFixed(1)}) defold gap=${dGap?.toFixed(1)} px (title ${titleD?.[1]})`)
  const ringBox = ringD && { x: off.x + +ringD[1], y: off.y + +ringD[2], w: +ringD[3], h: +ringD[4] }
  const webRing = { x: foldW.place.x - foldW.oo - foldW.ow, y: foldW.place.y - foldW.oo - foldW.ow,
    w: foldW.place.w + 2 * (foldW.oo + foldW.ow), h: foldW.place.h + 2 * (foldW.oo + foldW.ow) }
  check(!!ringD && Math.abs(ringBox.x - webRing.x) <= 1.5 && Math.abs(ringBox.y - webRing.y) <= 1.5
    && Math.abs(ringBox.w - webRing.w) <= 1.5 && Math.abs(ringBox.h - webRing.h) <= 1.5
    && +ringD[5] === Math.round(foldW.ow) && ringD[6] === 'f3d9a4' && foldW.oc === 'rgb(243, 217, 164)',
    'D2-10 the folded header\'s focus ring is the web\'s 2 px #f3d9a4 outline, 1 px out',
    `web=${JSON.stringify(webRing)} ${foldW.ow}px ${foldW.oc}; defold=${JSON.stringify(ringBox)} ${ringD?.[5]}px #${ringD?.[6]}`)
  // The ring must be drawn: the bootstrap GUI draws focus at render order 0 under the card, below the
  // map's own panel, so probe the tan pixels on the folded header's left and right edges.
  const pixel = async (buf, x, y) => {
    const { data, info } = await sharp(buf).extract({ left: Math.max(0, Math.round(x) - 1), top: Math.max(0, Math.round(y) - 1), width: 3, height: 3 }).raw().toBuffer({ resolveWithObject: true })
    let best = { r: 0, g: 0, b: 0 }
    for (let i = 0; i < data.length; i += info.channels) {
      const p = { r: data[i], g: data[i + 1], b: data[i + 2] }
      if (p.g > best.g) best = p
    }
    return best
  }
  const tan = (p) => p.r >= 120 && p.g >= 100 && p.b >= 50 && p.g > p.b + 20
  const shotW = await W.page.screenshot({ scale: 'css' }), shotD = await D.page.screenshot({ scale: 'css' })
  const samples = []
  if (ringD) {
    const mid = ringBox.y + ringBox.h / 2
    samples.push(['left', await pixel(shotW, webRing.x + 1, mid), await pixel(shotD, ringBox.x + 1, mid)])
    samples.push(['right', await pixel(shotW, webRing.x + webRing.w - 1, mid), await pixel(shotD, ringBox.x + ringBox.w - 1, mid)])
  }
  check(samples.length === 2 && samples.every(([, w, d]) => tan(w) && tan(d)),
    'D2-10 the tan focus outline is drawn on the folded header on both sides',
    samples.map(([side, w, d]) => `${side} web=${w.r},${w.g},${w.b} defold=${d.r},${d.g},${d.b}`).join('; '))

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

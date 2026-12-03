// What stays on screen under a card or a cover, and how a card's text wraps, against the web player
// (needs the dev server on :3000) at 1920x1080 (mouse), 375x667 and 390x844 (touch):
//   H2-19  the gear stays drawn over the guest Home sheet, as the web's chrome z 30 over page content;
//   H2-36  Home and Settings stay, dimmed, under the account and bug sheets;
//   pond   Settings stays, dimmed, under a pond panel and takes no press there;
//   atelier Settings stays, bright and pressable, over the loading curtain;
//   H2-29  the help card dims the room and its tips wrap on the web's lines;
//   H2-40  a long member email wraps on the web's lines in the account sheet.
//   Home  follows the gear: dimmed and unpressable under a pond panel, bright and pressable over the
//         atelier's loading curtain (main/gui/home.gui_script "cover" dim/top).
// Usage: node scripts/lab-dim.mjs [hooks-bundle] [out-dir]     (ONLY=d1080,ph PARTS=sheets,pond,atelier,help,email)
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const app = fileURLToPath(new URL('..', import.meta.url))
const bundle = process.argv[2] ?? app + 'dist/html5-hooks/TinyMuseums'
const out = process.argv[3] ?? app + 'out/lab-dim'
mkdirSync(out, { recursive: true })
process.env.OUT = out
const { launch, open, VP, WEB } = await import('./verify-lib.mjs')
const { pondOn } = await import('./replay/pond-lib-a3.mjs')

// The media route can reject when a context goes away with a request in flight; anything else fails.
let fatal = false
process.on('unhandledRejection', (e) => {
  if (/ECONNRESET|Request context disposed|has been closed/.test(String(e?.message ?? e))) return
  console.error(e); fatal = true
})

const SIZES = process.env.ONLY?.split(',') ?? ['d1080', 'se', 'ph']
const PARTS = process.env.PARTS?.split(',') ?? ['sheets', 'home', 'pond', 'atelier', 'help', 'email']
const EMAIL = 'parity-audit-1796022419407-188042@example.test'
let failed = 0, total = 0
const check = (ok, what, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${ok || !detail ? '' : ' — ' + detail}`) }
const lines = (P) => P.lines.map(([, t]) => t)
const last = (P, re) => lines(P).map((t) => re.exec(t)).filter(Boolean).pop()
const waitLine = async (P, re, ms = 30000, from = 0) => {
  for (const end = Date.now() + ms; Date.now() < end; await P.page.waitForTimeout(100)) {
    const m = lines(P).slice(from).map((t) => re.exec(t)).find(Boolean)
    if (m) return m
  }
  return null
}
const tap = async (P, x, y) => {
  if (VP[P.vp].hasTouch) await P.page.touchscreen.tap(x, y)
  else await P.tap(x, y)
  await P.page.waitForTimeout(700)
}
// A chrome button's rect on the page, from the game's own probe.
const button = async (P, name) => {
  const m = last(P, new RegExp(`TM_${name === 'gear' ? 'HUD rect gear' : 'HOME rect'} ([\\d.]+) ([\\d.]+) ([\\d.]+) ([\\d.]+)`))
  const c = await P.page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y } })
  return m && { x: c.x + +m[1], y: c.y + +m[2], w: +m[3], h: +m[4] }
}
// The luminance of the middle of a button (its opaque disc), as drawn now.
const disc = async (P, r) => {
  const side = Math.floor(r.w * 0.6)
  const png = await P.page.screenshot({ clip: { x: r.x + (r.w - side) / 2, y: r.y + (r.h - side) / 2, width: side, height: side }, scale: 'css' })
  return [...await sharp(png).greyscale().raw().toBuffer()]
}
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length
// How much of the button's drawing is still there: 1 for the same picture, however dimmed.
const alike = (a, b) => {
  const ma = mean(a), mb = mean(b)
  let ab = 0, aa = 0, bb = 0
  a.forEach((v, i) => { ab += (v - ma) * (b[i] - mb); aa += (v - ma) ** 2; bb += (b[i] - mb) ** 2 })
  return ab / Math.sqrt(aa * bb || 1)
}
const looks = (before, after) => `alike=${alike(before, after).toFixed(2)} light=${(mean(after) / mean(before)).toFixed(2)}`
const dimmed = (before, after) => alike(before, after) > 0.85 && mean(after) < mean(before) * 0.92
const bright = (before, after) => alike(before, after) > 0.9 && Math.abs(mean(after) / mean(before) - 1) < 0.05

// A stand-in member: every member route answers, so one real 401 cannot sign it out. Used by the
// email part and by the atelier part (a guest's economy invite toast is drawn over the house on the
// web too: z-index 40 over chrome 30, so it would hide the very button the curtain check is about).
const member = async (P) => {
  const answers = { '/api/me': { member: { id: 'm-1', email: EMAIL } }, '/api/me/slots': { slots: {} }, '/api/wallet': { balance: 5, items: [], bait: {}, today: { coin: 0, games: 0, note: 0 } }, '/api/me/name': { name: 'Golden Quill', chosen: true } }
  await P.ctx.route(/\/api\/(me|wallet)\b/, (r) => {
    const json = answers[new URL(r.request().url()).pathname.replace(/^\/__defold/, '')]
    return json ? r.fulfill({ json, headers: { 'access-control-allow-origin': '*' } }) : r.fallback()
  })
  await P.ctx.addInitScript(() => localStorage.setItem('tm_member', 'm-1'))
}

const b = await launch()
const defold = async (vp, setup) => {
  const P = await open(b, 'defold', vp, { bundle, settle: 100 })
  if (setup) { await setup(P); await P.page.reload() }
  await waitLine(P, /TM_HUD rect gear/, 60000)
  await P.page.waitForTimeout(11000) // the quality governor's resolution steps
  return P
}
const openRow = async (P, row) => {
  const gear = await button(P, 'gear')
  await tap(P, gear.x + gear.w / 2, gear.y + gear.h / 2)
  const m = last(P, /TM_HUD rows account ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) bug ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
  const i = row === 'account' ? 1 : 5
  const c = await P.page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y } })
  await tap(P, c.x + +m[i] + m[i + 2] / 2, c.y + +m[i + 1] + m[i + 3] / 2)
}

for (const vp of SIZES) {
  if (PARTS.includes('sheets')) {
    const P = await defold(vp)
    const gear = await button(P, 'gear'), home = await button(P, 'home')
    const before = { gear: await disc(P, gear), home: await disc(P, home) }
    for (const row of ['account', 'bug']) {
      await openRow(P, row)
      await waitLine(P, new RegExp(`TM_SHEET ${row === 'bug' ? 'bug' : 'account'} `))
      await P.page.waitForTimeout(800)
      await P.shot(`sheet-${row}`)
      for (const [name, r] of [['gear', gear], ['home', home]]) {
        const now = await disc(P, r)
        check(dimmed(before[name], now), `${vp} ${name} stays, dimmed, under the ${row} sheet`, looks(before[name], now))
      }
      await P.esc()
    }
    await P.ctx.close()
  }

  if (PARTS.includes('home')) {
    // H2-19: the web's guest home page is ordinary page content, so .screen-chrome (z-index 30)
    // keeps the gear over it. The Defold sheet draws in the gui_over pass, above the HUD's gui
    // pass unless the gear joins it; measure the gear's picture, not just the probe.
    const W = await open(b, 'web', vp, { settle: 8000 })
    await W.page.goto(WEB + '/museum/home')
    await W.page.waitForTimeout(2500)
    const w = await W.page.evaluate(() => {
      const b = document.querySelector('.settings-toggle'), chrome = document.querySelector('.screen-chrome')
      if (!b || !chrome) return null
      const r = b.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      return { x: r.x, y: r.y, w: r.width, h: r.height, z: +getComputedStyle(chrome).zIndex, hit: hit === b || b.contains(hit) }
    })
    const wd = w && await disc(W, w)
    await W.shot('guest-home')
    check(!!w && w.w > 20 && w.hit && w.z >= 30, `${vp} web: the gear is the top control on the guest home page (chrome z ${w?.z})`)
    check(!!wd && mean(wd) < 225, `${vp} web: the gear's picture is drawn on the guest home page`, wd ? `mean=${mean(wd).toFixed(1)}` : 'no gear')
    await W.ctx.close()

    const P = await defold(vp)
    const gear = await button(P, 'gear'), home = await button(P, 'home')
    const before = await disc(P, gear)
    await tap(P, home.x + home.w / 2, home.y + home.h / 2)
    const opened = await waitLine(P, /TM_SHEET open home/, 20000)
    await P.page.waitForTimeout(900)
    await P.shot('guest-home')
    const after = await disc(P, gear)
    check(!!opened, `${vp} the signed-out house opens the guest home page`)
    check(alike(before, after) > 0.8 && mean(after) < 225, `${vp} Defold: the gear stays drawn over the guest home page`,
      `${looks(before, after)} mean=${mean(after).toFixed(1)}`)
    const from = P.lines.length
    await tap(P, gear.x + gear.w / 2, gear.y + gear.h / 2)
    check(!!(await waitLine(P, /TM_HUD panel opened/, 1500, from)), `${vp} the gear still opens settings over the guest home page`)
    await P.ctx.close()
  }

  if (PARTS.includes('pond')) {
    const P = await defold(vp, (P) => pondOn(P))
    await P.page.evaluate(() => { window.__tmRoom = 'pond' })
    await waitLine(P, /TM_POND loaded/, 60000)
    await P.page.waitForTimeout(1500)
    const gear = await button(P, 'gear'), home = await button(P, 'home')
    const before = await disc(P, gear), homeBefore = await disc(P, home)
    await P.page.evaluate(() => { window.__tmPond = 'open fishmonger' }) // Marlow's bait shop
    check(!!(await waitLine(P, /TM_PANEL show fishmonger/, 40000)), `${vp} the bait shop opens`)
    await P.page.waitForTimeout(1200)
    await P.shot('pond-shop')
    const under = await disc(P, gear)
    // At 375x667 the shop's card itself reaches over the corner, on the web too (elementFromPoint at the
    // gear is .pond-room-panel-header there, .pond-room-panel-scrim at the other two sizes).
    if (vp === 'se') check(alike(before, under) < 0.5, `${vp} the shop's card covers the gear's corner, as on the web`, looks(before, under))
    else check(dimmed(before, under), `${vp} gear stays, dimmed, under the pond's bait shop`, looks(before, under))
    const homeUnder = await disc(P, home)
    if (vp === 'se') check(alike(homeBefore, homeUnder) < 0.5, `${vp} the shop's card covers the house's corner, as on the web`, looks(homeBefore, homeUnder))
    // P2-17: .pond-room-panel-scrim backdrop-filters the chrome, so the house's detailed outline softens
    // with the 62% dim; on a phone the blur is a no-op and only the dim remains.
    else check(alike(homeBefore, homeUnder) > 0.7 && mean(homeUnder) < mean(homeBefore) * 0.92,
      `${vp} home stays, dimmed (blurred on desktop), under the pond's bait shop`, looks(homeBefore, homeUnder))
    let from = P.lines.length
    await tap(P, gear.x + gear.w / 2, gear.y + gear.h / 2)
    check(!lines(P).slice(from).some((t) => /TM_HUD panel opened/.test(t)), `${vp} the dimmed gear takes no press under the shop`)
    // The press was the panel's (its scrim closes it): the shop again, for the house.
    if (lines(P).slice(from).some((t) => /TM_PANEL closed/.test(t))) {
      const again = P.lines.length
      await P.page.evaluate(() => { window.__tmPond = 'open fishmonger' })
      await waitLine(P, /TM_PANEL show fishmonger/, 20000, again)
      await P.page.waitForTimeout(1200)
    }
    from = P.lines.length
    await tap(P, home.x + home.w / 2, home.y + home.h / 2)
    check(!lines(P).slice(from).some((t) => /TM_HOME tap/.test(t)), `${vp} the dimmed house takes no press under the shop`)
    // The press was the panel's (it may have closed it); the gear is back to normal once it is gone.
    await P.page.evaluate(() => { window.__tmPanel = 'close' })
    await P.page.waitForTimeout(1500)
    const after = await disc(P, gear)
    check(bright(before, after), `${vp} the gear is bright again after the shop`, looks(before, after))
    const homeAfter = await disc(P, home)
    check(bright(homeBefore, homeAfter), `${vp} the house is bright again after the shop`, looks(homeBefore, homeAfter))
    await P.ctx.close()
  }

  if (PARTS.includes('atelier')) {
    const P = await defold(vp, member)
    const gear = await button(P, 'gear'), home = await button(P, 'home')
    const before = await disc(P, gear), homeBefore = await disc(P, home)
    await P.page.evaluate(() => { window.__tmRoom = 'atelier' })
    await waitLine(P, /TM_ATELIER loading/)
    await P.page.waitForTimeout(700) // past the room change's own floor dip (0.22 s out)
    const over = await disc(P, gear), homeOver = await disc(P, home)
    check(bright(homeBefore, homeOver), `${vp} home stays, bright, over the atelier loading curtain`, looks(homeBefore, homeOver))
    await P.shot('atelier-loading')
    check(!lines(P).some((t) => /TM_ATELIER loaded/.test(t)), `${vp} the atelier curtain was still up when sampled`)
    check(bright(before, over), `${vp} gear stays, bright, over the atelier loading curtain`, looks(before, over))
    const from = P.lines.length
    const m = gear
    if (VP[vp].hasTouch) await P.page.touchscreen.tap(m.x + m.w / 2, m.y + m.h / 2)
    else await P.tap(m.x + m.w / 2, m.y + m.h / 2)
    check(!!(await waitLine(P, /TM_HUD panel opened/, 1500, from)), `${vp} the gear opens settings from the curtain`)
    // Leaving from the curtain was not possible while the gear was hidden: Entrance must still work there.
    const r = last(P, /TM_HUD rows entrance ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
    const c = await P.page.evaluate(() => { const q = document.querySelector('canvas').getBoundingClientRect(); return { x: q.x, y: q.y } })
    await tap(P, c.x + +r[1] + r[3] / 2, c.y + +r[2] + r[4] / 2)
    check(!!(await waitLine(P, /TM_LANDING open/, 20000, from)), `${vp} Entrance leaves from the curtain`)
    await P.page.waitForTimeout(4000) // past the curtain that was left
    // Not a check: leaving the atelier mid-load logs "Empty resource path" without this gear too (the room
    // hook or the browser's Back does it on the build before this change). main/atelier's, not the chrome's.
    const errors = lines(P).filter((t) => /ERROR:|pageerror/.test(t))
    if (errors.length) console.log(`NOTE ${vp} ${errors.length} errors after leaving mid-load, e.g. ${errors[0].trim()}`)
    check(bright(before, await disc(P, await button(P, 'gear'))), `${vp} the gear is as before on the landing page`)
    await P.ctx.close()
  }

  if (PARTS.includes('help')) {
    // The web's own card: how many lines each tip takes, and the first tip's first rendered line
    // (H2-29: "guilt-free" must not read "guilt- free" in Defold).
    const W = await open(b, 'web', vp, { settle: 12000 })
    await W.goto(4.4)
    await W.tapWorld(4.39, 1.0)
    await W.page.waitForSelector('.help-steps li', { timeout: 20000 })
    await W.page.waitForTimeout(1500)
    const web = await W.page.evaluate(() => {
      const lis = [...document.querySelectorAll('.help-steps li')]
      const lines = lis.map((n) => Math.round(n.offsetHeight / parseFloat(getComputedStyle(n).lineHeight))).join(',')
      const node = lis[0].firstChild
      const text = node.textContent
      const range = document.createRange()
      let top = null, end = text.length
      for (let i = 0; i < text.length; i++) {
        range.setStart(node, i)
        range.setEnd(node, i + 1)
        const r = range.getBoundingClientRect()
        if (top === null) top = r.top
        else if (Math.abs(r.top - top) > 1) { end = i; break }
      }
      return { lines, first: text.slice(0, end).replace(/\s+/g, ' ').trim() }
    })
    await W.shot('help')
    await W.ctx.close()
    const P = await defold(vp)
    await P.goto(4.4)
    // A patch of wall left of the booth's sign, clear of the booth at every size.
    const wall = { x: P.rect.x + 4, y: P.rect.y + P.rect.h * 0.45, w: 12, h: 12 }
    const before = mean(await disc(P, wall))
    await P.tapWorld(4.39, 1.0)
    const m = await waitLine(P, /TM_SHEET help .* lines=([\d,]+)/, 15000)
    await P.page.waitForTimeout(800)
    await P.shot('help')
    check(m?.[1] === web.lines, `${vp} the help tips wrap on the web's lines`, `web=${web.lines} defold=${m?.[1]}`)
    const defFirst = last(P, /^TM_SHEET help first (.*)$/)?.[1]
    const norm = (s) => (s ?? '').replace(/\s+/g, ' ').trim()
    check(defFirst && norm(defFirst) === norm(web.first), `${vp} the help tip's first line is the web's`,
      `web=${JSON.stringify(web.first)} defold=${JSON.stringify(defFirst)}`)
    if (vp === 'd1080') {
      const now = mean(await disc(P, wall))
      check(now < before - 1 || now > before + 1, `${vp} the help card's scrim covers the room beside the booth`, `before=${before.toFixed(1)} open=${now.toFixed(1)}`)
    }
    await P.ctx.close()
  }

  if (PARTS.includes('email')) {
    const W = await open(b, 'web', vp, { settle: 100 })
    await member(W)
    await W.page.goto(WEB + '/museum')
    await W.page.waitForTimeout(12000)
    await W.page.getByRole('button', { name: 'Settings' }).click({ force: true }) // it pulses
    await W.page.getByRole('button', { name: /account/i }).first().click({ force: true })
    await W.page.waitForSelector('.account-email', { timeout: 20000 })
    const web = await W.page.evaluate(() => { const n = document.querySelector('.account-email'); const r = document.createRange(); r.selectNodeContents(n); return new Set([...r.getClientRects()].map((q) => Math.round(q.y))).size })
    await W.shot('account')
    await W.ctx.close()
    const P = await defold(vp, member)
    await openRow(P, 'account')
    const m = await waitLine(P, /TM_SHEET email lines=(\d+)/, 15000)
    await P.page.waitForTimeout(800)
    await P.shot('account')
    check(Number(m?.[1]) === web, `${vp} a long email wraps on the web's lines`, `web=${web} defold=${m?.[1]}`)
    await P.ctx.close()
  }
}
await b.close()
console.log(`${total - failed}/${total} checks passed`)
process.exit(failed || fatal ? 1 : 0)

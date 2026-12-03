// H2-38: the browser's placeholder grey in every page field (account and bug sheets), the local
// visitor's own chat bubble beside the name tags (not 34 px above with a tail), and the matcha pickup
// (the facing and the cup) beside the web at 1920x1080, 375x667 and 390x844.
// Usage: OUT=<out> node scripts/lab-hall-38.mjs [bundle-dir]
import { launch, open, VP, WEB } from './verify-lib.mjs'
import { mkdirSync } from 'node:fs'

const app = process.cwd()
const bundle = process.argv[2] ?? app + '/dist/html5-hooks/TinyMuseums'
const SIZES = (process.env.ONLY ?? 'd1080,se,ph').split(',')
const OUT = process.env.OUT ?? app + '/out/h238'
mkdirSync(OUT, { recursive: true })
let checks = 0, failed = 0
const check = (ok, what, detail = '') => {
  checks++
  if (ok) console.log('ok   ' + what)
  else { failed++; console.log('FAIL ' + what + (detail ? ' — ' + detail : '')) }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const lines = (P) => P.lines.map(([, t]) => t)
const last = (P, re) => { let m = null; for (const t of lines(P)) { const x = re.exec(t); if (x) m = x } return m }
const has = (P, re) => lines(P).some((t) => re.test(t))
const rectOf = (P, re) => { const m = last(P, re); return m && { x: +m[1], y: +m[2], w: +m[3], h: +m[4] } }
async function tapRect(P, r) {
  const x = P.rect.x + r.x + r.w / 2, y = P.rect.y + r.y + r.h / 2
  await P.page.mouse.move(x, y); await P.page.mouse.down(); await P.page.waitForTimeout(100); await P.page.mouse.up()
  await P.page.waitForTimeout(900)
}
const escape = async (P, n = 2) => { for (let i = 0; i < n; i++) { await P.page.keyboard.press('Escape'); await P.page.waitForTimeout(500) } }

// The hall streams a page in as the camera reaches it; a single far teleport lands before the cafe's
// bay is known, so step through the pages as lab-hall-art does. The web page drives its own keys.
async function nav(P, x) {
  if (P.side === 'defold') {
    const steps = x > 20 ? [10, 20, 30, 40, 50, x] : [x]
    for (const sx of steps) {
      await P.page.evaluate((h) => { window.__tmHook = h }, `goto:${sx}`)
      await P.page.waitForTimeout(2200)
    }
    return
  }
  await P.goto(x)
}

// --- sheets ---------------------------------------------------------------
async function openWebSheet(P, which) {
  await escape(P)
  const row = which === 'account' ? '.settings-row[aria-label="Your account"]' : '.settings-row[aria-label="Report a problem"]'
  const clickSel = (sel) => P.page.evaluate((s) => { const e = document.querySelector(s); if (e) e.click(); return !!e }, sel)
  const present = () => P.page.evaluate((s) => !!document.querySelector(s), row)
  for (let i = 0; i < 3 && !(await present()); i++) {
    await clickSel('.settings-toggle')
    await P.page.waitForTimeout(800)
  }
  await clickSel(row)
  await P.page.waitForTimeout(1200)
}
async function openDefSheet(P, which) {
  await escape(P)
  const gear = rectOf(P, /TM_HUD rect gear ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
  if (!gear) return false
  await tapRect(P, gear)
  const rows = (() => {
    const m = last(P, /TM_HUD rows account ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) bug ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
    return m && { account: { x: +m[1], y: +m[2], w: +m[3], h: +m[4] }, bug: { x: +m[5], y: +m[6], w: +m[7], h: +m[8] } }
  })()
  if (!rows) return false
  await tapRect(P, rows[which])
  return has(P, new RegExp(`^TM_SHEET open ${which}$`))
}
const phStyle = (page, sel) => page.evaluate((s) => {
  const e = document.querySelector(s)
  if (!e) return null
  const c = getComputedStyle(e), p = getComputedStyle(e, '::placeholder')
  return { placeholder: e.placeholder, color: c.color, phColor: p.color, phOpacity: p.opacity }
}, sel)

const browser = await launch()
for (const vp of SIZES) {
  const web = await open(browser, 'web', vp, { settle: 5000 })
  const def = await open(browser, 'defold', vp, { bundle, settle: 9000 })

  // Account sheet: Email and Password are the web's browser-default grey, not a .4 fade.
  await openWebSheet(web, 'account')
  await openDefSheet(def, 'account')
  await def.page.waitForSelector('#tm-sheet-email', { state: 'attached', timeout: 15000 }).catch(() => {})
  const wa = { email: await phStyle(web.page, 'input.bug-report-input[placeholder="Email"]'), password: await phStyle(web.page, 'input.bug-report-input[placeholder="Password"]') }
  const da = { email: await phStyle(def.page, '#tm-sheet-email'), password: await phStyle(def.page, '#tm-sheet-password') }
  check(!!(wa.email && wa.password && da.email && da.password), `${vp} account sheet fields exist on both sides`,
    JSON.stringify({ web: Object.keys(wa).filter((k) => wa[k]), def: Object.keys(da).filter((k) => da[k]) }))
  if (wa.email && da.email) {
    check(wa.email.phColor === da.email.phColor && wa.email.phOpacity === da.email.phOpacity,
      `${vp} Email placeholder colour is the web's`, `web=${wa.email.phColor}/${wa.email.phOpacity} def=${da.email.phColor}/${da.email.phOpacity}`)
  }
  if (wa.password && da.password) {
    check(wa.password.phColor === da.password.phColor && wa.password.phOpacity === da.password.phOpacity,
      `${vp} Password placeholder colour is the web's`, `web=${wa.password.phColor}/${wa.password.phOpacity} def=${da.password.phColor}/${da.password.phOpacity}`)
  }
  await web.page.screenshot({ path: `${OUT}/account-${vp}-web.png` })
  await def.page.screenshot({ path: `${OUT}/account-${vp}-defold.png` })

  // Bug sheet: the same grey on both fields (the replay found it paler in one run).
  await openWebSheet(web, 'bug')
  await openDefSheet(def, 'bug')
  await def.page.waitForSelector('#tm-sheet-message', { state: 'attached', timeout: 15000 }).catch(() => {})
  const wb = { message: await phStyle(web.page, 'textarea.bug-report-input'), contact: await phStyle(web.page, 'input.bug-report-input[placeholder^="Email"]') }
  const db = { message: await phStyle(def.page, '#tm-sheet-message'), contact: await phStyle(def.page, '#tm-sheet-contact') }
  for (const [label, w, d] of [['message', wb.message, db.message], ['contact', wb.contact, db.contact]]) {
    check(!!(w && d), `${vp} bug ${label} field exists on both sides`)
    if (w && d) {
      check(w.phColor === d.phColor && w.phOpacity === d.phOpacity,
        `${vp} bug ${label} placeholder colour is the web's`, `web=${w.phColor}/${w.phOpacity} def=${d.phColor}/${d.phOpacity}`)
    }
  }
  await web.page.screenshot({ path: `${OUT}/bug-${vp}-web.png` })
  await def.page.screenshot({ path: `${OUT}/bug-${vp}-defold.png` })
  await escape(web); await escape(def)

  // --- the local visitor's own bubble -------------------------------------
  const send = async (P, text) => {
    if (P.side === 'web') {
      await P.page.evaluate(() => { const e = document.querySelector('.chat-dock'); if (e) e.click() })
      await P.page.waitForTimeout(700)
    } else {
      const r = rectOf(P, /TM_CHAT rect button ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
      if (r) await tapRect(P, r)
      await P.page.waitForTimeout(500)
    }
    await P.page.keyboard.type(text)
    await P.page.waitForTimeout(250)
    await P.page.keyboard.press('Enter')
    await P.page.waitForTimeout(900)
  }
  await send(web, 'bubble one')
  await sleep(1800)
  await send(web, 'bubble two')
  const wOwn = await web.page.evaluate(() => {
    const b = [...document.querySelectorAll('.visitor-bubble')].filter((e) => !e.hidden).map((e) => {
      const r = e.getBoundingClientRect()
      return { text: e.textContent, x: r.x, y: r.y, w: r.width, h: r.height }
    }).filter((b) => b.text === 'bubble two')
    const f = document.querySelector('.hall-bunny-rig:not([hidden])') || document.querySelector('.hall-bunny:not([hidden])')
    const r = f && f.getBoundingClientRect()
    return { bubbles: b, figure: r && { x: r.x, y: r.y, w: r.width, h: r.height, rig: f.classList.contains('hall-bunny-rig') } }
  })
  await send(def, 'bubble one')
  await sleep(1800)
  await send(def, 'bubble two')
  const dOwn = (() => { const m = last(def, /TM_BUBBLE own x=([\d.]+) bottom=([\d.]+) w=([\d.]+) h=([\d.]+)/); const o = last(def, /TM_OWN feet=([\d.]+) head=([\d.]+) h=([\d.]+) bottom=([\d.]+)/); return { bubble: m && { x: +m[1], bottom: +m[2], w: +m[3], h: +m[4] }, own: o && { feet: +o[1], head: +o[2], h: +o[3], bottom: +o[4] } } })()
  check(wOwn.bubbles.length === 1, `${vp} the web shows one own bubble after two quick messages`, `bubbles=${wOwn.bubbles.length}`)
  check(!!dOwn.bubble && !!dOwn.own, `${vp} the Defold own bubble is measured`, JSON.stringify(dOwn))
  if (wOwn.bubbles.length === 1 && wOwn.figure && dOwn.bubble && dOwn.own) {
    const w = wOwn.bubbles[0]
    // The rig canvas is 1.157x the character's box with 9 % padding above the sprite, so the head
    // is the drawn top + 9.03 % of the canvas; the flat sprite's top is the head itself.
    const wHead = wOwn.figure.y + (wOwn.figure.rig ? 0.0903 : 0) * wOwn.figure.h
    const wDelta = w.y + w.h - wHead
    const dDelta = dOwn.bubble.bottom - dOwn.own.head
    check(Math.abs(wDelta) < 6, `${vp} web own bubble bottom sits over the head`, `bottom-head=${wDelta.toFixed(1)}px rig=${wOwn.figure.rig}`)
    check(Math.abs(dDelta - wDelta) <= 4, `${vp} own bubble bottom sits at the web's height over the head`, `web=${wDelta.toFixed(1)}px def=${dDelta.toFixed(1)}px`)
    // NEW 8: the bubble's own box, not only its bottom. The web's is 101x28 at se; a pop-in still has
    // its logical e.w/e.h, so a smaller measurement here is a real size difference.
    check(Math.abs(dOwn.bubble.w - w.w) <= 3 && Math.abs(dOwn.bubble.h - w.h) <= 3,
      `${vp} own bubble is the web's size`, `web=${w.w.toFixed(0)}x${w.h.toFixed(0)} def=${dOwn.bubble.w.toFixed(0)}x${dOwn.bubble.h.toFixed(0)}`)
  }
  await web.page.screenshot({ path: `${OUT}/own-bubble-${vp}-web.png` })
  await def.page.screenshot({ path: `${OUT}/own-bubble-${vp}-defold.png` })

  // --- the matcha pickup ------------------------------------------------
  // The cup's world point (c7) comes from the room itself, so the lab follows the hall's layout.
  // The cup is on the cafe's page; stand there so the hall knows it before asking where it is.
  const findCup = async () => {
    const from = def.lines.length
    await def.page.evaluate(() => { window.__tmHook = 'where' })
    await def.page.waitForTimeout(1200)
    const m = last({ lines: def.lines.slice(from) }, /TM_WHERE c7 ([\d.-]+) ([\d.-]+)/)
    return m && { x: +m[1], y: +m[2] }
  }
  let cup = await findCup()
  if (!cup) { await nav(def, 52); cup = await findCup() }
  check(!!cup, `${vp} the matcha cup is measured`, lines(def).filter((t) => /^TM_WHERE c7/.test(t)).join(' | '))
  if (!cup) cup = { x: 52.21, y: 0.87 }
  for (const [P, side] of [[web, 'web'], [def, 'defold']]) {
    await P.page.keyboard.press('Escape')
    await P.page.waitForTimeout(500)
    await nav(P, cup.x - 0.3)
    await P.page.waitForTimeout(1200)
    await P.page.keyboard.down('ArrowRight'); await P.page.waitForTimeout(600); await P.page.keyboard.up('ArrowRight')
    await P.page.waitForTimeout(1000)
    if (side === 'web') {
      for (let i = 0; i < 20 && !(await P.page.evaluate(() => !!document.querySelector('.hall-bunny-rig:not([hidden])'))); i++) await P.page.waitForTimeout(250)
    }
    const facing = async () => side === 'web'
      ? P.page.evaluate(() => document.querySelector('.hall-bunny-rig:not([hidden])')?.dataset.facing ?? '')
      : ((last(P, /TM_FACE (left|right)/) ?? [])[1] ?? '')
    // Let the walk settle first: a facing that changes here is the character catching up, not the cup.
    let before = await facing()
    for (let i = 0; i < 12; i++) {
      await P.page.waitForTimeout(400)
      const f = await facing()
      if (f && f === before) break
      before = f
    }
    await P.page.screenshot({ path: `${OUT}/matcha-before-${vp}-${side}.png` })
    const cam = side === 'web' ? await P.page.evaluate(() => window.__tmPerf.snapshot().cameraX) : P.cam
    const s = P.toScreen(cup.x, cup.y, cam)
    await P.page.mouse.move(s.x, s.y); await P.page.mouse.down(); await P.page.waitForTimeout(100); await P.page.mouse.up()
    await P.page.waitForTimeout(1400)
    const after = await facing()
    const held = side === 'web'
      ? await P.page.evaluate(() => !!document.querySelector('.hall-carried:not([hidden])'))
      : has(P, /^TM_CUP held$/)
    await P.page.screenshot({ path: `${OUT}/matcha-after-${vp}-${side}.png` })
    // The web walks the bunny back toward the camera after the pointer press, so it may turn; record
    // both facings and require Defold to end where the web does (checked across the two sides below).
    check(!!before && !!after, `${vp} ${side} facing is measured through the matcha tap`, `before=${before} after=${after}`)
    check(held, `${vp} ${side} carries the matcha after the tap`)
    P.matcha = { before, after }
  }
  check(web.matcha.before === def.matcha.before && web.matcha.after === def.matcha.after,
    `${vp} the matcha facing matches the web`, `web=${JSON.stringify(web.matcha)} def=${JSON.stringify(def.matcha)}`)
  await web.ctx.close(); await def.ctx.close()
}

await browser.close()
console.log(failed ? `FAILED ${failed}/${checks} checks` : `ALL ${checks} checks passed`)
process.exit(failed ? 1 : 0)

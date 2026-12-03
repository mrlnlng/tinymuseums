// Cause #11 (D2-6, D2-10, H2-24, H2-28): the pointer cursor and the keyboard focus on the screen
// chrome and the sheets, against the web player (needs the dev server on :3000). Real Playwright
// mouse, touch and keyboard. The same CSS point is hovered on both sides; the web's computed cursor
// of the element there must be the game canvas's CSS cursor. Tab walks the web's document order; the
// Defold focus probes must reach the same chrome/sheet stops in the same order. A tap at 375x667 and
// 390x844 must still open the panel and a card and leave no cursor or focus stuck.
// Usage: node scripts/lab-cursor-ui.mjs [hooks-bundle] [out-dir]   (ONLY=d1080,se,ph PARTS=cursor,tab,touch)
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const app = fileURLToPath(new URL('..', import.meta.url))
const bundle = process.argv[2] ?? app + 'dist/html5-hooks/TinyMuseums'
const out = process.argv[3] ?? app + 'out/lab-cursor-ui'
mkdirSync(out, { recursive: true })
process.env.OUT = out
const { launch, open, VP } = await import('./verify-lib.mjs')

let failed = 0, total = 0
const check = (ok, what, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${ok || !detail ? '' : ' — ' + detail}`) }
const lines = (P) => P.lines.map(([, t]) => t)
const waitLine = async (P, re, ms = 40000, from = 0) => {
  for (const end = Date.now() + ms; Date.now() < end; await P.page.waitForTimeout(100)) {
    const m = lines(P).slice(from).map((t) => re.exec(t)).find(Boolean)
    if (m) return m
  }
  return null
}
const norm = (c) => (!c || c === 'default') ? 'auto' : c
const webCursor = (P, x, y) => P.page.evaluate(([x, y]) => {
  const e = document.elementFromPoint(x, y)
  return e ? getComputedStyle(e).cursor : 'none'
}, [x, y]).then(norm)
const defoldCursor = (P) => P.page.evaluate(() => { const c = document.getElementById('canvas').style.cursor; return (!c || c === 'default') ? 'auto' : c })
const settle = (P, ms) => P.page.waitForTimeout(ms)
const hover = async (P, x, y) => {
  await P.page.mouse.move(Math.max(1, x - 18), y)
  await P.page.mouse.move(x, y, { steps: 3 })
  await settle(P, P.side === 'web' ? 80 : 260)
}
const ttap = async (P, x, y) => {
  await P.page.touchscreen.tap(x, y)
  await settle(P, 500)
}
const tap = async (P, x, y) => {
  await P.page.mouse.move(x, y)
  await P.page.mouse.down()
  await settle(P, 120)
  await P.page.mouse.up()
  await settle(P, 500)
}
const boxOf = (b) => b && { x: b.x, y: b.y, w: b.width, h: b.height }
const webBox = async (P, sel, i = 0) => {
  const loc = P.page.locator(sel).nth(i)
  return (await loc.count()) ? boxOf(await loc.boundingBox()) : null
}
const centre = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 })
const ctlSize = (P) => P.W <= 460 ? 40 : 32
const gearAt = (P) => {
  if (P.side === 'web') return P.page.locator('.settings-toggle').boundingBox().then((b) => centre(boxOf(b)))
  const S = ctlSize(P)
  return { x: P.rect.x + P.rect.w - 12 - S / 2, y: P.rect.y + 12 + S / 2 }
}
// A web element's box in the Defold canvas's own CSS coordinates (the canvas can be inset).
const onto = (box, D) => ({ x: box.x + box.w / 2 + D.rect.x, y: box.y + box.h / 2 + D.rect.y })
const defoldReady = async (P) => {
  await waitLine(P, /^TM_HUD screen/, 60000)
  await settle(P, 1200)
}

const b = await launch()
const pair = async (vp, settleMs = 7000) => {
  const W = await open(b, 'web', vp, { settle: settleMs })
  const D = await open(b, 'defold', vp, { bundle, settle: 1200 })
  await defoldReady(D)
  return [W, D]
}

// Chrome: the settings button, its rows, the volume input, and the sheet a row opens.
async function chrome(vp) {
  const [W, D] = await pair(vp)
  const gw = await gearAt(W), gd = await gearAt(D)
  await hover(W, gw.x, gw.y); await hover(D, gd.x, gd.y)
  const gweb = norm(await webCursor(W, gw.x, gw.y)), gdef = await defoldCursor(D)
  check(gweb === gdef, `${vp} cursor over the settings button is the web's`, `web=${gweb} defold=${gdef}; ` + lines(D).filter((t) => /TM_HUD hover/.test(t)).slice(-2).join(' | '))
  await tap(W, gw.x, gw.y); await tap(D, gd.x, gd.y)
  await settle(W, 300); await settle(D, 500)
  check(!!(await webBox(W, '.settings-panel')) && lines(D).some((t) => /TM_HUD panel opened/.test(t)), `${vp} the settings panel opens on both`)
  // The web's own boxes are the coordinates both sides are hovered at (the panel is CSS px on both).
  const items = [
    ['.settings-panel .settings-row', 0, 'Account'],
    ['.settings-panel .settings-row', 1, 'Bug Report'],
    ['.settings-panel .settings-row', 2, 'Entrance'],
    ['.settings-panel .settings-row', 3, 'Audio'],
    ['.settings-volume input', 0, 'Volume'],
  ]
  for (const [sel, i, name] of items) {
    const box = await webBox(W, sel, i)
    if (!box) { check(false, `${vp} the web shows the ${name} row`); continue }
    const p = centre(box), q = onto(box, D)
    await hover(W, p.x, p.y); await hover(D, q.x, q.y)
    const web = norm(await webCursor(W, p.x, p.y)), def = await defoldCursor(D)
    check(web === def, `${vp} the cursor over the ${name} row is the web's`, `web=${web} defold=${def}`)
    check(web === 'pointer', `${vp} the web's ${name} row is a pointer`, web)
  }
  // Tab order: the chrome's stops in document order, wherever the focus starts.
  // The web's document order of the chrome's focusable elements (the order Tab walks).
  const webOrder = await W.page.evaluate(() => {
    const out = []
    if (document.querySelector('.settings-toggle')) out.push('settings-toggle')
    const rows = [...document.querySelectorAll('.settings-panel .settings-row')].filter((e) => !e.disabled)
    for (const e of rows) out.push(['account', 'bug', 'entrance', 'audio'][rows.indexOf(e)] ?? '')
    if (document.querySelector('.settings-volume input')) out.push('volume')
    return out.filter(Boolean)
  })
  const from = D.lines.length
  for (let n = 0; n < 24; n++) { await D.page.keyboard.press('Tab'); await settle(D, 80) }
  const known = new Set(['hud:settings-toggle', 'hud:account', 'hud:bug', 'hud:entrance', 'hud:audio', 'hud:volume'])
  const defOrder = []
  for (const t of lines(D).slice(from)) {
    const m = /^TM_HUD focus (\S+)/.exec(t)
    if (m && known.has(m[1]) && !defOrder.includes(m[1].slice(4))) defOrder.push(m[1].slice(4))
  }
  check(JSON.stringify(webOrder) === JSON.stringify(defOrder), `${vp} Tab reaches the chrome's stops in the web's order`,
    `web=${webOrder.join(',')} defold=${defOrder.join(',')}`)

  // The account card: the scrim is the web's pointer, the inputs are auto, the buttons pointer.
  const row = await webBox(W, '.settings-panel .settings-row', 0)
  if (row) {
    const p = centre(row), q = onto(row, D)
    await tap(W, p.x, p.y); await tap(D, q.x, q.y)
    await settle(W, 800); await settle(D, 1200)
    const opened = lines(D).some((t) => /TM_SHEET open account/.test(t))
    check(!!(await webBox(W, '.bug-report-card')) && opened, `${vp} the account card opens on both`)
    const sheetItems = [
      ['.bug-report-scrim', 0, 'scrim'],
      ['.bug-report-input', 0, 'Email'],
      ['.bug-report-actions .button', 0, 'Close'],
      ['.bug-report-actions .button', 1, 'Sign in'],
      ['.account-switch', 0, 'Create account'],
    ]
    // The card's own stop boxes, in the Defold card's CSS px (the two layouts can differ by a few px).
    const stops = []
    for (const t of lines(D)) {
      const m = /^TM_SHEET stop (\S+) (\S+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(t)
      if (m) stops.push({ id: m[1], action: m[2], x: +m[3], y: +m[4], w: +m[5], h: +m[6] })
    }
    // One group per render (its ids restart at "1-"): the last group is the card on screen.
    const groups = []
    for (const st of stops) { if (st.id.startsWith('1-')) groups.push([]); if (groups.length) groups[groups.length - 1].push(st) }
    const current = groups[groups.length - 1] ?? []
    const pick = (action, n = 0) => current.filter((s) => s.action === action)[n]
    const defRect = { scrim: pick('close', 0), Email: pick('focus', 0), Close: pick('close', 1), 'Sign in': pick('submit', 0), 'Create account': pick('switch_mode', 0) }
    for (const [sel, i, name] of sheetItems) {
      const box = await webBox(W, sel, i)
      const own = defRect[name]
      if (!box || !own) { check(false, `${vp} both sides show the ${name} control`, 'stops=' + stops.map((s) => s.action).join(',')); continue }
      const q = centre(box), dq = { x: own.x + own.w / 2 + D.rect.x, y: own.y + own.h / 2 + D.rect.y }
      await hover(W, q.x, q.y); await hover(D, dq.x, dq.y)
      const web = norm(await webCursor(W, q.x, q.y)), def = await defoldCursor(D)
      check(web === def, `${vp} the cursor over the ${name} control is the web's`, `web=${web} defold=${def} own=${JSON.stringify(own)} webBox=${JSON.stringify(box)} acts=${current.map((s) => s.action).join(',')}`)
    }
    // The scrim's first stop: Tab from a fresh focus reaches the sheet's own stops.
    await W.page.evaluate(() => document.activeElement?.blur())
    const fromSheet = D.lines.length
    for (let n = 0; n < 12; n++) { await W.page.keyboard.press('Tab'); await D.page.keyboard.press('Tab'); await settle(D, 70) }
    check(lines(D).slice(fromSheet).some((t) => /^TM_SHEET focus /.test(t)), `${vp} Tab reaches the sheet's stops`)
  }
  await W.ctx.close(); await D.ctx.close()
  return [W, D]
}

// A tap on a phone still opens the panel and the card, and leaves no cursor or focus stuck.
async function touch(vp) {
  const vpDef = VP[vp]
  const W = await open(b, 'web', vp, { settle: 5000 })
  const D = await open(b, 'defold', vp, { bundle, settle: 1200 })
  await defoldReady(D)
  const gw = await gearAt(W), gd = await gearAt(D)
  await ttap(W, gw.x, gw.y); await ttap(D, gd.x, gd.y)
  await settle(W, 300); await settle(D, 500)
  const openBoth = !!(await webBox(W, '.settings-panel')) && lines(D).some((t) => /TM_HUD panel opened/.test(t))
  check(openBoth, `${vp} a tap opens the settings panel on both`)
  const row = await webBox(W, '.settings-panel .settings-row', 0)
  if (row) {
    const p = centre(row), q = onto(row, D)
    await ttap(W, p.x, p.y); await ttap(D, q.x, q.y)
    await settle(W, 600); await settle(D, 1000)
    check(!!(await webBox(W, '.bug-report-card')) && lines(D).some((t) => /TM_SHEET open account/.test(t)),
      `${vp} a tap opens the account card on both`)
    const scrim = { x: 8, y: vpDef.viewport.height / 2 }
    await ttap(W, scrim.x, scrim.y); await ttap(D, scrim.x, scrim.y)
    await settle(W, 400); await settle(D, 700)
    check(!(await webBox(W, '.bug-report-card')) && lines(D).some((t) => /TM_SHEET close/.test(t)),
      `${vp} a tap on the scrim closes the card on both`)
  }
  const afterWeb = norm(await webCursor(W, 8, vpDef.viewport.height / 2)), afterDef = await defoldCursor(D)
  check(afterDef === afterWeb, `${vp} the cursor after the taps is the web's, not one stuck from the panel`, `web=${afterWeb} defold=${afterDef}`)
  const stray = lines(D).filter((t) => /^TM_\w+ focus (?!none$)/.test(t))
  check(!stray.length, `${vp} no keyboard focus is left stuck after the taps`, stray.join(' | '))
  await W.ctx.close(); await D.ctx.close()
  return [W, D]
}

const SIZES = process.env.ONLY?.split(',') ?? ['d1080', 'se', 'ph']
const PARTS = process.env.PARTS?.split(',') ?? ['cursor', 'tab', 'touch']
if (PARTS.includes('cursor') || PARTS.includes('tab')) if (SIZES.includes('d1080')) await chrome('d1080')
if (PARTS.includes('touch')) for (const vp of ['se', 'ph']) if (SIZES.includes(vp)) await touch(vp)
await b.close()
console.log(`${total} checks, ${total - failed} passed`)
if (failed) process.exit(1)

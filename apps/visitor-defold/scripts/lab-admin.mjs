// Settings' Admin mode (H2-35, the web's AdminTools), at 1920x1080 DPR1 (mouse), 375x667 DPR2 and 390x844
// DPR3 (touch), against the owner's dev server on :3000 only (its ADMIN_MODE is on in development):
//   - absent from a build without tiny.test_switches (the plain release build), present with it (hooks);
//   - a guest sees the web's rows, disabled states, note and place; "Turn off" goes straight to the off
//     state (localStorage tm_admin_off, shared with the web) and "Turn admin mode back on" returns;
//   - a member: Unlock everything adds the catalog and 1,000 stamps (GET /api/wallet before/after),
//     Start over in the closet asks a second tap then enters the new closet room, Turn off asks a second
//     tap then takes the unlocks and stamps back and shows the off state; Open the studio goes to /studio.
// The member is a throwaway account signed up here and deleted at the end (test account only).
// Usage: node scripts/lab-admin.mjs [hooks-bundle-dir] [plain-bundle-dir] [out-dir]   (ONLY=d1080,se,ph)
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import sharp from 'sharp'

const app = fileURLToPath(new URL('..', import.meta.url))
// verify-lib needs absolute bundle paths
const hooks = resolve(process.argv[2] ?? app + 'dist/html5-hooks/TinyMuseums')
const plain = resolve(process.argv[3] ?? app + 'dist/html5/TinyMuseums')
const out = process.argv[4] ?? app + 'out/lab-admin'
mkdirSync(out, { recursive: true })
process.env.OUT = out
const { launch, open, WEB } = await import('./verify-lib.mjs')

const SIZES = process.env.ONLY ? process.env.ONLY.split(',') : ['d1080', 'se', 'ph']
const TOUCH = { d1080: false, se: true, ph: true }
let passed = true, checks = 0
const check = (ok, what, detail = '') => {
  checks++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? ` (${detail})` : ''}`)
  passed = ok && passed
  return ok
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const texts = (P) => P.lines.map(([, t]) => t)
const since = (P, m) => texts(P).slice(m)
const lastSince = (P, m, re) => { let x = null; for (const t of since(P, m)) { const y = re.exec(t); if (y) x = y } return x }
async function waitSince(P, m, re, ms = 4000) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (lastSince(P, m, re)) return lastSince(P, m, re); await sleep(60) }
  return null
}
async function touch(P, x, y) {
  const cdp = await P.ctx.newCDPSession(P.page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  await sleep(160)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
}
async function tap(P, x, y) {
  x += P.rect.x; y += P.rect.y
  if (TOUCH[P.vp]) return touch(P, x, y)
  await P.page.mouse.move(x, y); await P.page.mouse.down(); await sleep(120); await P.page.mouse.up()
}
const centre = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })

// ---- the throwaway member, on the dev server ----
const EMAIL = `lab-admin-${Date.now()}@example.test`
const PASSWORD = `lab-admin-${Math.random().toString(36).slice(2)}-Pw1`
let member = null
async function api(method, path, body) {
  const headers = { origin: WEB, cookie: `tm_member=${member.cookie}`, 'x-tm-member': member.id }
  if (body) headers['content-type'] = 'application/json'
  const r = await fetch(WEB + path, { method, headers, body: body ? JSON.stringify(body) : undefined })
  return { status: r.status, json: await r.json().catch(() => null) }
}
async function signUp() {
  const r = await fetch(WEB + '/api/me/sign-up', { method: 'POST', headers: { origin: WEB, 'content-type': 'application/json' }, body: JSON.stringify({ email: EMAIL, password: PASSWORD }) })
  const body = await r.json().catch(() => null)
  const cookie = /tm_member=([^;]+)/.exec(r.headers.get('set-cookie') ?? '')?.[1]
  if (!r.ok || !cookie || !body?.id) throw new Error(`sign-up ${r.status} ${JSON.stringify(body)}`)
  member = { id: body.id, cookie }
}

// ---- Defold: the panel and its admin rows from the hooks build's probes ----
function panelOf(P) {
  const g = lastSince(P, 0, /^TM_HUD rect gear (\S+) (\S+) (\S+) (\S+) panel (\S+) (\S+)/)
  return g ? { gear: { x: +g[1], y: +g[2], w: +g[3], h: +g[4] }, pl: +g[5], pt: +g[6] } : null
}
// The last drawn admin state: { state, note, rows: { id: { disabled, confirming, rect } } }.
function adminOf(P, m = 0) {
  const all = since(P, m)
  let at = -1
  for (let i = all.length - 1; i >= 0; i--) if (/^TM_HUD admin (gamma|off) note /.test(all[i])) { at = i; break }
  if (at < 0) return null
  const head = /^TM_HUD admin (gamma|off) note "(.*)"$/.exec(all[at])
  const p = panelOf(P)
  const rows = {}
  for (let i = at - 1; i >= 0; i--) {
    const r = /^TM_HUD admin row (\S+) (enabled|disabled)( confirming)? (\S+)$/.exec(all[i])
    if (!r) break
    rows[r[1]] = { disabled: r[2] === 'disabled', confirming: Boolean(r[3]), rect: { x: p.pl + 13, y: p.pt + Number(r[4]), w: 224, h: 40 } }
  }
  return { state: head[1], note: head[2], rows }
}
async function openPanel(P) {
  const p = panelOf(P)
  const m = P.lines.length
  const g = centre(p.gear)
  await tap(P, g.x, g.y)
  const ok = await waitSince(P, m, /^TM_HUD panel opened/, 3000)
  await sleep(400)
  return ok
}
async function press(P, id) {
  const a = adminOf(P)
  const row = a?.rows[id]
  if (!row) return false
  const m = P.lines.length
  const c = centre(row.rect)
  await tap(P, c.x, c.y)
  return Boolean(await waitSince(P, m, new RegExp(`^TM_HUD admin press ${id}`), 2500))
}

// ---- the web's section, for the same window ----
async function webAdmin(browser, vp, off = '0') {
  const W = await open(browser, 'web', vp, { settle: 9000, init: `localStorage.setItem('tm_admin_off', '${off}')` })
  try {
    await W.page.evaluate(() => document.querySelector('.settings-toggle').click())
    await W.page.waitForSelector('.settings-admin', { timeout: 6000 }).catch(() => {})
    await sleep(500)
    await W.page.screenshot({ path: `${out}/admin-${off === '1' ? 'off' : 'guest'}-${vp}-web.png` })
    return await W.page.evaluate(() => {
      const panel = document.querySelector('.settings-panel')
      const p = panel.getBoundingClientRect()
      const c = document.querySelector('canvas, .screen')?.getBoundingClientRect() ?? { x: 0, y: 0 }
      const rows = [...document.querySelectorAll('.settings-admin .settings-row')].map((e) => {
        const r = e.getBoundingClientRect()
        return { label: e.textContent.trim(), disabled: e.disabled === true, y: r.y - p.y, x: r.x - p.x, h: r.height }
      })
      return { state: document.querySelector('.settings-admin-heading .settings-state')?.textContent.trim(),
        note: document.querySelector('.settings-admin-note')?.textContent.trim(), rows, panelH: p.height }
    })
  } finally { await W.ctx.close() }
}

// The panel's height in a screenshot: its cream ground down the column 30 px in from its left edge.
async function panelHeight(file, left, top, scale) {
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true })
  const x = Math.round((left + 30) * scale)
  let y = Math.round((top + 40) * scale), lastCream = y
  for (; y < info.height; y++) {
    const i = (y * info.width + x) * info.channels
    if (data[i] > 235 && data[i + 1] > 215 && data[i + 2] > 180) lastCream = y
    else if (y - lastCream > 30 * scale) break
  }
  return (lastCream / scale) - top
}

const IDS = ['studio', 'unlock', 'closet', 'leave']
async function sizeRun(browser, vp) {
  // ---- absent without the key (the plain release build: no probes, so the panel is measured) ----
  {
    const P = await open(browser, 'defold', vp, { bundle: plain, settle: 14000 })
    try {
      const size = TOUCH[vp] ? 40 : 32
      await tap(P, P.rect.w - 12 - size / 2, 12 + size / 2)
      await sleep(900)
      const file = `${out}/plain-panel-${vp}-defold.png`
      await P.page.screenshot({ path: file })
      const scale = (await P.page.evaluate(() => devicePixelRatio))
      const h = await panelHeight(file, P.rect.x + P.rect.w - 12 - 250, P.rect.y + 12 + size + 14, scale)
      // Without the section the panel is 298 px (touch) to 330 px (desktop rows); with it, over 500 (its last row ends at 503).
      check(h > 250 && h < 360, `${vp} plain build: the settings panel has no Admin section`, `panel ${h.toFixed(0)} px tall`)
    } finally { await P.ctx.close() }
  }
  // ---- the web, guest ----
  const web = await webAdmin(browser, vp)
  check(web.state === 'gamma' && web.rows.length === 4, `${vp} web: the dev server shows Admin mode to a guest`, JSON.stringify(web.rows.map((r) => r.label)))
  // ---- present with the key, guest ----
  const P = await open(browser, 'defold', vp, { bundle: hooks, settle: 14000 })
  try {
    check(await openPanel(P), `${vp} guest: the menu opens`)
    let a = adminOf(P)
    if (check(Boolean(a), `${vp} guest: the menu draws Admin mode`)) {
      check(a.state === 'gamma', `${vp} guest: heading pill "gamma"`, a.state)
      for (const [i, id] of IDS.entries()) {
        const w = web.rows[i], d = a.rows[id]
        check(Boolean(d) && d.disabled === w.disabled, `${vp} guest: ${id} is ${w.disabled ? 'disabled' : 'enabled'} as on the web`, d ? (d.disabled ? 'disabled' : 'enabled') : 'missing')
        if (d) check(Math.abs(d.rect.y - panelOf(P).pt - w.y) <= 3, `${vp} guest: ${id} row at the web's place`, `defold ${(d.rect.y - panelOf(P).pt).toFixed(1)}, web ${w.y.toFixed(1)}`)
      }
      check(a.note === web.note, `${vp} guest: the web's note`, a.note)
      await P.page.screenshot({ path: `${out}/admin-guest-${vp}-defold.png` })
      // A guest's Turn off needs no second tap.
      let m = P.lines.length
      await press(P, 'leave')
      await waitSince(P, m, /^TM_HUD admin off note/, 2000)
      a = adminOf(P, m)
      const stored = await P.page.evaluate(() => localStorage.getItem('tm_admin_off'))
      const webOff = await webAdmin(browser, vp, '1')
      check(a?.state === 'off' && stored === '1', `${vp} guest: Turn off shows the off state and keeps it on the device`, `${a?.state} tm_admin_off=${stored}`)
      check(a?.note === webOff.note && Object.keys(a.rows).join() === 'on', `${vp} guest: the off state has the web's row and note`, `${a?.note} | ${Object.keys(a?.rows ?? {})}`)
      await P.page.screenshot({ path: `${out}/admin-off-${vp}-defold.png` })
      m = P.lines.length
      await press(P, 'on')
      await waitSince(P, m, /^TM_HUD admin gamma note/, 2000)
      check(adminOf(P, m)?.state === 'gamma' && await P.page.evaluate(() => localStorage.getItem('tm_admin_off')) === '0',
        `${vp} guest: Turn admin mode back on returns`)
    }
  } finally { await P.ctx.close() }

  // ---- a member ----
  // The dev server compiles a route on its first hit and drops it again later (5-15 s): a side-effect-free GET
  // compiles each one before it is timed, so the checks time the game, not the compiler.
  for (const path of ['/api/wallet/admin', '/api/rooms/closet', '/studio/sign-in']) await fetch(WEB + path).catch(() => {})
  const M = await open(browser, 'defold', vp, { bundle: hooks, settle: 1000 })
  try {
    await M.ctx.addCookies([{ name: 'tm_member', value: member.cookie, domain: 'localhost', path: '/' }])
    M.lines.length = 0
    await M.page.reload({ waitUntil: 'domcontentloaded' })
    await sleep(14000)
    check(Boolean(await waitSince(M, 0, new RegExp(`^TM_WALLET member ${member.id}`), 10000)), `${vp} member: the game is signed in`)
    await openPanel(M)
    let a = adminOf(M)
    check(a && !a.rows.unlock?.disabled && !a.rows.closet?.disabled, `${vp} member: Unlock and Start over are enabled`)
    const before = await api('GET', '/api/wallet')
    let m = M.lines.length
    await press(M, 'unlock')
    const unlocked = await waitSince(M, m, /^TM_HUD admin unlock (\S+)/, 8000)
    const after = await api('GET', '/api/wallet')
    const gained = (after.json?.balance ?? 0) - (before.json?.balance ?? 0)
    check(unlocked?.[1] === 'done' && gained === 1000 && after.json.items.length > before.json.items.length,
      `${vp} member: Unlock everything adds the catalog and 1,000 stamps`, `${unlocked?.[1]} +${gained} stamps, items ${before.json?.items?.length} -> ${after.json?.items?.length}`)
    check(adminOf(M, m)?.note === 'Everything is yours. Find it in Decorate and the wardrobe.', `${vp} member: the done note`, adminOf(M, m)?.note)
    // Start over: the first tap only asks.
    m = M.lines.length
    await press(M, 'closet')
    await sleep(500)
    check(adminOf(M, m)?.rows.closet?.confirming === true && !lastSince(M, m, /^TM_HUD admin closet /), `${vp} member: Start over asks for a second tap`)
    await M.page.screenshot({ path: `${out}/admin-confirm-${vp}-defold.png` })
    m = M.lines.length
    await press(M, 'closet')
    const slug = (await waitSince(M, m, /^TM_HUD admin closet (\S+)/, 8000))?.[1]
    check(slug && slug !== 'nil' && Boolean(await waitSince(M, m, /^TM_ROOM enter personal/, 15000)), `${vp} member: the second tap starts over in the new closet room`, slug)
    await sleep(3000)
    // Turn off: asks, then takes everything back and shows the off state.
    await openPanel(M)
    m = M.lines.length
    await press(M, 'leave')
    await sleep(500)
    a = adminOf(M, m)
    check(a?.rows.leave?.confirming === true && /^Takes back everything unlocked/.test(a.note), `${vp} member: Turn off asks for a second tap`, a?.note)
    const before2 = await api('GET', '/api/wallet')
    m = M.lines.length
    await press(M, 'leave')
    const left = await waitSince(M, m, /^TM_HUD admin leave (\S+)/, 10000)
    const after2 = await api('GET', '/api/wallet')
    check(left && left[1] !== 'error' && (before2.json?.balance ?? 0) - (after2.json?.balance ?? 0) === 1000 && after2.json.items.length < before2.json.items.length,
      `${vp} member: the second tap takes back the unlocks and the stamps`, `${left?.[1]} balance ${before2.json?.balance} -> ${after2.json?.balance}, items ${before2.json?.items?.length} -> ${after2.json?.items?.length}`)
    await waitSince(M, m, /^TM_ROOM enter personal/, 15000)
    await sleep(2500)
    await openPanel(M)
    check(adminOf(M)?.state === 'off' && await M.page.evaluate(() => localStorage.getItem('tm_admin_off')) === '1', `${vp} member: admin mode is off afterwards`)
    m = M.lines.length
    await press(M, 'on')
    await waitSince(M, m, /^TM_HUD admin gamma/, 2000)
    // Open the studio: the same tab goes to /studio, as the web's link does.
    // The URL's commit is the navigation; the web page's own load is not the game's.
    // /studio is its own route (a redirect to /studio/sign-in) and the dev server compiles it on its first
    // hit (11 s here, and it drops it again later): warm it after the member flow and just before the tap,
    // so the wait times the game's navigation, not the compiler's. The 20 s is headroom under the gate's load.
    await fetch(WEB + '/studio').catch(() => {})
    const nav = M.page.waitForURL(/\/studio/, { timeout: 20000, waitUntil: 'commit' }).then(() => true).catch(() => false)
    await press(M, 'studio')
    check(await nav, `${vp} member: Open the studio goes to /studio`, M.page.url())
  } finally { await M.ctx.close() }
}

const browser = await launch()
try {
  await signUp()
  console.log(`throwaway member ${member.id}`)
  for (const vp of SIZES) {
    console.log(`== ${vp}`)
    try { await sizeRun(browser, vp) } catch (e) { check(false, `${vp} ran`, String(e).slice(0, 300)) }
  }
} catch (e) {
  check(false, 'the throwaway member signs up', String(e).slice(0, 300))
} finally {
  if (member) {
    const d = await api('POST', '/api/me/delete', { password: PASSWORD })
    console.log(`throwaway member deleted: ${d.status}`)
  }
  await browser.close()
}
console.log(passed ? `ok: ${checks} checks, screenshots in ${out}` : `FAILED: ${checks} checks`)
if (!passed) process.exit(1)

// H2-31: the API requests the player makes at boot, against the web player's (needs the dev server on
// :3000). Each side opens the hall as a guest with a clean browser at 1920x1080, 375x667 and 390x844,
// and every /api/ request in its first BOOT_MS is listed (method, path, query keys). Checks:
//   - no API request is made more times than the web makes it (the repeated /api/me and the bootstrap);
//   - /api/me and /api/bootstrap are each asked at most once: the web asks none of them (its server puts
//     the member and the doors in the page), the player must ask, once;
//   - the guest board is not asked at boot: the web asks it when the board hangs, and the player now
//     does the same (main/gui/guestboard_pins.gui_script), so it is absent from this window.
// Usage: node scripts/lab-boot-requests.mjs [hooks-bundle] [out-dir]   (ONLY=d1080,ph BOOT_MS=20000)
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const app = fileURLToPath(new URL('..', import.meta.url))
const bundle = process.argv[2] ?? app + 'dist/html5-hooks/TinyMuseums'
const out = process.argv[3] ?? app + 'out/lab-boot-requests'
mkdirSync(out, { recursive: true })
process.env.OUT = out
const { launch, routeDefold, VP, WEB } = await import('./verify-lib.mjs')

let fatal = false
process.on('unhandledRejection', (e) => {
  if (/ECONNRESET|Request context disposed|has been closed/.test(String(e?.message ?? e))) return
  console.error(e); fatal = true
})

const SIZES = process.env.ONLY?.split(',') ?? ['d1080', 'se', 'ph']
const BOOT_MS = Number(process.env.BOOT_MS ?? 20000)
const NAMED = ['GET /api/me', 'GET /api/bootstrap']
let failed = 0, total = 0
const check = (ok, what, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${ok || !detail ? '' : ' — ' + detail}`) }

// "GET /api/hall?after&limit&stable": the query's keys, not its values (a cursor or a time differs).
const key = (method, url) => {
  const u = new URL(url)
  const path = u.pathname.replace(/^\/__defold/, '')
  const keys = [...new Set(u.searchParams.keys())].sort()
  return `${method} ${path}${keys.length ? '?' + keys.join('&') : ''}`
}
const count = (list) => list.reduce((m, k) => { m[k] = (m[k] ?? 0) + 1; return m }, {})
const base = (k) => k.replace(/\?.*$/, '')

const b = await launch()
const record = async (side, vp) => {
  // A guest with a clean browser, every request listed from the first one.
  const ctx = await b.newContext({ ...VP[vp] })
  if (side === 'defold') await routeDefold(ctx, bundle, [])
  const list = []
  let t0 = 0
  ctx.on('request', (r) => {
    const u = r.url()
    if (/\/api\//.test(u) && Date.now() - t0 <= BOOT_MS) list.push(key(r.method(), u))
  })
  const page = await ctx.newPage()
  t0 = Date.now()
  await page.goto(side === 'web' ? WEB + '/museum' : WEB + '/__defold/?tm=1', { waitUntil: 'domcontentloaded', timeout: 120000 })
  await page.waitForTimeout(Math.max(0, BOOT_MS - (Date.now() - t0)))
  await ctx.close()
  return { list }
}

for (const vp of SIZES) {
  const web = await record('web', vp)
  const defold = await record('defold', vp)
  const w = count(web.list), d = count(defold.list)
  const all = [...new Set([...Object.keys(w), ...Object.keys(d)])].sort()
  const rows = all.map((k) => `${String(w[k] ?? 0).padStart(3)} ${String(d[k] ?? 0).padStart(3)}  ${k}`)
  console.log(`\n${vp}  web defold  request   (first ${BOOT_MS / 1000} s)\n` + rows.join('\n'))
  writeFileSync(`${out}/${vp}.txt`, `web:\n${web.list.join('\n')}\n\ndefold:\n${defold.list.join('\n')}\n`)
  // Compared by path: the web's query keys can differ from the player's for the same answer.
  const wb = count(web.list.map(base)), db = count(defold.list.map(base))
  const extra = Object.keys(db).filter((k) => db[k] > (wb[k] ?? 0) && (wb[k] ?? 0) > 0)
  check(extra.length === 0, `${vp} no API request is repeated more often than the web repeats it`,
    extra.map((k) => `${k} web=${wb[k]} defold=${db[k]}`).join('; '))
  // The web's server renders the member and the doors into the page, so it asks none of these at boot;
  // the player has no server page and must ask, but once each, not once per script.
  for (const k of NAMED) {
    const most = Math.max(1, wb[k] ?? 0)
    check((db[k] ?? 0) <= most, `${vp} ${k} is asked at most ${most === 1 ? 'once' : most + ' times'} (web ${wb[k] ?? 0})`, `web=${wb[k] ?? 0} defold=${db[k] ?? 0}`)
  }
  // H2-31: the board is not part of the boot. The web fetches /api/guestboard when the board hangs, and
  // the player now does the same, so no boot window may contain it (lab-hall checks it fills when shown).
  check((db['GET /api/guestboard'] ?? 0) === 0, `${vp} the guest board is not fetched at boot`,
    `defold=${db['GET /api/guestboard'] ?? 0}`)
  // H2-31: the player has no server-rendered page, so the member (/api/me), the live doors
  // (/api/bootstrap) and the live first hall slice (/api/hall) cannot be dropped without losing what
  // the web's page carries in its HTML. They are listed so a reader can tell them from a duplicate.
  const only = Object.keys(db).filter((k) => !(wb[k] > 0))
  if (only.length) console.log(`note ${vp} player-only boot requests (no server page): ${only.join(', ')}`)
}
await b.close()
console.log(`\n${total - failed}/${total} checks passed`)
process.exit(failed || fatal ? 1 : 0)

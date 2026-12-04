// Owner QA: the pond camera and its photo album, driven like a visitor on the release HTML5 bundle served
// by the preview that rewrites Origin/Referer to the web's own (serve-preview.mjs). Taking a photo and
// opening it in the album must make no 4xx request of its own:
//   - POST /api/pond/photos (image/jpeg, Idempotency-Key, the session cookie and X-TM-Member)
//   - GET  /api/pond/photos (the album's listing)
//   - GET  /api/media/members/... (each picture, from this page's own origin so it carries the cookie)
// A guest's pond asks for no album route at all, and the same two routes are asked from the web's own
// origin for comparison: a 4xx the web shares is reported, but only a Defold-only one fails the lab.
//
// Usage: node scripts/lab-qa-camera.mjs [bundle-dir] [port]
//   bundle-dir defaults to dist/html5/TinyMuseums (bash scripts/build.sh html5)
//   the preview is serve-preview.mjs from the parity handoff (TM_PREVIEW overrides); it needs :3000 and
//   :8787 running for the web reference and presence.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const app = fileURLToPath(new URL('..', import.meta.url))
const bundle = process.argv[2] ?? join(app, 'dist/html5/TinyMuseums')
const port = Number(process.argv[3] ?? 8103)
const BASE = `http://localhost:${port}`
const WEB = 'http://localhost:3000'
const PREVIEW = process.env.TM_PREVIEW ?? '/home/shan/tiny-museum/.omc/handoffs/parity-2/run/serve-preview.mjs'
const OUT = join(app, 'out/qa-camera')
mkdirSync(OUT, { recursive: true })
const W = 390, H = 844 // a phone held upright, CSS px; the camera's hits are laid out in these
const PASSWORD = 'qa-camera-lab-password-1'
// The dev member the parity audit made, for when the dev server has had too many lab sign-ups.
const OWNER = '/home/shan/tiny-museum/apps/visitor-defold/out/parity-audit-2/room/members3.json'

let failed = 0, checks = 0
const check = (ok, line) => { checks++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; return ok }
const note = (line) => console.log(`note ${line}`)
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))

// The preview: the bundle at /, everything else proxied to the web dev server with its Origin.
if (!existsSync(join(bundle, 'index.html'))) {
  console.log(`FAIL no bundle at ${bundle}: run bash scripts/build.sh html5`)
  process.exit(1)
}
if (!existsSync(PREVIEW)) {
  console.log(`FAIL no preview server at ${PREVIEW} (set TM_PREVIEW)`)
  process.exit(1)
}
const preview = spawn(process.execPath, [PREVIEW, bundle, String(port)], { stdio: ['ignore', 'pipe', 'pipe'] })
let previewOut = ''
preview.stdout.on('data', (c) => { previewOut += c })
preview.stderr.on('data', (c) => { previewOut += c })
const up = async (ms) => {
  const end = Date.now() + ms
  while (Date.now() < end) {
    try { if ((await fetch(BASE + '/')).ok) return true } catch {}
    await sleep(200)
  }
  return false
}
if (!(await up(15000))) {
  console.log(`FAIL the preview did not start on ${port}: ${previewOut.slice(-300)}`)
  preview.kill('SIGTERM')
  process.exit(1)
}

const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu',
  '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] })

// A context on the preview; `pond` deep-links the page to /museum/pond before the template reads the
// address (a shared link, as a visitor would open it). Photos are taken by tapping the camera's own
// controls in CSS px: the gadget toggle, the camera row, the shutter, Keep in album, the album button.
async function open(pond) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3 })
  await ctx.addInitScript((on) => {
    try {
      if (on) { sessionStorage.setItem('qa-camera-pond', '1'); history.replaceState(null, '', '/museum/pond') }
    } catch {}
  }, pond)
  await ctx.addInitScript(() => {
    try { if (sessionStorage.getItem('qa-camera-pond') === '1') history.replaceState(null, '', '/museum/pond') } catch {}
  })
  const page = await ctx.newPage()
  const P = { ctx, page, api: [], bad: [], failed: [] }
  page.on('response', async (r) => {
    const u = r.url()
    if (!/\/api\//.test(u) && !/\/api\/media\//.test(u)) return
    P.api.push(`${r.request().method()} ${u} ${r.status()}`)
    if (r.status() >= 400) {
      let body = ''
      try { body = (await r.text()).slice(0, 160) } catch {}
      P.bad.push({ method: r.request().method(), url: u, status: r.status(), body })
    }
  })
  page.on('requestfailed', (r) => { if (/\/api\//.test(r.url())) P.failed.push(`${r.method()} ${r.url()} ${r.failure()?.errorText}`) })
  page.on('pageerror', (e) => P.failed.push(String(e)))
  return P
}
const tap = async (page, x, y) => {
  await page.mouse.move(x, y); await page.mouse.down(); await sleep(120); await page.mouse.up(); await sleep(500)
}
const shot = (page, name) => page.screenshot({ path: join(OUT, `${name}.png`) })
const waitApi = async (P, test, ms) => {
  const end = Date.now() + ms
  while (Date.now() < end) { const hit = P.api.find(test); if (hit) return hit; await sleep(150) }
  return null
}
const route = (line, method, path) => line.startsWith(method + ' ') && line.includes(path + ' ')
const cam = (P) => P.api.filter((l) => /\/api\/pond\/photos|\/api\/media\/members\//.test(l))
const cameraBad = (P) => P.bad.filter((b) => /\/api\/pond\/photos|\/api\/media\/members\//.test(b.url))
const cameraFailed = (P) => P.failed.filter((l) => /\/api\/pond\/photos|\/api\/media\/members\//.test(l))

// A throwaway member who owns the camera: the dev server's admin unlock grants the keepsakes.
async function newMember(P) {
  const email = `qa-camera-${Date.now()}-${Math.floor(Math.random() * 1000)}@example.test`
  await P.page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 120000 })
  const got = await P.page.evaluate(async ([email, password]) => {
    const r = await fetch('/api/me/sign-up', { method: 'POST', credentials: 'include',
      headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) })
    const body = await r.json().catch(() => null)
    const id = body && body.id
    let admin = null
    if (id) admin = await fetch('/api/wallet/admin', { method: 'POST', credentials: 'include',
      headers: { 'x-tm-member': id } })
    return { signUp: r.status, admin: admin && admin.status, id }
  }, [email, PASSWORD])
  if (got.signUp === 200 && got.id) return { email, ...got, created: true }
  // The dev server refuses more than 10 sign-ups an hour from one address (a lab run each time): fall
  // back to the dev member the parity audit made, whose cookie is in the out tree.
  if (existsSync(OWNER)) {
    const m = JSON.parse(readFileSync(OWNER, 'utf8')).defold
    await P.ctx.addCookies([{ name: 'tm_member', value: m.cookie, domain: 'localhost', path: '/' }])
    const id = JSON.parse(m.body).id
    return { email: JSON.parse(m.body).email, id, created: false, admin: null, reused: true }
  }
  return { email, ...got, created: true }
}

try {
  // --- Defold, signed in: take a photo and look at it in the album -------------------------------------
  const P = await open(true)
  let member = await newMember(P)
  if (!check((member.signUp === 200 || member.reused) && member.id, `the member signs up, or a dev member is reused (${member.reused ? 'reused' : member.signUp})`)) throw new Error('cannot sign in')
  check(member.admin === 200 || member.reused, `the dev admin unlock grants the keepsakes (${member.admin ?? 'reused member'})`)
  await P.page.evaluate(() => sessionStorage.setItem('qa-camera-pond', '1'))
  P.api.length = 0; P.bad.length = 0; P.failed.length = 0
  // A reload of /museum/pond would ask the preview for that path, which only the web has: open the
  // bundle's own / and let the page write the pond address again.
  await P.page.goto(BASE + '/?qa=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 120000 })
  await sleep(16000)
  const wallet = await P.page.evaluate(async () => (await fetch('/api/wallet')).json())
  const camera = (wallet.items ?? []).includes('keepsake:camera')
  const rows = [['keepsake:mp3-player', 'Ipod'], ['keepsake:camera', 'Digi-Cam'], ['keepsake:camera', 'Photo album']]
    .filter(([need]) => (wallet.items ?? []).includes(need))
  const row = rows.findIndex(([, name]) => name === 'Digi-Cam')
  check(camera && row >= 0, `the member owns the camera (wallet keepsake:camera: ${camera})`)
  check(P.api.some((l) => route(l, 'GET', '/api/me') && l.endsWith(' 200')), 'the pond reads the member from the session cookie (GET /api/me 200)')
  await shot(P.page, '01-pond')

  // The gadget button (bottom left, 52 px) and its menu: the heading and rows of lua/pondphoto.lua.
  await tap(P.page, 16 + 26, H - 16 - 26)
  await sleep(500)
  const mh = 12 + 26 + rows.length * 60 + (rows.length - 1) * 6 + 12
  const menuY = (H - 16 - 52) - 10 - mh
  const rowY = menuY + 12 + 26 + row * 66 + 30
  await shot(P.page, '02-gadgets')
  await tap(P.page, 16 + 12 + 100, rowY)
  await sleep(1200)
  await shot(P.page, '03-viewfinder')

  // Shutter, then Keep in album (the polaroid's right-hand pill), then the viewfinder's album button.
  // A tap can land before the view it wants is up; each step is retried until its request is seen.
  const inset = Math.max(14, 3 * W / 100)
  const shutterY = (H - inset - 18 - 72) + 36
  const paperH = 12 + Math.min(0.78 * W, 560) * 3 / 4 + 8 + 26 + 4 + 6
  const buttonsY = ((H - (paperH + 14 + 44)) / 2) + paperH + 14
  const isUpload = (l) => route(l, 'POST', '/api/pond/photos')
  let upload = null
  for (let attempt = 0; attempt < 3 && !upload; attempt++) {
    if (attempt) { await tap(P.page, 16 + 26, H - 16 - 26); await sleep(500); await tap(P.page, 16 + 12 + 100, rowY); await sleep(1200) }
    await tap(P.page, W / 2, shutterY)
    await sleep(2200)
    upload = await waitApi(P, isUpload, 1500)
  }
  await shot(P.page, '04-polaroid')
  const isKept = (l) => isUpload(l) && l.endsWith(' 201')
  for (let attempt = 0; attempt < 3 && !(upload && isKept(upload)); attempt++) {
    await tap(P.page, W / 2 + 80, buttonsY + 22)
    await sleep(2500)
    upload = P.api.find(isUpload) ?? upload
  }
  await shot(P.page, '05-kept')
  const isListing = (l) => route(l, 'GET', '/api/pond/photos')
  let listing = null
  for (let attempt = 0; attempt < 3 && !listing; attempt++) {
    await tap(P.page, W / 2 + 36 + 28 + 22, (H - inset - 18 - 72) + 14 + 22)
    listing = await waitApi(P, isListing, 4000)
  }
  await waitApi(P, (l) => l.startsWith('GET ') && l.includes('/api/media/members/'), 6000)
  await shot(P.page, '06-album')
  await sleep(500)
  // A late answer (a slow upload) may only have arrived after the last loop looked.
  upload = P.api.find(isUpload) ?? upload
  listing = P.api.find(isListing) ?? listing

  check(upload?.endsWith(' 201'), `taking a photo uploads it (${upload ?? 'no POST /api/pond/photos'})`)
  check(listing?.endsWith(' 200'), `the album lists the photos (${listing ?? 'no GET /api/pond/photos'})`)
  const media = P.api.filter((l) => l.startsWith('GET ') && l.includes('/api/media/members/'))
  check(media.length >= 1 && media.every((l) => l.endsWith(' 200')),
    `the album's pictures load (${media.length} GET /api/media, ${media.filter((l) => l.endsWith(' 200')).length} 200)`)
  check(media.every((l) => l.includes(BASE.replace('http://', ''))),
    `every picture is fetched from this page's own origin (${media[0] ?? 'none'})`)
  const bad = cameraBad(P)
  check(bad.length === 0, `no camera 4xx on Defold (${bad.length}${bad.length ? ': ' + bad.map((b) => `${b.method} ${b.url} ${b.status} ${b.body}`).join(' | ') : ''})`)
  check(cameraFailed(P).length === 0, `no camera request fails on Defold (${cameraFailed(P).join(' | ') || 'none'})`)
  note(`Defold camera requests: ${cam(P).join(' | ') || 'none'}`)

  // The same routes from the web's own origin: a 4xx here is the web's or the dev server's, not Defold's.
  const web = await P.ctx.newPage()
  const webBad = []
  web.on('response', (r) => { if (r.status() >= 400 && /\/api\/(pond\/photos|media\/)/.test(r.url())) webBad.push(`${r.request().method()} ${r.url()} ${r.status()}`) })
  await web.goto(WEB + '/museum/pond', { waitUntil: 'domcontentloaded', timeout: 120000 })
  await sleep(8000)
  const jpeg = [0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]
  const webStatus = await web.evaluate(async ([id, bytes]) => {
    const list = await (await fetch('/api/pond/photos')).json()
    const r = await fetch('/api/pond/photos', { method: 'POST',
      headers: { 'content-type': 'image/jpeg', 'x-tm-member': id }, body: new Uint8Array(bytes) })
    const body = await r.json().catch(() => null)
    return { list: list.photos?.length ?? null, upload: r.status, url: body?.photo?.url ?? null }
  }, [member.id, jpeg])
  check(webStatus.upload === 201, `web: the same upload from the web's own origin is accepted (${webStatus.upload})`)
  if (webStatus.url) {
    // The web's album shows <img src={photo.url}>; in this dev setup that URL names another host
    // (PUBLIC_BASE_URL=192.168.1.66:3000) and the browser has no session cookie for it, so the media
    // route answers 404 (as it did for the Defold page before the fix). The page here is only a stand-in
    // for that <img>: a request from the web origin with no cookie for the picture's host.
    let status = 'unreachable'
    try { status = (await web.request.get(webStatus.url)).status() } catch {}
    note(`web: the same picture URL answers ${status} without that host's cookie; its own album <img> asks it (${webBad.join(' | ') || 'no 4xx seen'})`)
  }
  await web.close()

  // --- Defold, signed out: a guest's pond asks for no album route ---------------------------------------
  const G = await open(true)
  await G.page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 120000 })
  await sleep(15000)
  await shot(G.page, '07-guest-pond')
  // The gadget is not drawn for a guest (Gadgets.tsx / lua/pondphoto.lua), so a tap where it would be
  // must ask nothing: the shutter and the album button too.
  await tap(G.page, 16 + 26, H - 16 - 26)
  await tap(G.page, W / 2, H - 14 - 18 - 36)
  await tap(G.page, W / 2 + 36 + 28 + 22, (H - 14 - 18 - 72) + 36)
  await sleep(2500)
  const guest = cam(G)
  check(guest.length === 0, `a guest's pond asks no member-only photo route (${guest.join(' | ') || 'none'})`)
  check(cameraBad(G).length === 0 && cameraFailed(G).length === 0,
    `no camera 4xx for a guest (${[...cameraBad(G).map((b) => `${b.method} ${b.url} ${b.status}`), ...cameraFailed(G)].join(' | ') || 'none'})`)
  await G.ctx.close()

  // Clean up only the member this lab made; a reused dev member must stay for the next run.
  if (member.created) {
    const gone = await P.page.evaluate(async ([id, password]) => (await fetch('/api/me/delete', { method: 'POST', credentials: 'include',
      headers: { 'content-type': 'application/json', 'x-tm-member': id }, body: JSON.stringify({ password }) })).status, [member.id, PASSWORD])
    note(`throwaway member deleted (${gone})`)
  } else note('reused the dev member (no account to delete)')
  await P.ctx.close()
} catch (e) {
  check(false, `the camera lab ran to the end (${String(e).slice(0, 300)})`)
} finally {
  await browser.close()
  preview.kill('SIGTERM')
}

console.log(failed ? `FAILED: ${checks - failed}/${checks} checks passed` : `ALL OK: ${checks}/${checks} checks passed, screenshots in ${OUT}`)
process.exit(failed ? 1 : 0)

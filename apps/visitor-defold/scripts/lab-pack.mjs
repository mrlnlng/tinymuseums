// Line A's first mounted slice, in headless Chromium against the release bundle (through the repo gate):
//   - a cold deep link /museum/pond downloads packs/manifest.json and packs/pond.zip, verifies, mounts,
//     and only then enters the pond (no Lua/script/GUI-script request at boot or entry);
//   - Back/Forward in the same engine session re-enters the pond with no second pack request or mount
//     (warm cache);
//   - a pack 404 falls back to the hall with Retry; Retry with the server fixed enters the pond;
//   - a digest mismatch and an unreadable zip (mount failure) both fall back to the hall;
//   - Back while the pack is downloading leaves the hall usable; the late download changes nothing.
// The server answers the hall/pond API from this repo's fixtures (no :3000). The pack bytes are the
// bundle's own packs/pond.zip; the failure modes rewrite only what this lab serves.
// Usage: node scripts/lab-pack.mjs [bundle] [out]
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { readFileSync, existsSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { packEntry } from './pack-hash.mjs'
import { bootstrap as hallBootstrap, hallPage } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-pack')
import { mkdirSync } from 'node:fs'
mkdirSync(out, { recursive: true })

const ENGINE = '1.14.1'
const realPack = readFileSync(join(root, 'packs/pond.zip'))
const badPack = realPack.subarray(0, 1000)
const manifestOnDisk = JSON.parse(readFileSync(join(root, 'packs/manifest.json'), 'utf8'))
const normalManifest = Buffer.from(JSON.stringify(manifestOnDisk))
const badManifest = Buffer.from(JSON.stringify({ format: 1, engine: ENGINE, packs: { pond: packEntry('pond', badPack) } }))

const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json',
  '.zip': 'application/zip', '.png': 'image/png', '.ogg': 'audio/ogg', '.css': 'text/css',
}

// mode: normal | pack404 | mismatch | badzip | slow. The manifest and the zip can be controlled apart.
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  const path = decodeURIComponent(url.pathname)
  const mode = server.mode ?? 'normal'
  const json = (status, body, headers = {}) => res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers }).end(JSON.stringify(body))
  server.requests.push(path + (url.search || ''))

  if (path === '/__defold/packs/manifest.json') {
    if (mode === 'manifest404') return res.writeHead(404, { 'cache-control': 'no-store' }).end()
    let body = normalManifest
    if (mode === 'badzip') body = badManifest
    if (mode === 'manifestbad') body = Buffer.from(JSON.stringify({ ...manifestOnDisk, engine: '1.14.0' }))
    return res.writeHead(200, { 'content-type': 'application/json', 'content-length': body.length, 'cache-control': 'no-store' }).end(body)
  }
  if (path === '/__defold/packs/pond.zip') {
    server.packRequests++
    if (mode === 'pack404') { server.pack404 = true; return res.writeHead(404, { 'cache-control': 'no-store' }).end('missing') }
    const body = mode === 'mismatch' || mode === 'badzip' ? badPack : realPack
    const send = () => {
      if (res.writableEnded) return
      res.writeHead(200, { 'content-type': 'application/zip', 'content-length': body.length, 'cache-control': 'no-store' }).end(body)
    }
    if (mode === 'slow') return setTimeout(send, 5000)
    return send()
  }

  if (path.startsWith('/api/')) {
    if (path === '/api/me') return json(200, { member: { id: '11111111-1111-4111-8111-111111111111', email: 'owner@example.test' } })
    if (path === '/api/bootstrap') {
      const base = JSON.parse(hallBootstrap())
      return json(200, url.searchParams.get('pond') ? { ...base, pond: { doors: [] } } : base)
    }
    if (path === '/api/hall') return res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(hallPage(req.url))
    if (path === '/api/me/slots') return json(200, { slots: {} })
    if (path === '/api/wallet') return json(200, { balance: 0, items: [], bait: {}, today: { coin: 0, games: 0, note: 0 } })
    if (path === '/api/pond/state') return json(200, { pearls: 0, catches: [], journal: {}, streak: 0 })
    if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
    if (path === '/api/presence/ticket') return json(404, { error: 'off' })
    return json(404, { error: 'not_found' })
  }

  // The player page at a museum address, with the injected base the same-origin web route uses.
  if (path === '/museum' || path.startsWith('/museum/')) {
    const html = (await readFile(join(root, 'index.html'), 'utf8')).replace('<head>', '<head>\n\t<base href="/__defold/">')
    return res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-cache' }).end(html)
  }

  if (path.startsWith('/__defold/')) {
    const file = join(root, normalize(path.slice('/__defold/'.length)))
    if (!file.startsWith(root) || !existsSync(file)) return res.writeHead(404).end()
    return res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(await readFile(file))
  }
  res.writeHead(404).end()
})
server.requests = []
server.packRequests = 0
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}`

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
})
let checks = 0
const failures = []
const check = (ok, what, detail = '') => {
  checks++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${ok || !detail ? '' : ' — ' + detail}`)
  if (!ok) failures.push(what + (detail ? ' — ' + detail : ''))
}

function session() {
  server.mode = 'normal'
  const run = async (fn) => {
    const logs = []
    const pageLog = []
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })
    const page = await ctx.newPage()
    page.on('console', (m) => { const t = m.text(); pageLog.push(Date.now() + ' ' + t); if (/^TM_/.test(t)) logs.push(t); else if (/error|Error|ERROR|traceback/i.test(t)) console.error('BROWSER', t) })
    try { return await fn(page, ctx, logs, pageLog) } finally { await ctx.close() }
  }
  const wait = async (logs, re, ms = 60000) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      const line = logs.find((l) => re.test(l))
      if (line) return line
      await new Promise((r) => setTimeout(r, 50))
    }
    throw new Error(`timed out waiting for ${re}\nPACK: ${logs.filter((l) => /^TM_PACK/.test(l)).join(' | ')}\n${logs.slice(-30).join('\n')}`)
  }
  const waitCount = async (logs, re, n, ms = 60000) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      if (logs.filter((l) => re.test(l)).length >= n) return
      await new Promise((r) => setTimeout(r, 50))
    }
    throw new Error(`timed out waiting for ${n} x ${re}\nPACK: ${logs.filter((l) => /^TM_PACK/.test(l)).join(' | ')}\n${logs.slice(-30).join('\n')}`)
  }
  return { run, wait, waitCount }
}
const { run, wait, waitCount } = session()

const codeRequest = (p) => /\.(luac|scriptc|gui_scriptc)(\?|$)/.test(p)
const packRequest = (p) => /\/packs\/pond\.zip(\?|$)/.test(p)

// 1. Cold deep link: manifest, pack, digest, mount, then the room. No code is downloaded. Then two
// in-session route changes (pond -> hall -> pond) must reuse the mount and fetch no pack again.
server.mode = 'normal'
server.requests = []
server.packRequests = 0
let coldLogs = []
let warmPackRequests = 0
let warmMounts = 0
await run(async (page, ctx, logs, pageLog) => {
  coldLogs = logs
  await page.goto(`${base}/museum/pond?tm=1`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await wait(logs, /^TM_PACK ready pond$/, 120000)
  await wait(logs, /^TM_PACK mount pond$/, 120000)
  await wait(logs, /^TM_ROOM enter pond /, 120000)
  const before = server.packRequests
  const mountsBefore = logs.filter((l) => /^TM_PACK mount pond$/.test(l)).length
  // A popstate is the way the page hands a new place to the player (a raw pushState is not polled).
  await page.evaluate(() => { history.pushState({}, '', '/museum?tm=1'); window.dispatchEvent(new PopStateEvent('popstate')) })
  await waitCount(logs, /^TM_ROOM enter hall /, 1, 120000)
  await page.evaluate(() => { history.pushState({}, '', '/museum/pond?tm=1'); window.dispatchEvent(new PopStateEvent('popstate')) })
  await waitCount(logs, /^TM_ROOM enter pond /, 2, 120000)
  await page.waitForTimeout(800)
  warmPackRequests = server.packRequests - before
  warmMounts = logs.filter((l) => /^TM_PACK mount pond$/.test(l)).length - mountsBefore
})
check(server.requests.some((p) => p.startsWith('/__defold/packs/manifest.json')), 'cold deep link fetches packs/manifest.json')
check(server.packRequests >= 1, 'cold deep link downloads packs/pond.zip', `requests=${server.packRequests}`)
check(coldLogs.some((l) => /^TM_PACK digest pond /.test(l)), 'cold deep link verifies the digest')
check(coldLogs.some((l) => /^TM_PACK mount pond$/.test(l)), 'cold deep link mounts the pack')
check(coldLogs.some((l) => /^TM_ROOM enter pond /.test(l)), 'cold deep link enters the pond after the mount')
check(server.requests.filter(codeRequest).length === 0, 'cold boot downloads no .luac/.scriptc/.gui_scriptc', server.requests.filter(codeRequest).join(', '))
check(warmPackRequests === 0, 'warm re-entry downloads no pack again', `pack requests=${warmPackRequests}`)
check(warmMounts === 0, 'warm re-entry does not mount again', `mounts=${warmMounts}`)
const coldList = [...server.requests]

// 3. Pack 404: fall back to the hall, show Retry, then Retry with the server fixed enters the pond.
await run(async (page, ctx, logs, pageLog) => {
  server.mode = 'pack404'
  server.requests = []
  server.packRequests = 0
  server.pack404 = false
  await page.goto(`${base}/museum/pond?tm=1`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  // The HTML5 HTTP client reports a non-2xx answer as a network error (no status reaches Lua), but it
  // still stops at once; the server side is what proves the 404 was the cause.
  await wait(logs, /^TM_PACK fail pond /, 120000)
  await wait(logs, /^TM_ROOM enter hall /, 120000)
  check(server.pack404 && server.packRequests === 1, 'pack 404 reaches the server and fails the download', `pack404=${server.pack404} requests=${server.packRequests}`)
  check(await page.locator('#tm-pack').count() === 1, 'pack 404 shows the overlay')
  check(await page.getByRole('button', { name: 'Retry' }).count() === 1, 'pack 404 offers Retry')
  server.mode = 'normal'
  server.packRequests = 0
  await page.getByRole('button', { name: 'Retry' }).click()
  await wait(logs, /^TM_PACK ready pond$/, 120000)
  await wait(logs, /^TM_ROOM enter pond /, 120000)
  check(server.packRequests === 1, 'Retry downloads the pack once', `requests=${server.packRequests} paths=${server.requests.filter((p) => /pond\.zip/.test(p)).join(',')} pack=${logs.filter((l) => /^TM_PACK/.test(l)).join(' | ')}`)
})

// 4. Digest mismatch: the pack arrives but does not match the manifest; the hall stays usable.
await run(async (page, ctx, logs, pageLog) => {
  server.mode = 'mismatch'
  server.packRequests = 0
  await page.goto(`${base}/museum/pond?tm=1`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await wait(logs, /^TM_PACK fail pond digest mismatch/, 120000)
  await wait(logs, /^TM_ROOM enter hall /, 120000)
  check(!logs.some((l) => /^TM_PACK mount pond$/.test(l)), 'digest mismatch never mounts', logs.filter((l) => /^TM_PACK/.test(l)).join(' | '))
  check(await page.locator('#tm-pack').count() === 1, 'digest mismatch shows the overlay')
})

// 5. Mount failure: the bytes and digest agree, but the zip is not a resource pack.
await run(async (page, ctx, logs, pageLog) => {
  server.mode = 'badzip'
  server.packRequests = 0
  await page.goto(`${base}/museum/pond?tm=1`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await wait(logs, /^TM_PACK fail pond mount failed/, 120000)
  await wait(logs, /^TM_ROOM enter hall /, 120000)
  check(!logs.some((l) => /^TM_PACK mount pond$/.test(l)), 'unreadable zip is not mounted', logs.filter((l) => /^TM_PACK/.test(l)).join(' | '))
})

// 6. Back while the pack is still downloading. Start in the hall (so Back has an entry), hand the
// player the pond address, then go Back: the hall stays and the late answer changes nothing.
await run(async (page, ctx, logs, pageLog) => {
  server.mode = 'normal'
  await page.goto(`${base}/museum?tm=1`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await wait(logs, /^TM_ROOM enter hall /, 120000)
  server.mode = 'slow'
  server.packRequests = 0
  await page.evaluate(() => { history.pushState({}, '', '/museum/pond?tm=1'); window.dispatchEvent(new PopStateEvent('popstate')) })
  await wait(logs, /^TM_PACK download pond /, 120000)
  // history.back() returns at once; page.goBack() waits on the renderer, which is busy writing the
  // 14 MB body, so it would not test input arriving during the download.
  await page.evaluate(() => history.back())
  await waitCount(logs, /^TM_ROOM enter hall /, 2, 120000)
  await page.waitForTimeout(6000)
  check(!logs.some((l) => /^TM_ROOM enter pond /.test(l)), 'Back while downloading never enters the pond', logs.filter((l) => /^TM_PACK|TM_ROOM enter/.test(l)).join(' | '))
  check(await page.locator('#tm-pack').count() === 0, 'Back hides the pack overlay')
})

// 7. Manifest marker mismatch (engine): a pack for another engine is refused before download.
await run(async (page, ctx, logs, pageLog) => {
  server.mode = 'manifestbad'
  server.packRequests = 0
  await page.goto(`${base}/museum/pond?tm=1`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await wait(logs, /^TM_PACK fail pond manifest/, 120000)
  await wait(logs, /^TM_ROOM enter hall /, 120000)
  check(server.packRequests === 0, 'an incompatible manifest never downloads the pack')
})

await browser.close()
server.close()
console.log(`\ncold request list:\n${coldList.join('\n')}`)
console.log(`\n${checks - failures.length}/${checks} checks passed`)
process.exit(failures.length ? 1 : 0)

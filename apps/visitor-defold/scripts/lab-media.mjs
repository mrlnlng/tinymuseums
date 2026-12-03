// Cross-origin painting media: the API names its images on its own host
// (http://192.168.1.66:3000/api/media/...), but the page is served here from 127.0.0.1:8097. The game
// must rewrite those /api/media/ URLs onto its own site base before fetching them; the page then proxies
// the path to the dev server on :3000. 25 s at 1080p: no /api/media/ request may fail and at least one
// image must load.
// Usage: node scripts/lab-media.mjs [bundle-dir]
import { createServer, request as httpRequest } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5/TinyMuseums')
const PORT = 8097
const WEB = 'http://127.0.0.1:3000'
const SITE = `http://127.0.0.1:${PORT}`
const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.ogg': 'audio/ogg',
}

// Everything the bundle owns is served from dist/html5/TinyMuseums; everything else (the API and its
// /api/media/ images) is proxied to the dev server, exactly as the missing serve-wt.mjs did.
function proxy(req, res) {
  const target = new URL(req.url, WEB)
  const up = httpRequest(target, { method: req.method, headers: { ...req.headers, host: target.host } }, (r) => {
    res.writeHead(r.statusCode ?? 502, r.headers)
    r.pipe(res)
  })
  up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end() })
  req.pipe(up)
}

const server = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(u.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  try {
    const data = await readFile(join(root, path))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'content-length': data.length })
    return res.end(data)
  } catch { proxy(req, res) }
})
await new Promise((ok, fail) => {
  server.once('error', fail)
  server.listen(PORT, '127.0.0.1', ok)
})
console.log(`ok   bundle ${root} on ${SITE}, proxy ${WEB}`)

const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })
const media = new Map()
const failed = []
const bad = []
const isMedia = (url) => {
  try { return new URL(url).pathname.startsWith('/api/media/') } catch { return false }
}
page.on('request', (r) => {
  if (isMedia(r.url())) media.set(r, { url: r.url(), status: null })
})
page.on('response', (r) => {
  const e = media.get(r.request())
  if (!e) return
  e.status = r.status()
  if (e.status >= 400) bad.push(`${e.status} ${e.url}`)
})
page.on('requestfailed', (r) => {
  if (!isMedia(r.url())) return
  const e = media.get(r)
  const why = r.failure()?.errorText ?? 'failed'
  failed.push(`${why} ${e?.url ?? r.url()}`)
})

let passed = true
const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); passed = ok && passed }

try {
  await page.goto(`${SITE}/`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForTimeout(25000)
} catch (e) {
  check(false, `page opened: ${e}`)
}

const requests = [...media.values()]
const loaded = requests.filter((e) => e.status === 200)
const offsite = requests.filter((e) => { try { return new URL(e.url).origin !== SITE } catch { return true } })
check(requests.length > 0, `${requests.length} /api/media/ requests`)
check(failed.length === 0, `no /api/media/ request failed${failed.length ? `: ${failed.join('; ')}` : ''}`)
check(bad.length === 0, `no /api/media/ status >= 400${bad.length ? `: ${bad.join('; ')}` : ''}`)
check(loaded.length > 0, `${loaded.length} /api/media/ images loaded`)
check(offsite.length === 0, `all /api/media/ requests went to the game's site ${SITE}${offsite.length ? `: ${offsite.map((e) => e.url).join('; ')}` : ''}`)

await browser.close()
server.close()
console.log(`ALL ${passed ? 'ok' : 'FAIL'}`)
process.exitCode = passed ? 0 : 1

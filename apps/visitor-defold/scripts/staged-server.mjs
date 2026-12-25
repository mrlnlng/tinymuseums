// A staged bundle (scripts/stage-amplify-web.mjs) at the site's own addresses with the hosting's cache rules
// (customHttp.yml, and five seconds for the rest), for the labs. The API is the dev server's on :3000, reads only.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { brotliCompressSync, constants } from 'node:zlib'

const API = 'http://localhost:3000'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png',
  '.webp': 'image/webp', '.ogg': 'audio/ogg', '.svg': 'image/svg+xml', '.otf': 'font/otf', '.woff2': 'font/woff2' }

const packed = new Map()
const brotli = (key, data) => packed.get(key) ?? packed.set(key, brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } })).get(key)

/** Serves `live`. rule(path) may answer { status } or { wait: ms } for a file; api(path, request) [status, body] for a call. */
export async function serve(live) {
  const state = { rule: null, api: null, requests: [] }
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x'), path = decodeURIComponent(url.pathname)
    const send = (data, headers) => {
      const etag = `"${createHash('md5').update(data).digest('hex')}"`
      if (req.headers['if-none-match']?.replace(/^W\//, '') === etag) return res.writeHead(304, { etag, 'cache-control': headers['cache-control'] }).end()
      if (/javascript|json|svg/.test(headers['content-type'])) { data = brotli(etag, data); headers['content-encoding'] = 'br' }
      res.writeHead(200, { etag, ...headers, 'content-length': data.length }).end(data)
    }
    if (path === '/' || path.startsWith('/museum')) {
      const page = readFileSync(join(live, 'index.html'), 'utf8').replace('<head>', '<head>\n\t<base href="/__defold/">')
      return send(Buffer.from(page), { 'content-type': 'text/html', 'cache-control': 'no-cache' })
    }
    const api = path.match(/^(?:\/__defold)?(\/api\/.*)/)
    if (api) {
      const own = await state.api?.(api[1], req)
      if (own) return res.writeHead(own[0], { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(own[1]))
      if (req.method !== 'GET') return res.writeHead(204).end()
      const answer = await fetch(API + api[1] + url.search).catch(() => null)
      if (!answer) return res.writeHead(502).end()
      const body = Buffer.from(await answer.arrayBuffer())
      return res.writeHead(answer.status, { 'content-type': answer.headers.get('content-type') ?? '', 'cache-control': answer.headers.get('cache-control') ?? 'no-store' }).end(body)
    }
    state.requests.push(path)
    const rule = state.rule?.(path)
    if (rule?.wait) await new Promise((ok) => setTimeout(ok, rule.wait))
    if (rule?.status) return res.writeHead(rule.status, { 'cache-control': 'no-store' }).end()
    const file = join(live, normalize(path.replace(/^\/__defold\//, '')))
    if (!file.startsWith(live) || !existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end()
    send(readFileSync(file), { 'content-type': types[extname(file)] ?? 'application/octet-stream',
      'cache-control': path.includes('/immutable/raw/') ? 'public, max-age=31536000, immutable' : /manifest\.json$/.test(path) ? 'no-cache' : 'max-age=5' })
  })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  return Object.assign(state, { base: `http://127.0.0.1:${server.address().port}`, use: (bundle) => { live = bundle }, close: () => server.close() })
}

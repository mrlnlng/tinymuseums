// The hall the art card, art note, auction and paint labs serve: a built bundle, the fixture hall and its pieces.
import { createServer } from 'node:http'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { artistPieces, bootstrap, guestNotes, hallPage } from './fixture-hall.mjs'
import { bundleTypes, json as sendJson, listen, requestPath, serveBundleFile } from './lib/pond-server.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const types = { ...bundleTypes, '.svg': 'image/svg+xml' }
const pieceDirs = [join(app, 'out/fixture-media/pieces'), join(app, 'assets/pieces')]
export const pieceMap = Object.fromEntries(pieceDirs.flatMap((d) => (existsSync(d) ? readdirSync(d) : []).map((f) => [`/pieces/${f}`, join(d, f)])))

// The fixture's doors, the pond door kept by a guide and named, so the guide and the plaque show.
export const doors = JSON.parse(bootstrap()).doors.map((d) => (d.to === 'pond'
  ? { ...d, label: 'The pond', guide: { npc: 'percy', lines: ['The pond is just through here.', 'Mind the frogs!'] } }
  : d))

// `routes` is the lab's own answers, asked first; a request it leaves unanswered gets the hall's.
export async function startHallServer(root, routes = () => {}) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x')
    const path = requestPath(url)
    const json = (status, body) => sendJson(res, status, body)
    const jsonText = (body, missing) => (body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(missing).end())
    const read = async () => { let b = ''; for await (const c of req) b += c; try { return JSON.parse(b) } catch { return null } }
    await routes({ req, res, url, path, json, read })
    if (res.headersSent) return
    if (path === '/api/bootstrap') return json(200, { v: 1, doors })
    if (path === '/api/me') return json(200, { member: null })
    if (path === '/api/guestboard') return json(200, guestNotes())
    if (path === '/api/visit' || path === '/api/events') { await read(); return res.writeHead(204).end() }
    if (path === '/api/presence/ticket') return json(404, { error: 'off' })
    if (path === '/api/wallet/claim') { await read(); return res.writeHead(401).end() }
    if (path === '/api/hall') return jsonText(hallPage(req.url), 400)
    const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
    if (artist) return jsonText(artistPieces(artist[1]), 404)
    return serveBundleFile(res, path.startsWith('/pieces/') ? pieceMap[path] : join(root, path), path, types)
  })
  await listen(server)
  return server
}

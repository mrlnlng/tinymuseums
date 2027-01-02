import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { bootstrap, hallPage, pieceFile } from '../fixture-hall.mjs'
import { FIX } from '../pond-fixture.mjs'

export const bundleTypes = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }
export const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))

export function requestPath(url) {
  const path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  return path.endsWith('/') ? path + 'index.html' : path
}

export async function serveBundleFile(res, file, path, types = bundleTypes, headers) {
  try {
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', ...headers }).end(body)
  } catch {
    res.writeHead(404).end()
  }
}

export function listen(server) {
  return new Promise((ok) => server.listen(0, '127.0.0.1', ok))
}

export function pondBrowserArgs(gpu) {
  return gpu
    ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit']
    : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
}

// The panel pass switches from the fishing fixture to the web shots' data.
export const newFix = () => ({ state: FIX.state(), bounties: FIX.bounties(), wallet: 5, recent: true })

// Each lab has one member and one live ticket at a time.
export async function startPondServer(root) {
  const fixture = {
    member: null, hasCamera: false, hasIpod: false, fix: null,
    reelCatch: { species: 'crab', tier: 'uncommon', variant: 'shiny' },
    kept: 0, pondCalls: [], photos: [], photoPosts: [],
  }
  const { pondCalls, photos, photoPosts } = fixture
  let ticket = null, castAt = 0
  const pondState = () => ({ stamps: 40 + fixture.kept, bait: { worm: 0 }, streak: 0, chain: { level: 0, pot: 0 }, lucky: 0, pity: 0, wageredToday: 0,
    moon: 'other', ownsNet: false, odds: { tiers: {}, payouts: {} } })

  async function fixPond(req, res, path, query, body) {
    const { fix: f, member } = fixture
    if (path === '/api/pond/special') return json(res, 200, FIX.special)
    if (path === '/api/pond/feed') return json(res, 200, FIX.feed(f.recent))
    if (path === '/api/pond/leaderboard') return json(res, 200, FIX.leaderboard(query.get('board'), query.get('period'), member))
    if (!member || req.headers['x-tm-member'] !== member) return json(res, 401, { error: 'signed_out' })
    if (path === '/api/pond/state') return json(res, 200, query.get('bait') && query.get('bait') !== 'worm' ? { ...f.state, odds: { ...f.state.odds, tiers: { common: 0.5, uncommon: 0.34, rare: 0.11, legendary: 0.05 } } } : f.state)
    if (path === '/api/pond/bounties' && req.method === 'GET') return json(res, 200, f.bounties)
    if (path === '/api/pond/bounties/claim') {
      const b = f.bounties.bounties.find((x) => x.id === body?.id)
      if (!b || !b.done) return json(res, 400, { error: 'not_done' })
      if (b.claimed) return json(res, 409, { error: 'already_claimed' })
      const next = FIX.claim(f.bounties, f.state)
      f.bounties = next.bounties; f.state = next.state
      return json(res, 200, next)
    }
    if (path === '/api/pond/dex') return json(res, 200, FIX.dex)
    if (path === '/api/pond/bait') {
      const price = { shrimp: 2, berry: 2, cupcake: 4 }[body?.bait], pack = body?.bait === 'cupcake' ? 3 : 5
      if (!price) return json(res, 400, { error: 'invalid' })
      if (f.state.stamps < price) return json(res, 402, { error: 'insufficient' })
      f.state = { ...f.state, stamps: f.state.stamps - price, bait: { ...f.state.bait, [body.bait]: (f.state.bait[body.bait] ?? 0) + pack } }
      return json(res, 200, { state: f.state })
    }
    if (path === '/api/pond/net') {
      if (f.state.ownsNet) return json(res, 409, { error: 'owned' })
      if (f.state.stamps < 10) return json(res, 402, { error: 'insufficient' })
      f.state = { ...f.state, stamps: f.state.stamps - 10, ownsNet: true }
      return json(res, 200, { state: f.state })
    }
    return json(res, 404, { error: 'not_found' })
  }
  async function pond(req, res, path) {
    const chunks = []
    for await (const c of req) chunks.push(c)
    const body = chunks.length && /json/.test(req.headers['content-type'] ?? '') ? JSON.parse(Buffer.concat(chunks).toString() || 'null') : null
    pondCalls.push(`${req.method} ${path}`)
    const { fix, member } = fixture
    if (fix) return fixPond(req, res, path, new URL(req.url, 'http://x').searchParams, body)
    if (!member || req.headers['x-tm-member'] !== member) return json(res, 401, { error: 'signed_out' })
    if (path === '/api/pond/state') return json(res, 200, pondState())
    if (path === '/api/pond/photos' && req.method === 'GET') return json(res, 200, { photos: photos.map(({ id, url, at }) => ({ id, url, at })) })
    const del = req.method === 'DELETE' && path.match(/^\/api\/pond\/photos\/([^/]+)$/)
    if (del) {
      const i = photos.findIndex((p) => p.id === del[1])
      if (i < 0) return json(res, 404, { error: 'not_found' })
      photos.splice(i, 1)
      return json(res, 200, { ok: true })
    }
    if (path === '/api/pond/photos' && req.method === 'POST') {
      const key = req.headers['idempotency-key']
      const jpeg = Buffer.concat(chunks)
      photoPosts.push({ key, type: req.headers['content-type'], bytes: jpeg.length, jpeg: jpeg[0] === 0xff && jpeg[1] === 0xd8 && jpeg[2] === 0xff })
      if (!/^[A-Za-z0-9_-]{16,64}$/.test(key ?? '')) return json(res, 400, { error: 'invalid' })
      const earlier = photos.find((p) => p.key === key)
      if (earlier) return json(res, 200, { photo: { id: earlier.id, url: earlier.url, at: earlier.at } })
      const id = `p-${photos.length + 1}`
      photos.unshift({ id, key, url: `http://127.0.0.1:${server.address().port}/api/media/${id}`, at: '2026-11-29T09:00:00.000Z', body: jpeg })
      // The first save's answer is lost on the way back, as a dropped connection would lose it.
      if (photos.length === 1 && photoPosts.length === 1) return res.writeHead(502).end()
      return json(res, 201, { photo: { id, url: photos[0].url, at: photos[0].at } })
    }
    if (path === '/api/pond/cast' && req.method === 'POST') {
      ticket = `t-${Date.now()}`; castAt = Date.now()
      return json(res, 200, { ticket, shadow: 'small', nibbles: 1, fight: 0, treasure: false, wager: null, state: pondState() })
    }
    if (path === '/api/pond/reel' && req.method === 'POST') {
      if (!body || body.ticket !== ticket) return json(res, 400, { error: 'used_ticket' })
      if (Date.now() - castAt < 1900) return json(res, 400, { error: 'too_soon' })
      ticket = null
      if (!body.landed) return json(res, 200, { lost: true, state: pondState() })
      const kept = ++fixture.kept
      const { species, tier, variant } = fixture.reelCatch
      return json(res, 200, { catch: { id: `c-${kept}`, species, tier, variant, sizeCm: 9.4, trophy: false, stamps: 1,
        breakdown: { base: 6, size: 1.1, variant: 1, streak: 1 }, isNewSpecies: true, isNewVariant: true, personalBest: true },
        treasure: null, wagerWon: null, chainPaid: null, trophyCollected: false, state: pondState() })
    }
    return json(res, 404, { error: 'not_found' })
  }
  const server = createServer(async (req, res) => {
    const path = requestPath(new URL(req.url, 'http://x'))
    const { member, fix, hasCamera, hasIpod } = fixture
    // The pond's own doors (?pond=1): one placed from the studio, through to the atelier.
    if (path === '/api/bootstrap' && req.url.includes('pond=1')) {
      return json(res, 200, { ...JSON.parse(bootstrap()), pond: { doors: [{ id: 'hall', x: -5.6, to: 'hall', style: 'forest', scale: 1 },
        { id: 'pond-atelier', x: -3.4, to: 'atelier', style: 'gallery', scale: 1, width: 1.12, height: 1.6, under: false }] } })
    }
    if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
    if (path === '/api/hall') return res.writeHead(200, { 'content-type': 'application/json' }).end(hallPage(req.url))
    if (path === '/api/me') return json(res, 200, { member: member ? { id: member } : null })
    if (path === '/api/events') return res.writeHead(204).end()
    if (path === '/api/wallet') return member ? json(res, 200, { balance: fix ? fix.wallet : 5, items: [...(hasCamera ? ['keepsake:camera'] : []), ...(hasIpod ? ['keepsake:mp3-player'] : [])], bait: {}, today: {} }) : json(res, 401, { error: 'signed_out' })
    const media = path.match(/^\/api\/media\/(p-\d+)$/)
    if (media) {
      const p = photos.find((x) => x.id === media[1])
      return p ? res.writeHead(200, { 'content-type': 'image/jpeg' }).end(p.body) : res.writeHead(404).end()
    }
    if (path.startsWith('/api/pond/')) return pond(req, res, path)
    if (path.startsWith('/api/')) return res.writeHead(404).end()
    if (path.startsWith('/pieces/')) {
      const file = pieceFile(path)
      if (!file) return res.writeHead(404).end()
      return res.writeHead(200, { 'content-type': 'image/png' }).end(await readFile(file))
    }
    return serveBundleFile(res, join(root, path), path)
  })

  await listen(server)
  return { server, fixture }
}

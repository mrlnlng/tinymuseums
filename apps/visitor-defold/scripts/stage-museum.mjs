// Local set for filming the museum. Run from the repo root with
// node apps/visitor-defold/scripts/stage-museum.mjs [port] [test-hooks bundle]
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { readFile, stat } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { artistPieces, bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'
import { FIX } from './pond-fixture.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const bundle = resolve(process.argv[3] ?? resolve(app, 'dist/html5-hooks/TinyMuseums'))
const port = Number(process.argv[2] ?? 4399)
const host = '127.0.0.1'
const stagedUrl = `http://${host}:${port}`
const require = createRequire(import.meta.url)
const { WebSocketServer } = createRequire(require.resolve('wrangler/package.json'))('ws')

const scenes = {
  hall: {
    actors: [['Mira', 'cat'], ['Pip', 'otter']],
    dialogue: ['Come see this one!', 'I love those colors.', 'Let’s see what’s around the corner.', 'I’ll bring my tea.'],
  },
  atelier: {
    actors: [['Juno', 'otter', 'blue-floral'], ['Clover', 'cat', null, 'bow-purple']],
    dialogue: ['Try the blue one!', 'It would look cute with that bow.', 'One more look in the mirror.', 'Meet you at the pond?'],
  },
  pond: {
    actors: [['Fern', 'cat'], ['Otis', 'otter']],
    dialogue: ['Any luck yet?', 'I think I saw something move!', 'Try by the lily pads.', 'Good spot. I’ll wait here.'],
  },
}

const controls = `<script>
  sessionStorage.setItem('tiny-museum:peanut-welcome', '1')
  sessionStorage.setItem('tiny-museum:swipe-hint', '1')
  addEventListener('keydown', (event) => {
    if (!event.shiftKey || event.repeat || /^(INPUT|TEXTAREA)$/.test(event.target?.tagName)) return
    const rooms = { Digit1: 'hall', Digit2: 'atelier', Digit3: 'pond' }
    const room = rooms[event.code]
    if (!room && event.code !== 'Digit0') return
    event.preventDefault()
    if (room) {
      const path = room === 'hall' ? '/museum' : '/museum/' + room
      if (location.pathname.replace(/\\/$/, '') !== path) location.assign(path + '?tm=1&nodebug=1')
      else if (room === 'hall') window.__tmHook = 'goto:9.4'
    } else {
      fetch('/__stage/take', { method: 'POST' })
    }
  })
</script>`

const mime = {
  '.css': 'text/css', '.html': 'text/html', '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg',
  '.js': 'text/javascript', '.json': 'application/json', '.ogg': 'audio/ogg',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm',
  '.webp': 'image/webp', '.woff2': 'font/woff2', '.zip': 'application/zip',
}
const demoMember = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'filming@example.test',
  emailVerified: true,
}
const slots = {}
let kept = 0
const tickets = new Set()
const pondState = () => FIX.state({ stamps: 30 + 3 * kept, bait: { worm: 12, shrimp: 3, berry: 0, cupcake: 1 } })
let take = 0
const readJson = async (request) => {
  let body = ''
  for await (const chunk of request) {
    body += chunk
    if (body.length > 65536) throw new Error('Request body too large')
  }
  return JSON.parse(body || '{}')
}

const index = (await readFile(resolve(bundle, 'index.html'), 'utf8')).replace('<head>', '<head><base href="/">').replace('</head>', controls + '</head>')

async function handle(request, response) {
  const url = new URL(request.url, stagedUrl)
  const path = decodeURIComponent(url.pathname)
  const json = (value, status = 200) => response.writeHead(status, { 'content-type': mime['.json'] }).end(JSON.stringify(value))
  const empty = () => response.writeHead(204).end()
  switch (path) {
    case '/':
      return response.writeHead(302, { location: '/museum?tm=1&nodebug=1' }).end()
    case '/__stage/take':
      if (request.method !== 'POST') return response.writeHead(405).end()
      take += 1
      return empty()
    case '/api/bootstrap':
      return response.writeHead(200, { 'content-type': mime['.json'] }).end(bootstrap())
    case '/api/hall': {
      const data = hallPage(url)
      return data ? response.writeHead(200, { 'content-type': mime['.json'] }).end(data) : json({ error: 'bad_request' }, 400)
    }
    case '/api/me': return json({ member: demoMember })
    case '/api/me/slots': return json({ slots })
    case '/api/me/name': return json({ name: 'Filming' })
    case '/api/events':
    case '/api/visit': return empty()
    case '/api/rooms/hall': return json({ slug: 'hall', kind: 'hall', published: [], canEdit: false, open: true })
    case '/api/guestboard': return json({ notes: [], pins: [], nextCursor: null })
    case '/api/wallet': return json({ is_member: true, balance: 30, items: [], bait: pondState().bait, today: { coin: 0, games: 0, note: 0 } })
    case '/api/atelier':
    case '/api/atelier/keeps': return json({ stamps: [], kept: 0, purse: 0 })
    case '/api/presence/ticket': return json({ ticket: 'local-filming', exp: Date.now() + 3600000, url: stagedUrl })
    case '/api/pond/state': return json(pondState())
    case '/api/pond/special': return json(FIX.special)
    case '/api/pond/bounties': return json(FIX.bounties())
    case '/api/pond/dex': return json(FIX.dex)
    case '/api/pond/feed': return json([])
    case '/api/pond/photos': return json({ photos: [], nextCursor: null })
    case '/api/pond/cast': {
      const ticket = randomUUID()
      tickets.add(ticket)
      return json({ ticket, shadow: 'small', nibbles: 1, fight: 0, treasure: false, wager: null, state: pondState() })
    }
    case '/api/pond/reel': {
      const result = await readJson(request)
      if (!tickets.delete(result.ticket)) return json({ error: 'used_ticket' }, 400)
      if (!result.landed) return json({ lost: true, state: pondState() })
      kept += 1
      return json({
        catch: {
          id: `catch-${kept}`, species: 'crab', tier: 'uncommon', variant: 'shiny',
          sizeCm: 14.2, trophy: false, stamps: 3, breakdown: { base: 3 },
          isNewSpecies: kept === 1, isNewVariant: kept === 1, personalBest: kept === 1,
        },
        treasure: null, trophyCollected: false, state: pondState(),
      })
    }
  }

  if (/^\/museum(?:\/.*)?$/.test(path)) {
    return response.writeHead(200, { 'content-type': mime['.html'] }).end(index)
  }
  const slot = path.match(/^\/api\/me\/slots\/([a-z-]+)$/)
  if (slot) {
    const [, name] = slot
    if (request.method === 'PUT') {
      const { version, doc } = await readJson(request)
      slots[name] = { version, doc }
    }
    return json({ slots: { [name]: slots[name] ?? null } })
  }
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  if (artist) {
    const data = artistPieces(artist[1])
    if (data) return response.writeHead(200, { 'content-type': mime['.json'] }).end(data)
  }
  if (path.startsWith('/api/')) return json({ error: 'not_found' }, 404)

  const roots = [bundle, resolve(app, '../web/public')]
  const candidates = roots.map((root) => ({ root, file: resolve(root, '.' + path) }))
  for (const { root, file } of candidates) {
    if (!file.startsWith(root + sep)) continue
    if (await stat(file).then((entry) => entry.isFile(), () => false)) {
      return response.writeHead(200, { 'content-type': mime[extname(file)] ?? 'application/octet-stream' }).end(await readFile(file))
    }
  }
  const artwork = path.startsWith('/pieces/') && pieceFile(path)
  if (artwork) return response.writeHead(200, { 'content-type': mime['.png'] }).end(await readFile(artwork))
  return response.writeHead(404).end()
}

const server = createServer((request, response) => {
  handle(request, response).catch((error) => {
    console.error(error.message)
    if (!response.headersSent) response.writeHead(400)
    response.end()
  })
})

const cast = new WebSocketServer({ noServer: true, maxPayload: 4096 })
server.on('upgrade', (request, socket, head) => {
  const room = (request.url ?? '').match(/^\/room\/(hall-e\d+|atelier|pond)-s\d+$/)?.[1]
  if (!room || request.headers.origin !== stagedUrl) return socket.destroy()
  cast.handleUpgrade(request, socket, head, (client) => perform(client, room.startsWith('hall') ? 'hall' : room))
})

const player = 'filming-player'
const maxSpeed = 1.15
function perform(socket, room) {
  const scene = scenes[room]
  const send = (message) => { if (socket.readyState === 1) socket.send(JSON.stringify(message)) }
  const actors = scene.actors.map(([name, kind, costume = null, bow = null], index) => ({ name, kind, costume, bow, pid: `filming-actor-${index}`, x: null, facing: 1 }))
  let position = null
  let lastTick = Date.now()
  let started = lastTick
  let line = 0
  let nextLine = started + 2600

  let currentTake = take

  socket.on('message', (raw) => {
    let message
    try { message = JSON.parse(String(raw)) } catch { return }
    switch (message.t) {
      case 'hello':
        send({ t: 'welcome', pid: player, peers: [], holds: {} })
        break
      case 'state':
        if (Number.isFinite(message.x)) {
          if (position === null) {
            started = Date.now()
            nextLine = started + 2600
          }
          position = message.x
        }
        break
      case 'claim':
      case 'release':
        send({ t: 'held', item: message.item, pid: message.t === 'claim' ? player : null })
        break
    }
  })

  const interval = setInterval(() => {
    const now = Date.now()
    const dt = Math.min((now - lastTick) / 1000, 0.3)
    lastTick = now
    if (position === null || dt <= 0) return
    if (currentTake !== take) {
      currentTake = take
      started = now
      nextLine = now + 700
      line = 0
    }
    for (const [index, actor] of actors.entries()) {
      const side = index === 0 ? 1 : -1
      const phase = ((now - started) / 1000 + index * 2.5) % 10
      const stroll = phase < 2.8 ? 1 - phase / 2.8 : Math.max(0, phase - 6) / 4
      const spread = room === 'pond' ? 1.55 : 1.4
      const target = position + side * (spread + 0.75 * stroll)
      actor.x ??= target + side * 0.45
      const step = Math.sign(target - actor.x) * Math.min(Math.abs(target - actor.x), maxSpeed * dt)
      actor.x += step
      if (Math.abs(step / dt) > 0.12) actor.facing = Math.sign(step)
      send({
        t: 'state', pid: actor.pid, name: actor.name, x: actor.x, vx: step / dt, facing: actor.facing,
        d: room === 'pond' ? (index === 0 ? 0.34 : 0.42) : undefined,
        look: { kind: actor.kind, costume: actor.costume, bow: actor.bow },
        sit: false, helm: false, cup: room === 'hall' && index === 0 && phase > 4, seq: now,
      })
    }
    if (now >= nextLine) {
      send({ t: 'said', pid: actors[line % actors.length].pid, text: scene.dialogue[line] })
      line = (line + 1) % scene.dialogue.length
      nextLine = now + (line % 2 === 0 ? 5500 : 3250)
    }
  }, 115)
  socket.once('close', () => clearInterval(interval))
  socket.once('error', () => clearInterval(interval))
}

server.listen(port, host, () => {
  console.log(`Filming set ready at ${stagedUrl}/`)
  console.log('Shift+1 Hall · Shift+2 Atelier · Shift+3 Pond · Shift+0 Restart dialogue')
})

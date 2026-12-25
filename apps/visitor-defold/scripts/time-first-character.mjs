// One cold visit and one warm reload of a staged release bundle on a slow line (5 Mbit/s down, 1 up, 100 ms), with
// the right arrow pressed five times a second from the start: every frame the browser drew and every byte it received, with times.
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/time-first-character.mjs <staged bundle> <out dir> <guest | kind,costume>
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { serve } from './staged-server.mjs'
import { open } from './character-visit.mjs'

const [live, out, who] = process.argv.slice(2)
const [kind, costume] = who.split(',')
const site = await serve(live)
const v = await open(site, { ...(who === 'guest' ? { guest: true } : { look: { kind, costume } }), path: '/api/me' })
const cdp = await v.ctx.newCDPSession(v.page)
await cdp.send('Network.enable')
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 100, downloadThroughput: 5e6 / 8, uploadThroughput: 1e6 / 8 })

async function visit(name, go) {
  const dir = join(out, name)
  mkdirSync(dir, { recursive: true })
  const frames = [], requests = new Map(), bytes = []
  let start = null
  const on = {
    'Page.screencastFrame': ({ data, metadata, sessionId }) => {
      cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
      const file = `${String(frames.length).padStart(5, '0')}.jpg`
      writeFileSync(join(dir, file), Buffer.from(data, 'base64'))
      frames.push({ file, wall: metadata.timestamp })
    },
    'Network.requestWillBeSent': (e) => { start ??= { mono: e.timestamp, wall: e.wallTime }; requests.set(e.requestId, { url: e.request.url.replace(site.base, ''), from: e.timestamp - start.mono }) },
    'Network.responseReceived': (e) => { const r = requests.get(e.requestId); if (r) Object.assign(r, { status: e.response.status, cached: !!e.response.fromDiskCache }) },
    'Network.dataReceived': (e) => { if (start && e.encodedDataLength) bytes.push([e.timestamp - start.mono, e.encodedDataLength]) },
    'Network.loadingFinished': (e) => { const r = requests.get(e.requestId); if (r) Object.assign(r, { to: e.timestamp - start.mono, bytes: e.encodedDataLength }) },
  }
  for (const [k, f] of Object.entries(on)) cdp.on(k, f)
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 60, maxWidth: 683, maxHeight: 384, everyNthFrame: 1 })
  await go()
  const key = { key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39, nativeVirtualKeyCode: 39 }
  let done = 0
  for (const end = Date.now() + 130_000; Date.now() < end && !(done && Date.now() > done);) {
    await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...key })
    await new Promise((ok) => setTimeout(ok, 180))
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key })
    await new Promise((ok) => setTimeout(ok, 20))
    if (!done && await v.page.evaluate(() => window.__tmWalkable === true).catch(() => false)) done = Date.now() + 9000
  }
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key })
  await cdp.send('Page.stopScreencast')
  for (const [k, f] of Object.entries(on)) cdp.off(k, f)
  writeFileSync(join(dir, 'trace.json'), JSON.stringify({ frames: frames.map((f) => ({ file: f.file, at: f.wall - start.wall })), requests: [...requests.values()], bytes }))
  console.log(name, 'frames', frames.length, 'requests', requests.size, 'bytes', [...requests.values()].reduce((n, r) => n + (r.bytes ?? 0), 0), 'walkable', done > 0)
}
await visit('cold', () => v.page.goto(site.base + '/museum', { waitUntil: 'commit' }))
await visit('warm', () => v.page.reload({ waitUntil: 'commit' }))
await v.close(); site.close(); process.exit(0)

// Other visitors' clothes against the real room server: each arrives dressed, a change keeps the old look until the
// new one is whole, and the visitor's own walking never waits for any of it.
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-character-peers.mjs <staged bundle> <shots dir>
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { signTicket } from '../../../packages/core/src/presence/ticket.ts'
import { serve } from './staged-server.mjs'
import { open } from './character-visit.mjs'

const [live, shots] = process.argv.slice(2)
mkdirSync(shots, { recursive: true })
const app = fileURLToPath(new URL('..', import.meta.url))
const PORT = Number(process.env.ROOM_PORT ?? 8821), SECRET = 'lab-peers-secret'
const OWN = ['character:cat', 'character:otter', 'character:bruce', 'character:cheese', ...['kiki', 'cardigan-red', 'sweater-carrot', 'blue-floral', 'gold-cape', 'tutu'].map((c) => 'costume:' + c)]
let failed = 0
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) failed++ }
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))
const ticket = async (room, name, kind) => {
  const exp = Date.now() + 60_000 * (kind ? 1 : 10)
  return { ticket: await signTicket({ pid: Math.random().toString(36).slice(2, 14).padEnd(12, 'x'), name, room, exp, own: OWN, member: true, ...(kind ? { kind } : {}) }, SECRET), exp, url: `http://127.0.0.1:${PORT}`, name }
}

const site = await serve(live)
const wrangler = spawn(process.execPath, [join(createRequire(import.meta.url).resolve('wrangler/package.json'), '../bin/wrangler.js'), 'dev', '--port', String(PORT), '--ip', '127.0.0.1', '--inspector-port', String(PORT + 100),
  '--persist-to', join(shots, `rooms-${PORT}`), '--var', `PRESENCE_SECRET:${SECRET}`, '--var', `ALLOWED_ORIGINS:${new URL(site.base).origin}`], { cwd: join(app, '../presence'), stdio: 'ignore' })
const bots = []
let v
try {
  for (const end = Date.now() + 40_000; !(await fetch(`http://127.0.0.1:${PORT}/room/hall-e0-s0`).then((r) => r.status === 426, () => false));) {
    if (Date.now() > end) throw new Error('the room server did not start')
    await sleep(300)
  }
  v = await open(site, { look: { kind: 'bunny', costume: 'sweater-carrot' }, api: async (path, request) => {
    if (path !== '/api/presence/ticket') return null
    const chunks = []
    for await (const c of request) chunks.push(c)
    return [200, await ticket(JSON.parse(Buffer.concat(chunks)).room, 'Peanut Biscuit')]
  } })
  check(await v.wait(/^TM_PRESENCE open /, 30_000), 'the visitor is in the room with others')
  const room = v.lines.findLast((l) => l.t.startsWith('TM_PRESENCE join ')).t.split(' ')[2]
  const join_ = async (name, state) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/room/${room}-s0`)
    const b = { ws, state: { vx: 0, facing: 1, sit: false, helm: false, cup: false, ...state } }
    const grant = await ticket(room, name, 'native')
    const welcome = await new Promise((ok, no) => {
      ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', v: 1, ticket: grant.ticket }))
      ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === 'welcome') ok(m) }
      setTimeout(() => no(new Error('no welcome')), 10_000)
    })
    b.peers = welcome.peers
    b.send = (more) => { Object.assign(b.state, more); ws.send(JSON.stringify({ t: 'state', ...b.state, seq: Date.now() })) }
    b.beat = setInterval(b.send, 3000)
    bots.push(b)
    return b
  }
  const x = () => v.page.evaluate(() => window.__tmWalk?.x)
  // Slow clothes: everything another visitor wears takes 2.5 s to arrive.
  site.rule = () => ({ wait: 2500 })
  const mine = await x()
  const cat = await join_('Mochi Pebble', { x: mine + 1.3, look: { kind: 'cat', costume: 'gold-cape', bow: null } })
  cat.send()
  const otter = await join_('Otter Drift', { x: mine - 1.3, look: { kind: 'otter', costume: 'tutu', bow: null } })
  otter.send()
  await sleep(300)
  // The visitor walks while both download. Frames and distance are taken in the page.
  const frames = v.page.evaluate(() => new Promise((ok) => { const gaps = []; let last = performance.now(); const end = last + 1500; const f = (t) => { gaps.push(t - last); last = t; t < end ? requestAnimationFrame(f) : ok(gaps.slice(1)) }; requestAnimationFrame(f) }))
  const from = await x()
  await v.page.keyboard.down('ArrowRight'); await sleep(120); const soon = await x(); await sleep(700); await v.page.keyboard.up('ArrowRight')
  const far = await x(), gaps = await frames
  check(Math.abs(soon - from) > 0.02 && Math.abs(far - from) > 0.8, `the visitor walks while others' clothes download (${(soon - from).toFixed(2)} after 120 ms, ${(far - from).toFixed(2)} after 820 ms)`)
  check(Math.max(...gaps) < 120, `no long stall meanwhile (longest frame ${Math.max(...gaps).toFixed(0)} ms, ${gaps.length} frames)`)
check(!v.lines.some((l) => /^TM_PRESENCE tag peer/.test(l.t)), 'nobody stands there before their clothes do')
  await v.page.screenshot({ path: join(shots, 'peers-1-waiting.png') })
  check(await v.wait(/^TM_CHARACTER ready cat-gold-cape/, 20_000), "the cat's gold cape arrives")
  check(await v.wait(/^TM_CHARACTER ready otter-tutu/, 20_000), "the otter's tutu arrives")
  check(await v.wait(/^TM_PRESENCE tag peer/, 5000), 'and they stand there dressed')
  await sleep(900)
  await v.page.screenshot({ path: join(shots, 'peers-2-dressed.png') })
  const n = v.lines.length
  cat.send({ look: { kind: 'cat', costume: 'blue-floral', bow: 'kiki' } })
  await sleep(1000)
  await v.page.screenshot({ path: join(shots, 'peers-3-changing.png') })
  check(!v.lines.slice(n).some((l) => /^TM_CHARACTER ready/.test(l.t)), 'the old clothes stay on while the new ones download (picture 3)')
  check(await v.wait(/^TM_CHARACTER ready cat-blue-floral/, 20_000, n), 'a change of clothes arrives')
  await sleep(900)
  cat.send({ vx: 2.2, x: cat.state.x + 0.4 }); await sleep(250)
  await v.page.screenshot({ path: join(shots, 'peers-4-changed.png') })
  if (process.env.TRACE) console.log(v.lines.filter((l) => /CHARACTER|PRESENCE dressed|tag peer/.test(l.t)).map((l) => l.at + ' ' + l.t).join('\n'))
  const errors = v.lines.filter((l) => /ERROR/.test(l.t) && !/Empty resource path/.test(l.t))
  check(!errors.length, 'no errors ' + errors.map((l) => l.t).join(' | ').slice(0, 300))
} catch (e) { console.log(e); failed++ } finally {
  for (const b of bots) { clearInterval(b.beat); b.ws.close() }
  await v?.close(); wrangler.kill('SIGINT'); site.close()
}
console.log(failed ? `FAILED ${failed}` : 'all ok')
process.exit(failed ? 1 : 0)

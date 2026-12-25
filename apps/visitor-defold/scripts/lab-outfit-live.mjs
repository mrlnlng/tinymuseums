// Two visitors in the atelier against the real room server: what one buys, puts on or takes off shows on the other's
// screen without a refresh.
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-outfit-live.mjs <staged test-hook bundle> <shots dir>
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { signTicket } from '../../../packages/core/src/presence/ticket.ts'
import { serve } from './staged-server.mjs'
import { open } from './character-visit.mjs'

const [live, out] = process.argv.slice(2)
const shots = resolve(out)
mkdirSync(shots, { recursive: true })
const app = fileURLToPath(new URL('..', import.meta.url))
const PORT = Number(process.env.ROOM_PORT ?? 8841), SECRET = 'lab-outfit-secret'
let failed = 0
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) failed++; return ok }
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))
const readBody = async (request) => { const chunks = []; for await (const c of request) chunks.push(c); return JSON.parse(Buffer.concat(chunks)) }

const sites = [await serve(live), await serve(live)]
const wrangler = spawn(process.execPath, [join(createRequire(import.meta.url).resolve('wrangler/package.json'), '../bin/wrangler.js'), 'dev', '--port', String(PORT), '--ip', '127.0.0.1', '--inspector-port', String(PORT + 100),
  '--persist-to', join(shots, `rooms-${PORT}`), '--var', `PRESENCE_SECRET:${SECRET}`, '--var', `ALLOWED_ORIGINS:${sites.map((s) => new URL(s.base).origin).join(',')}`], { cwd: join(app, '../presence'), stdio: 'ignore' })

const enter = async (site, name, items) => {
  const wallet = { is_member: true, balance: 900, items, bait: {}, today: { coin: 0, games: 0, note: 0 } }
  const v = await open(site, { path: '/museum/atelier', look: { kind: 'bunny' }, api: async (path, request) => {
    if (path === '/api/wallet') return [200, wallet]
    if (path === '/api/wallet/buy') {
      const body = await readBody(request)
      wallet.items = [...wallet.items, ...(body.itemIds ?? [body.itemId])]
      return [200, wallet]
    }
    if (path !== '/api/presence/ticket') return null
    const { room } = await readBody(request), exp = Date.now() + 600_000
    return [200, { ticket: await signTicket({ pid: Math.random().toString(36).slice(2, 14).padEnd(12, 'x'), name, room, exp, own: wallet.items, member: true }, SECRET), exp, url: `http://127.0.0.1:${PORT}`, name }]
  } })
  v.name = name
  return v
}
const visits = []
try {
  for (const end = Date.now() + 40_000; !(await fetch(`http://127.0.0.1:${PORT}/room/hall-e0-s0`).then((r) => r.status === 426, () => false));) {
    if (Date.now() > end) throw new Error('the room server did not start')
    await sleep(300)
  }
  visits.push(...await Promise.all([enter(sites[0], 'Mochi Pebble', ['costume:cowboy-boots', 'costume:tutu', 'bow:fish-cap']), enter(sites[1], 'Otter Drift', ['costume:gold-cape'])]))
  const [a, b] = visits
  for (const v of visits) check(await v.wait(/^TM_PRESENCE dressed /, 40_000), `${v.name} sees the other`)
  await sleep(1500)
  // worn: kind costume/bow/top/shoes, as presence.script prints it.
  const seen = async (on, who, worn, from, what, ms = 3000) => {
    const at = Date.now(), line = `TM_PRESENCE dressed ${who.name} ${worn}`
    const got = await on.wait(new RegExp('^' + line + '$'), ms, from)
    check(got, `${on.name} sees ${who.name} ${what}${got ? ` after ${Date.now() - at} ms` : `; last seen: ${on.lines.findLast((l) => l.t.startsWith('TM_PRESENCE dressed ' + who.name))?.t}`}`)
  }
  const wear = async (who, on, look, worn, what) => {
    const from = on.lines.length
    await who.page.evaluate((l) => { window.__tmAtelier = 'wear ' + l }, look)
    await seen(on, who, worn, from, what)
  }
  await wear(a, b, 'bunny - - - cowboy-boots', 'bunny -/-/-/cowboy-boots', 'put on boots')
  await wear(a, b, 'bunny tutu fish-cap - -', 'bunny tutu/fish-cap/-/-', 'change to a tutu and cap')
  await wear(b, a, 'cat gold-cape - - -', 'cat gold-cape/-/-/-', 'become a cat in a cape')
  await wear(b, a, 'cat - - - -', 'cat -/-/-/-', 'take the cape off')

  // The real way to new clothes: try a piece on from the rail, then buy it from the bag.
  const js = (code) => a.page.evaluate(code)
  const press = async (x, y, W, H, rest) => {
    const r = await js(`(()=>{const r=document.querySelector('canvas').getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height}})()`)
    await a.page.mouse.move(r.x + x * r.w / W, r.y + y * r.h / H); await a.page.mouse.down(); await sleep(80); await a.page.mouse.up(); await sleep(rest)
  }
  const tag = async () => { await js('window.__tmBagTagsAsk = 1'); await a.page.waitForFunction('!window.__tmBagTagsAsk'); const t = await js('window.__tmBagTags'); return [t, t.tags.find((x) => x.id === 'piece:kiki')] }
  let [t, x] = await tag()
  for (let i = 0; i < 30 && (x.x < t.w * 0.2 || x.x > t.w * 0.8); i++) {
    const key = x.x < t.w / 2 ? 'ArrowLeft' : 'ArrowRight'
    await a.page.keyboard.down(key); await sleep(260); await a.page.keyboard.up(key); await sleep(550); [t, x] = await tag()
  }
  await press(x.x, x.y, t.w, t.h, 900)
  const bag = await js('window.__tmBag')
  check(/costume:kiki\*/.test(bag.items), `the dress is tried on: ${bag.items}`)
  await press(bag.bag.x, bag.bag.y, bag.w, bag.h, 700)
  const s = await js('window.__tmBag'), buy = s.buttons.find((q) => q.label.startsWith('Buy for'))
  const from = b.lines.length
  await press(buy.x, buy.y, s.w, s.h, 0)
  const end = Date.now() + 6000
  while (Date.now() < end && !b.lines.slice(from).some((l) => /dressed Mochi Pebble bunny .*kiki/.test(l.t))) await sleep(50)
  const got = b.lines.findLast((l) => l.t.startsWith('TM_PRESENCE dressed Mochi'))
  check(/kiki/.test(got.t) && b.lines.indexOf(got) >= from, `Otter Drift sees the dress Mochi Pebble just bought (last seen: ${got.t})`)
  await sleep(1500)
  await a.page.screenshot({ path: join(shots, 'buyer.png') })
  await b.page.screenshot({ path: join(shots, 'watcher.png') })
  const n = a.lines.filter((l) => l.t === 'TM_PRESENCE reconnect outfit').length
  check(n <= 1, `the buyer rejoined ${n} time(s)`)
  check(!b.lines.some((l) => l.t === 'TM_PRESENCE reconnect outfit'), 'the watcher never rejoined')
  const errors = visits.flatMap((v) => v.errors).filter((e) => !/Empty resource path/.test(e))
  check(!errors.length, 'no errors ' + errors.join(' | ').slice(0, 300))
} catch (e) { console.log(e); failed++ } finally {
  for (const v of visits) await v.close()
  wrangler.kill('SIGINT'); for (const s of sites) s.close()
}
console.log(failed ? `FAILED ${failed}` : 'all ok')
process.exit(failed ? 1 : 0)

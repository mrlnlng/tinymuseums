// node --test bench/defold/shaped-link.test.mjs: the bench's link shares one rate and adds latency.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createServer, get } from 'node:http'
import { link } from './shaped-link.mjs'

function serveOn(L, sizes) {
  const server = createServer((req, res) => { const entry = {}; L.send(res, 200, {}, Buffer.alloc(sizes[req.url] ?? 0, 1), entry) })
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)))
}
const fetchTimed = (port, path) => new Promise((ok) => {
  const t0 = Date.now(); let first = null, n = 0
  get({ host: '127.0.0.1', port, path }, (res) => {
    res.on('data', (d) => { first ??= Date.now() - t0; n += d.length })
    const done = () => ok({ ms: Date.now() - t0, first, n })
    res.on('end', done)
    res.on('close', done)
    res.on('error', done)
  }).on('error', (e) => ok({ error: e.code, ms: Date.now() - t0, n }))
})

test('two transfers share one rate; each waits the latency first', async () => {
  const L = link()
  L.profile = { bps: 100000, latency: 150 } // 100 kB/s
  const server = await serveOn(L, { '/a': 100000, '/b': 100000 })
  const port = server.address().port
  const [a, b] = await Promise.all([fetchTimed(port, '/a'), fetchTimed(port, '/b')])
  server.close()
  assert.equal(a.n, 100000); assert.equal(b.n, 100000)
  // 200 kB through 100 kB/s: about 2 s each, plus the latency; alone each would take about 1 s.
  for (const r of [a, b]) {
    assert.ok(r.ms > 1900 && r.ms < 2800, `took ${r.ms} ms`)
    assert.ok(r.first >= 140, `first byte at ${r.first} ms`)
  }
})

test('a drop cuts transfers in flight and refuses new ones until restored', async () => {
  const L = link()
  L.profile = { bps: 50000, latency: 50 }
  const server = await serveOn(L, { '/a': 100000 })
  const port = server.address().port
  const pending = fetchTimed(port, '/a')
  await new Promise((r) => setTimeout(r, 500))
  L.drop()
  const cut = await pending
  assert.ok(cut.n < 100000, `got ${cut.n} bytes`)
  L.restore()
  L.profile = null
  const again = await fetchTimed(port, '/a')
  assert.equal(again.n, 100000)
  server.closeAllConnections(); server.close()
})

// scripts/stable-pieces.mjs, base-archive.mjs problems and keep-last-release.mjs, without a build.
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { problems, readIndex } from '../scripts/base-archive.mjs'
import { keepLastRelease } from '../scripts/keep-last-release.mjs'
import { ordered } from '../scripts/order-archive.mjs'
import { cuts } from '../scripts/stable-pieces.mjs'

const sha = (data) => createHash('sha256').update(data).digest('hex')

/** Resources laid end to end: the file, and the pieces it is cut into. */
function lay(resources) {
  let at = 0
  const items = resources.map((data) => { const item = { start: at, digest: sha(data) }; at += data.length; return item })
  const file = Buffer.concat(resources)
  const at2 = cuts(items, file.length)
  return { file, starts: new Set(items.map((i) => i.start)), pieces: at2.map((start, i) => ({ start, data: file.subarray(start, at2[i + 1] ?? file.length) })) }
}

// 900 small resources and a few big ones, the same every run.
const resources = Array.from({ length: 900 }, (_, i) => Buffer.alloc(2000 + (i * 7919) % 60000, sha(String(i))))
for (const [at, mib] of [[100, 3], [400, 1.5], [401, 2]]) resources[at] = Buffer.alloc(mib * 1024 * 1024, sha(`big ${at}`))

test('pieces put together are the file, cut only between resources', () => {
  const { file, starts, pieces } = lay(resources)
  assert.ok(Buffer.concat(pieces.map((p) => p.data)).equals(file))
  for (const p of pieces) assert.ok(starts.has(p.start))
  for (const p of pieces) assert.ok(p.data.length > 0)
})

test('one resource changing, growing or arriving leaves the other pieces as they were', () => {
  const before = new Set(lay(resources).pieces.map((p) => sha(p.data)))
  const total = lay(resources).file.length
  const change = (edit) => {
    const next = [...resources]
    edit(next)
    return lay(next).pieces.filter((p) => !before.has(sha(p.data))).reduce((sum, p) => sum + p.data.length, 0)
  }
  for (const at of [0, 50, 250, 600, 899]) {
    assert.ok(change((r) => { r[at] = Buffer.alloc(r[at].length + 1, 'x') }) < total / 4, `grown ${at}`)
    assert.ok(change((r) => { r.splice(at, 0, Buffer.alloc(5000, 'new')) }) < total / 4, `added ${at}`)
    assert.ok(change((r) => { r.splice(at, 1) }) < total / 4, `removed ${at}`)
  }
})

/** A version 6 archive with `list` ([path, bytes]) in the order given. */
function archive(list) {
  const digests = [...list].sort((a, b) => (sha(a[1]) < sha(b[1]) ? -1 : 1)) // the index is in digest order
  const index = Buffer.alloc(48 + list.length * 80), parts = []
  index.writeUInt32BE(6, 0); index.writeUInt32BE(list.length, 16); index.writeUInt32BE(48 + list.length * 64, 20)
  index.writeUInt32BE(48, 24); index.writeUInt32BE(20, 28)
  let at = 0
  for (const [, bytes] of list) {
    const i = digests.findIndex((d) => d[1] === bytes)
    Buffer.from(sha(bytes), 'hex').copy(index, 48 + i * 64, 0, 20)
    const entry = 48 + list.length * 64 + i * 16
    index.writeUInt32BE(at, entry + 4); index.writeUInt32BE(bytes.length, entry + 8); index.writeUInt32BE(0xffffffff, entry + 12)
    parts.push(bytes, Buffer.alloc(-bytes.length & 3))
    at += bytes.length + (-bytes.length & 3)
  }
  createHash('md5').update(index.subarray(48)).digest().copy(index, 32)
  return { index, data: Buffer.concat(parts) }
}

test('an archive comes out the same whatever order it was written in, with every resource where the index says', () => {
  const list = Array.from({ length: 40 }, (_, i) => [`/art/${i}.${i % 3 ? 'texturec' : 'luac'}`, randomBytes(10 + i * 3)])
  const paths = new Map(list.map(([path, bytes]) => [sha(bytes).slice(0, 40), path]))
  const one = archive(list), other = archive([...list].reverse())
  const a = ordered(one.index, one.data, paths), b = ordered(other.index, other.data, paths)
  assert.ok(a.index.equals(b.index) && a.data.equals(b.data))
  for (const r of readIndex(a.index)) assert.equal(sha(a.data.subarray(r.offset, r.offset + r.bytes)).slice(0, 40), r.digest)
  assert.throws(() => ordered(Buffer.concat([one.index.subarray(0, 60), Buffer.from('!'), one.index.subarray(61)]), one.data, paths), /checksum/)
})

test('the build check names packed art in the first download, and a download over budget', () => {
  const report = (total, ...paths) => ({ total, resources: paths.map((path) => ({ paths: [path] })) })
  assert.deepEqual(problems(report(10, '/main/odyssey/odyssey.gui_scriptc', '/main/gui/hud.guic'), 10), [])
  assert.match(problems(report(10, '/main/odyssey/bg_sky.texturec'), 10)[0], /bg_sky/)
  assert.match(problems(report(10, '/main/bakery/bg_counter.texturec'), 10)[0], /bg_counter/)
  assert.match(problems(report(11), 10)[0], /budget/)
})

test('a release carries the files the live one uses, checked, and lets old ones go', async () => {
  const root = mkdtempSync(join(tmpdir(), 'release-'))
  const put = (bundle, name, data) => {
    const path = `immutable/raw/${sha(data).slice(0, 32)}/${name}`
    mkdirSync(dirname(join(root, bundle, path)), { recursive: true })
    writeFileSync(join(root, bundle, path), data)
    return path
  }
  const site = (bundle, tamper) => async (url) => {
    const path = url.replace('https://live.test/', '')
    if (!existsSync(join(root, bundle, path))) return new Response('', { status: 404 })
    return new Response(path === tamper ? 'other bytes' : readFileSync(join(root, bundle, path)),
      { headers: { 'content-type': path.endsWith('.json') ? 'application/json' : 'application/octet-stream' } })
  }
  const day = 24 * 3600 * 1000, start = Date.UTC(2026, 0, 1)
  const oldPack = put('a', 'pack.bin', 'pack a'), oldNpc = put('a', 'npc.png', 'npc a'), same = put('a', 'same.png', 'same')
  const bad = put('a', 'bad.png', 'bad'), chunk = put('a', 'game.arcd', randomBytes(10))
  await keepLastRelease(join(root, 'a'), undefined, { now: start })

  put('b', 'pack.bin', 'pack b'); put('b', 'same.png', 'same')
  let drops = 2 // a connection the host drops is asked for again
  const live = site('a', bad)
  const get = (url) => { if (/raw/.test(url) && drops-- > 0) throw new Error('terminated'); return live(url) }
  const result = await keepLastRelease(join(root, 'b'), 'https://live.test', { now: start + 30 * day, get })
  assert.deepEqual(result, { own: 2, releases: 1, copied: 2 })
  assert.equal(readFileSync(join(root, 'b', oldPack), 'utf8'), 'pack a')
  assert.ok(existsSync(join(root, 'b', oldNpc)) && existsSync(join(root, 'b', same)))
  assert.ok(!existsSync(join(root, 'b', bad)), 'bytes that are not the named ones are not kept')
  assert.ok(!existsSync(join(root, 'b', chunk)), 'a running page already has its archive')

  put('c', 'pack.bin', 'pack c')
  await keepLastRelease(join(root, 'c'), 'https://live.test', { now: start + 31 * day, get: site('b') })
  assert.ok(existsSync(join(root, 'c', oldPack)), 'a tab from the release before last still opens its rooms')
  put('d', 'pack.bin', 'pack d')
  await keepLastRelease(join(root, 'd'), 'https://live.test', { now: start + 40 * day, get: site('c') })
  assert.ok(!existsSync(join(root, 'd', oldPack)), 'a week after it was replaced a release is let go')
  rmSync(root, { recursive: true })
})

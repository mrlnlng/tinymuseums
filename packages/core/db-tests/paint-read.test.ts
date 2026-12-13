import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { after, test } from 'node:test'
import { signUp } from '../src/domain/members.ts'
import { getPaintingStrokes, listPaintings } from '../src/domain/paint-read.ts'
import { closePool, query } from '../src/infra/db.ts'

after(() => closePool())

async function member(): Promise<string> {
  const result = await signUp(`paintread-${randomBytes(8).toString('hex')}@example.test`, 'correct horse')
  assert.ok('member' in result, `sign-up failed: ${JSON.stringify(result)}`)
  return result.member.id
}

async function painting(painter: string, owner: string | null, status: string, createdAt: string): Promise<string> {
  const rows = await query<{ id: string }>(
    `insert into paintings (painter_id, owner_id, canvas_id, status, created_at) values ($1, $2, 'postcard', $3, $4) returning id`,
    [painter, owner, status, createdAt],
  )
  return rows[0]!.id
}

test('listPaintings splits active from portfolio, newest first, and ignores others', async () => {
  const me = await member()
  const other = await member()
  const a1 = await painting(me, me, 'active', '2026-01-01')
  const a2 = await painting(me, me, 'active', '2026-01-02')
  const s1 = await painting(me, me, 'signed', '2026-01-03')
  const p1 = await painting(me, me, 'appraising', '2026-01-04')
  await painting(me, me, 'scraped', '2026-01-05')
  await painting(me, other, 'signed', '2026-01-06') // sold on: not mine
  await painting(other, other, 'active', '2026-01-07')
  const r = await listPaintings(me)
  assert.deepEqual(r.active.map((p) => p.id), [a2, a1])
  assert.deepEqual(r.portfolio.map((p) => p.id), [p1, s1])
  assert.equal(r.active[0]!.canvasId, 'postcard')
  assert.equal(r.active[0]!.signedAt, null)
})

test('getPaintingStrokes returns ordered batches with recipes, and refuses strangers and bad ids', async () => {
  const me = await member()
  const stranger = await member()
  const id = await painting(me, me, 'active', '2026-01-01')
  await query(`insert into painting_strokes (painting_id, seq, data, recipes) values ($1, 1, $2, '{}'), ($1, 0, $3, $4)`, [
    id,
    Buffer.from([4, 5]),
    Buffer.from([1, 2, 3]),
    JSON.stringify({ '0': [[0, 1]] }),
  ])
  const r = await getPaintingStrokes(me, id)
  assert.ok('painting' in r)
  assert.equal(r.painting.id, id)
  assert.equal(r.painting.undoFloor, 0)
  assert.deepEqual(r.batches.map((b) => b.seq), [0, 1])
  assert.deepEqual([...r.batches[0]!.data], [1, 2, 3])
  assert.deepEqual(r.batches[0]!.recipes, { '0': [[0, 1]] })
  assert.deepEqual(await getPaintingStrokes(stranger, id), { error: 'not_found' })
  assert.deepEqual(await getPaintingStrokes(me, 'nope'), { error: 'not_found' })
  assert.deepEqual(await getPaintingStrokes(me, '00000000-0000-4000-8000-000000000000'), { error: 'not_found' })
})

import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { after, test } from 'node:test'
import { getOdysseyBoard, saveOdysseyRun } from '../src/index.ts'
import { closePool, query } from '../src/infra/db.ts'

after(closePool)

async function member(name: string): Promise<string> {
  const [row] = await query<{ id: string }>(
    `insert into members (email, password_hash, display_name) values ($1, 'x', $2) returning id`,
    [`odyssey-${randomBytes(6).toString('hex')}@example.test`, name],
  )
  return row!.id
}

test('the board keeps best runs only, ranks ties together and stops at ten', async () => {
  await query('delete from odyssey_scores')
  assert.deepEqual(await getOdysseyBoard(null), { rows: [], me: null })
  const ids: string[] = []
  for (let i = 0; i < 12; i++) ids.push(await member(`Sailor ${i} ${randomBytes(3).toString('hex')}`))
  for (const [i, id] of ids.entries()) await saveOdysseyRun(id, { points: 100 * (i + 1), seconds: 60 })
  assert.deepEqual(await saveOdysseyRun(ids[11]!, { points: 50, seconds: 10 }), { best: 1200, rank: 1 })
  assert.deepEqual(await saveOdysseyRun(ids[10]!, { points: 1200, seconds: 70 }), { best: 1200, rank: 1 })

  const board = await getOdysseyBoard(ids[0]!)
  assert.equal(board.rows.length, 10)
  assert.deepEqual(board.rows.slice(0, 3).map((r) => [r.rank, r.points]), [[1, 1200], [1, 1200], [3, 1000]])
  assert.equal(board.me?.rank, 12)
  assert.deepEqual(Object.keys(board.rows[0]!).sort(), ['name', 'points', 'rank', 'seconds'])
  await query('delete from members where id = $1', [ids[11]])
  assert.equal((await getOdysseyBoard(null)).rows[0]!.rank, 1)
})

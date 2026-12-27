import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { after, test } from 'node:test'
import { exportMember, getMinigameBoard, grantRpsWin, saveMinigameRun } from '../src/index.ts'
import { closePool, query } from '../src/infra/db.ts'

after(closePool)

async function member(name: string): Promise<string> {
  const [row] = await query<{ id: string }>(
    `insert into members (email, password_hash, display_name) values ($1, 'x', $2) returning id`,
    [`minigames-${randomBytes(6).toString('hex')}@example.test`, `${name} ${randomBytes(3).toString('hex')}`],
  )
  return row!.id
}

test('each game keeps best streaks only, ranks ties together and stops at ten', async () => {
  await query('delete from minigame_scores')
  assert.deepEqual(await getMinigameBoard('colorrecall', null), { rows: [], me: null })
  const ids: string[] = []
  for (let i = 0; i < 12; i++) ids.push(await member(`Player ${i}`))
  for (const [i, id] of ids.entries()) await saveMinigameRun(id, 'colorrecall', i + 1)
  assert.deepEqual(await saveMinigameRun(ids[11]!, 'colorrecall', 5), { best: 12, rank: 1 })
  assert.deepEqual(await saveMinigameRun(ids[10]!, 'colorrecall', 12), { best: 12, rank: 1 })

  const board = await getMinigameBoard('colorrecall', ids[0]!)
  assert.deepEqual(board.rows.map((r) => [r.rank, r.points]).slice(0, 3), [[1, 12], [1, 12], [3, 10]])
  assert.equal(board.rows.length, 10)
  assert.equal(board.me?.rank, 12)
  assert.deepEqual(Object.keys(board.rows[0]!).sort(), ['name', 'points', 'rank'])
  assert.equal((await getMinigameBoard('colorrecall', ids[11]!)).me?.name, board.rows[0]!.name)

  assert.deepEqual(await getMinigameBoard('sketch', ids[0]!), { rows: [], me: null })
  assert.deepEqual(await saveMinigameRun(ids[0]!, 'sketch', 4), { best: 4, rank: 1 })
  assert.deepEqual((await exportMember(ids[0]!)).minigames.map((m) => [m.game, m.points]), [['colorrecall', 1], ['sketch', 4]])
  await query('delete from members where id = $1', [ids[11]])
  assert.equal((await getMinigameBoard('colorrecall', null)).rows.length, 10)
})

test('rock, paper, scissors counts every won round once', async () => {
  await query(`delete from coin_claims where source = 'rps'`)
  const [a, b] = [await member('Rock'), await member('Paper')]
  for (const round of ['r1', 'r2', 'r2']) await grantRpsWin(a, `board-${round}`, new Date(), 0)
  await grantRpsWin(b, 'board-r1', new Date(), 0)
  await grantRpsWin(b, 'board-r3', new Date(), 0)
  const board = await getMinigameBoard('rps', b)
  assert.deepEqual(board.rows.map((r) => [r.rank, r.points]), [[1, 2], [2, 1]])
  assert.equal(board.me?.rank, 2)
})

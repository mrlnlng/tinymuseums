import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { after, test } from 'node:test'
import { buy } from '../src/domain/wallet.ts'
import { deleteMember, signUp } from '../src/domain/members.ts'
import { buyPaint, claimStarterKit, getPaintState, mixPot, scrapePot } from '../src/domain/paint.ts'
import { mixSplit } from '../src/paint/pots.ts'
import { closePool, query, queryOne } from '../src/infra/db.ts'

after(() => closePool())

async function member(balance = 0): Promise<string> {
  const result = await signUp(`paint-${randomBytes(8).toString('hex')}@example.test`, 'correct horse')
  assert.ok('member' in result, `sign-up failed: ${JSON.stringify(result)}`)
  const id = result.member.id
  await query(
    `insert into wallets (member_id, balance) values ($1, $2)
     on conflict (member_id) do update set balance = excluded.balance`,
    [id, balance],
  )
  return id
}

const balanceOf = async (id: string) =>
  (await queryOne<{ balance: number }>(`select balance from wallets where member_id = $1`, [id]))!.balance

test('buying tubes and canvases debits the price and adds stock', async () => {
  const id = await member(100)
  const r = await buyPaint(id, 'tube:0', 3)
  assert.ok('state' in r)
  assert.equal(r.state.tubes[0], 30000)
  assert.equal(await balanceOf(id), 70)
  const c = await buyPaint(id, 'canvas:study', 2)
  assert.ok('state' in c)
  assert.equal(c.state.canvases.study, 2)
  assert.equal(await balanceOf(id), 10)
  const h = await buyPaint(id, 'tube:13', 1) // heritage tube: 60 stamps
  assert.deepEqual(h, { error: 'insufficient' })
})

test('buy without enough stamps, or with bad input, changes nothing', async () => {
  const id = await member(5)
  assert.deepEqual(await buyPaint(id, 'tube:0', 1), { error: 'insufficient' })
  assert.deepEqual(await buyPaint(id, 'canvas:postcard', 1), { error: 'insufficient' })
  assert.deepEqual(await buyPaint(id, 'tube:99', 1), { error: 'unknown_item' })
  assert.deepEqual(await buyPaint(id, 'canvas:huge', 1), { error: 'unknown_item' })
  assert.deepEqual(await buyPaint(id, 'tube:0', 11), { error: 'bad_qty' })
  assert.deepEqual(await buyPaint(id, 'tube:0', 0), { error: 'bad_qty' })
  assert.equal(await balanceOf(id), 5)
  const s = await getPaintState(id)
  assert.deepEqual(s.tubes, {})
  assert.deepEqual(s.canvases, {})
})

test('two concurrent buys with funds for one: exactly one succeeds, balance never negative', async () => {
  const id = await member(12)
  const results = await Promise.all([buyPaint(id, 'canvas:postcard', 1), buyPaint(id, 'canvas:postcard', 1)])
  assert.equal(results.filter((r) => 'state' in r).length, 1)
  assert.equal(results.filter((r) => 'error' in r && r.error === 'insufficient').length, 1)
  assert.equal(await balanceOf(id), 0)
  assert.equal((await getPaintState(id)).canvases.postcard, 1)
})

test('starter kit is free and once only', async () => {
  const id = await member(0)
  const r = await claimStarterKit(id)
  assert.ok('state' in r)
  assert.deepEqual(r.state.tubes, { 0: 10000, 1: 10000, 2: 10000, 3: 10000, 4: 10000 })
  assert.deepEqual(r.state.canvases, { postcard: 1 })
  assert.equal(r.state.starterKitClaimed, true)
  assert.deepEqual(await claimStarterKit(id), { error: 'already_claimed' })
  const again = await Promise.all([claimStarterKit(id), claimStarterKit(id)])
  assert.ok(again.every((x) => 'error' in x))
  const s = await getPaintState(id)
  assert.deepEqual(s.tubes, r.state.tubes)
  assert.deepEqual(s.canvases, { postcard: 1 })
  assert.equal(await balanceOf(id), 0)
})

test('easel slots come from catalog items easel:3..6', async () => {
  const id = await member(500)
  assert.equal((await getPaintState(id)).easelSlots, 2)
  await buy(id, 'easel:3')
  assert.equal((await getPaintState(id)).easelSlots, 3)
  assert.equal(await balanceOf(id), 350)
  const poor = await member(100)
  assert.deepEqual(await buy(poor, 'easel:3'), { error: 'insufficient' })
  assert.equal((await getPaintState(poor)).easelSlots, 2)
  assert.equal(await balanceOf(poor), 100)
})

test('mix debits tubes per the golden split and creates a reduced pot in one transaction', async () => {
  const id = await member(0)
  await claimStarterKit(id)
  const r = await mixPot(id, 2, [[2, 4], [0, 2]], 20) // 2:1 Blue:Lemon, reduces to 0:1,2:2
  assert.ok('state' in r)
  const split = mixSplit([[2, 4], [0, 2]], 20)
  assert.equal(r.state.tubes[2], 10000 - split[0]!)
  assert.equal(r.state.tubes[0], 10000 - split[1]!)
  assert.deepEqual(r.state.pots[2], { recipe: [[0, 1], [2, 2]], cu: 2000 })
  assert.equal(r.state.pots[0], null)
  // Top-up with an equal recipe in other terms.
  const t = await mixPot(id, 2, [[0, 1], [2, 2]], 10)
  assert.ok('state' in t)
  assert.equal(t.state.pots[2]!.cu, 3000)
  assert.equal(t.state.tubes[2]! + t.state.tubes[0]!, 20000 - 3000)
})

test('mix errors change nothing: well_busy, pot_full, no_paint, bad input', async () => {
  const id = await member(0)
  await claimStarterKit(id)
  await mixPot(id, 0, [[0, 1]], 10)
  const before = await getPaintState(id)
  assert.deepEqual(await mixPot(id, 0, [[1, 1]], 5), { error: 'well_busy' })
  assert.deepEqual(await mixPot(id, 5, [[7, 1]], 5), { error: 'no_paint' }) // no tube row at all
  assert.deepEqual(await mixPot(id, 5, [[0, 1]], 91), { error: 'no_paint' }) // only 90 u left
  assert.deepEqual(await mixPot(id, 5, [[0, 1]], 201), { error: 'bad_units' })
  assert.deepEqual(await mixPot(id, 5, [[0, 1], [0, 2]], 5), { error: 'bad_recipe' })
  assert.deepEqual(await mixPot(id, 12, [[0, 1]], 5), { error: 'bad_well' })
  assert.deepEqual(await getPaintState(id), before)

  // 500 u cap: needs enough paint. Fund 5 tubes of Lemon Yellow, fill the well to 400 u, then overflow it.
  const rich = await member(1000)
  await buyPaint(rich, 'tube:0', 5)
  for (let i = 0; i < 2; i++) assert.ok('state' in (await mixPot(rich, 0, [[0, 1]], 200)))
  const snapshot = await getPaintState(rich)
  assert.deepEqual(await mixPot(rich, 0, [[0, 1]], 150), { error: 'pot_full' })
  assert.deepEqual(await getPaintState(rich), snapshot)
  assert.ok('state' in (await mixPot(rich, 0, [[0, 1]], 100)))
  assert.equal((await getPaintState(rich)).pots[0]!.cu, 50000)
})

test('two concurrent mixes on the last paint: exactly one succeeds', async () => {
  const id = await member(100)
  await buyPaint(id, 'tube:0', 1) // 100 u
  const results = await Promise.all([mixPot(id, 0, [[0, 1]], 80), mixPot(id, 1, [[0, 1]], 80)])
  assert.equal(results.filter((r) => 'state' in r).length, 1)
  assert.equal(results.filter((r) => 'error' in r && r.error === 'no_paint').length, 1)
  const s = await getPaintState(id)
  assert.equal(s.tubes[0], 2000)
  assert.equal(s.pots.reduce((n, p) => n + (p?.cu ?? 0), 0), 8000)
})

test('two concurrent mixes into one empty well with different recipes: one wins, one is well_busy', async () => {
  const id = await member(0)
  await claimStarterKit(id)
  const results = await Promise.all([mixPot(id, 3, [[0, 1]], 10), mixPot(id, 3, [[1, 1]], 10)])
  assert.equal(results.filter((r) => 'state' in r).length, 1)
  assert.equal(results.filter((r) => 'error' in r && r.error === 'well_busy').length, 1)
})

test('scrape pot empties the well, needs the exact lostCu, and loses the paint', async () => {
  const id = await member(0)
  await claimStarterKit(id)
  await mixPot(id, 4, [[3, 1]], 30)
  const painting = await queryOne<{ id: string }>(
    `insert into paintings (painter_id, canvas_id, stroke_count) values ($1, 'postcard', 7) returning id`,
    [id],
  )
  assert.deepEqual(await scrapePot(id, 4, 2999), { error: 'stale' })
  assert.deepEqual(await scrapePot(id, 9, 1), { error: 'empty' })
  const r = await scrapePot(id, 4, 3000)
  assert.ok('state' in r)
  assert.equal(r.state.pots[4], null)
  assert.equal(r.state.tubes[3], 7000) // not refunded
  const floor = await queryOne<{ undo_floor: number }>(`select undo_floor from paintings where id = $1`, [painting!.id])
  assert.equal(floor!.undo_floor, 7)
  // The emptied well takes a different recipe now.
  assert.ok('state' in (await mixPot(id, 4, [[0, 1]], 5)))
})

test('deleting a member cascades to every paint table', async () => {
  const id = await member(100)
  await claimStarterKit(id)
  await mixPot(id, 0, [[0, 1]], 5)
  const p = await queryOne<{ id: string }>(
    `insert into paintings (painter_id, canvas_id) values ($1, 'postcard') returning id`,
    [id],
  )
  await query(`insert into painting_strokes (painting_id, seq, data) values ($1, 0, '\\x00')`, [p!.id])
  await query(`insert into art_reports (painting_id, reporter_key, device_key, ip_key) values ($1, 'r', 'd', 'i')`, [p!.id])
  assert.equal(await deleteMember(id, 'correct horse'), true)
  for (const [table, col] of [
    ['paint_tubes', 'member_id'],
    ['paint_canvases', 'member_id'],
    ['paint_pots', 'member_id'],
    ['paint_starter_kits', 'member_id'],
    ['paintings', 'painter_id'],
  ] as const) {
    const row = await queryOne<{ n: number }>(`select count(*)::int as n from ${table} where ${col} = $1`, [id])
    assert.equal(row!.n, 0, table)
  }
  assert.equal((await queryOne<{ n: number }>(`select count(*)::int as n from painting_strokes where painting_id = $1`, [p!.id]))!.n, 0)
  assert.equal((await queryOne<{ n: number }>(`select count(*)::int as n from art_reports where painting_id = $1`, [p!.id]))!.n, 0)
})

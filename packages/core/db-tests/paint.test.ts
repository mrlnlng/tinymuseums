import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { after, test } from 'node:test'
import { buy } from '../src/domain/wallet.ts'
import { deleteMember, signUp } from '../src/domain/members.ts'
import {
  appendStrokes,
  buyPaint,
  claimStarterKit,
  createPainting,
  getPaintState,
  importPracticePainting,
  mixPot,
  placeSignedPainting,
  scrapePainting,
  scrapePot,
  signPainting,
  undoStrokes,
} from '../src/domain/paint.ts'
import { getRoom, personalRoomFor } from '../src/domain/rooms.ts'
import { artworkImageKey } from '../src/domain/paint-read.ts'
import { strokeCu } from '../src/paint/canvas.ts'
import { encodeStrokes, type Stroke } from '../src/paint/strokes.ts'
import { mixSplit } from '../src/paint/pots.ts'
import { closePool, query, queryOne } from '../src/infra/db.ts'
import { enqueue } from '../src/infra/jobs.ts'
import { runJob } from '../src/handlers.ts'
import { appraisalFromRow, type AppraisalRow, type StoredFeatures } from '../src/domain/auction.ts'
import { getStorage } from '../src/media/storage.ts'
import sharp from 'sharp'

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

// ---- painting ----

const POSTCARD = { w: 160, h: 120 }
/** A brush-24 stroke of 100 px: area 100*24 + 0.785*576 = 2852.16, cu 1427. */
const stroke = (well: number, x = 10, brush = 3, len = 100): Stroke => ({ well, brush, t: 5, points: [[x, 10], [x, 10 + len]] })
const batch = (strokes: Stroke[]) => encodeStrokes(strokes, POSTCARD)
const cuOf = (s: Stroke) => strokeCu(s.points, [3, 6, 12, 24][s.brush]!)

/** A member with the starter kit, one Lemon pot of 50 u in well 0 (reduced recipe [[0,1]]) and one open postcard. */
async function painter(): Promise<{ id: string; pid: string }> {
  const id = await member(0)
  await claimStarterKit(id)
  assert.ok('state' in (await mixPot(id, 0, [[0, 1]], 50)))
  const r = await createPainting(id, 'postcard')
  assert.ok('paintingId' in r, JSON.stringify(r))
  return { id, pid: r.paintingId }
}

test('a dry well keeps its recipe until scraped, and can be scraped with zero loss', async () => {
  const { id } = await painter()
  await query('update paint_pots set cu = 0 where member_id = $1 and well = 0', [id])
  assert.deepEqual((await getPaintState(id)).pots[0], { cu: 0, recipe: [[0, 1]] })
  assert.deepEqual(await mixPot(id, 0, [[1, 1]], 5), { error: 'well_busy' })
  const scraped = await scrapePot(id, 0, 0)
  assert.ok('state' in scraped)
  assert.equal(scraped.state.pots[0], null)
  assert.ok('state' in (await mixPot(id, 0, [[1, 1]], 5)))
})

const potCu = async (id: string, well: number) => (await getPaintState(id)).pots[well]?.cu ?? 0

test('create consumes a canvas, needs one, and respects easel slots', async () => {
  const id = await member(200)
  assert.deepEqual(await createPainting(id, 'huge'), { error: 'bad_canvas' })
  assert.deepEqual(await createPainting(id, 'postcard'), { error: 'no_canvas' })
  await buyPaint(id, 'canvas:postcard', 4)
  const a = await createPainting(id, 'postcard')
  assert.ok('paintingId' in a)
  assert.equal(a.state.canvases.postcard, 3)
  assert.ok('paintingId' in (await createPainting(id, 'postcard')))
  assert.deepEqual(await createPainting(id, 'postcard'), { error: 'no_slot' })
  assert.equal((await getPaintState(id)).canvases.postcard, 2)
  // A third easel frees a slot; scraping frees one too.
  await query(`insert into wallet_items (member_id, item_id, price) values ($1, 'easel:3', 150)`, [id])
  assert.ok('paintingId' in (await createPainting(id, 'postcard')))
  assert.deepEqual(await createPainting(id, 'postcard'), { error: 'no_slot' })
  assert.deepEqual(await scrapePainting(id, a.paintingId), { ok: true })
  assert.ok('paintingId' in (await createPainting(id, 'postcard')))
})

test('two concurrent creates with one slot left: one wins', async () => {
  const id = await member(200)
  await buyPaint(id, 'canvas:postcard', 4)
  assert.ok('paintingId' in (await createPainting(id, 'postcard')))
  const rs = await Promise.all([createPainting(id, 'postcard'), createPainting(id, 'postcard')])
  assert.equal(rs.filter((r) => 'paintingId' in r).length, 1)
  assert.equal(rs.filter((r) => 'error' in r && r.error === 'no_slot').length, 1)
})

test('a full portfolio can start a canvas, which needs a wall spot to sign', async () => {
  const id = await member(100)
  const room = await personalRoomFor(id)
  const draftOnly = { id: 'draft-only', kind: 'prop', ref: 'shelf', zone: 'wall', x: 7, y: 1.3 }
  const cabinet = { id: 'cabinet', kind: 'prop', ref: 'cabinet', zone: 'floor', x: 3 }
  await query('update rooms set draft = draft || $2::jsonb where slug = $1', [room.slug, JSON.stringify([draftOnly, cabinet])])
  await buyPaint(id, 'canvas:postcard', 3)
  for (const status of ['listed', 'sold', 'scraped']) {
    await query(`insert into paintings (painter_id, owner_id, canvas_id, status) values ($1, $1, 'postcard', $2)`, [id, status])
  }
  for (let i = 0; i < 23; i++) {
    await query(`insert into paintings (painter_id, owner_id, canvas_id, status) values ($1, $1, 'postcard', $2)`, [
      id, i % 2 ? 'signed' : 'appraising',
    ])
  }
  const last = await createPainting(id, 'postcard')
  assert.ok('paintingId' in last)
  assert.deepEqual(await signPainting(id, last.paintingId), { ok: true }) // the 24th portfolio painting

  const next = await createPainting(id, 'postcard')
  assert.ok('paintingId' in next)
  assert.deepEqual(await signPainting(id, next.paintingId), { error: 'choose_wall_spot' })
  assert.deepEqual(await signPainting(id, next.paintingId, undefined, { x: 0, y: 2 }), { error: 'bad_wall_spot' })
  assert.deepEqual(await signPainting(id, next.paintingId, undefined, { x: 7, y: 1.3 }), { error: 'wall_busy' }) // on the shelf
  assert.deepEqual(await signPainting(id, next.paintingId, undefined, { x: 3, y: 0.4 }), { error: 'wall_busy' }) // behind the cabinet
  assert.deepEqual(await signPainting(id, next.paintingId, 'Direct to the wall', { x: 5, y: 2 }), { ok: true })
  assert.deepEqual(await placeSignedPainting(id, next.paintingId, null), { error: 'portfolio_full' })
  assert.ok('paintingId' in (await createPainting(id, 'postcard'))) // 1 hung, 1 active
  assert.deepEqual(await createPainting(id, 'postcard'), { error: 'no_slot' })
  const saved = (await getRoom(room.slug))!
  assert.ok(saved.draft.some((p) => p.id === 'draft-only'))
  assert.ok(!saved.published.some((p) => p.id === 'draft-only'))
  assert.ok(saved.published.some((p) => p.ref === `art:${next.paintingId}`))

  await query("update paintings set render_key = 'test-art.png' where id = $1", [next.paintingId])
  assert.equal(await artworkImageKey(next.paintingId, id, false), 'test-art.png')
  assert.equal(await artworkImageKey(next.paintingId, null, false), null)
})

test('strokes debit the pot, snapshot the recipe and advance seq', async () => {
  const { id, pid } = await painter()
  const a = stroke(0)
  const b = stroke(0, 40, 2, 50)
  const r = await appendStrokes(id, pid, 0, batch([a, b]))
  assert.ok('seq' in r, JSON.stringify(r))
  assert.equal(r.seq, 1)
  assert.equal(r.strokeCount, 2)
  assert.equal(r.pots[0]!.cu, 5000 - cuOf(a) - cuOf(b))
  assert.equal(await potCu(id, 0), 5000 - cuOf(a) - cuOf(b))
  const row = await queryOne<{ recipes: unknown; stroke_count: number; bytes: number }>(
    `select ps.recipes, p.stroke_count, p.bytes from painting_strokes ps join paintings p on p.id = ps.painting_id
      where ps.painting_id = $1 and ps.seq = 0`,
    [pid],
  )
  assert.deepEqual(row!.recipes, { 0: [[0, 1]] })
  assert.equal(row!.stroke_count, 2)
  assert.equal(row!.bytes, batch([a, b]).length)
  assert.ok('seq' in (await appendStrokes(id, pid, 1, batch([a]))))
  assert.deepEqual(await appendStrokes(id, pid, 1, batch([a])), { error: 'seq_conflict' })
  assert.deepEqual(await appendStrokes(id, pid, 5, batch([a])), { error: 'seq_conflict' })
})

test('a batch the pot cannot pay for, or that is malformed, changes nothing', async () => {
  const { id, pid } = await painter()
  const before = await potCu(id, 0)
  assert.deepEqual(await appendStrokes(id, pid, 0, batch([stroke(0), stroke(1)])), { error: 'no_paint', well: 1 })
  const four = batch(Array.from({ length: 4 }, () => stroke(0)))
  assert.deepEqual(await appendStrokes(id, pid, 0, four), { error: 'no_paint', well: 0 })
  assert.equal(await potCu(id, 0), before)
  // Out of canvas bounds (valid u16 but outside 160x120), truncated bytes, empty and oversize input.
  const oob = encodeStrokes([{ well: 0, brush: 0, t: 0, points: [[200, 10]] }])
  assert.deepEqual(await appendStrokes(id, pid, 0, oob), { error: 'bad_strokes' })
  assert.deepEqual(await appendStrokes(id, pid, 0, batch([stroke(0)]).slice(0, 5)), { error: 'bad_strokes' })
  assert.deepEqual(await appendStrokes(id, pid, 0, new Uint8Array(0)), { error: 'bad_strokes' })
  assert.deepEqual(await appendStrokes(id, pid, 0, new Uint8Array(40000)), { error: 'batch_too_big' })
  const many = encodeStrokes(Array.from({ length: 201 }, () => stroke(0, 10, 0, 2)), POSTCARD)
  assert.deepEqual(await appendStrokes(id, pid, 0, many), { error: 'batch_too_big' })
  assert.deepEqual(await appendStrokes(id, '00000000-0000-0000-0000-000000000000', 0, batch([stroke(0)])), { error: 'not_found' })
  assert.equal(await potCu(id, 0), before)
  const row = await queryOne<{ n: number }>(`select count(*)::int as n from painting_strokes where painting_id = $1`, [pid])
  assert.equal(row!.n, 0)
})

test('another member cannot paint on, undo or sign my canvas', async () => {
  const { pid } = await painter()
  const other = await painter()
  assert.deepEqual(await appendStrokes(other.id, pid, 0, batch([stroke(0)])), { error: 'not_found' })
  assert.deepEqual(await undoStrokes(other.id, pid, 0), { error: 'not_found' })
  assert.deepEqual(await signPainting(other.id, pid), { error: 'not_found' })
  assert.deepEqual(await scrapePainting(other.id, pid), { error: 'not_found' })
})

test('two concurrent appends with the same seq: one wins, one gets seq_conflict, the pot is charged once', async () => {
  const { id, pid } = await painter()
  const s = stroke(0)
  const rs = await Promise.all([appendStrokes(id, pid, 0, batch([s])), appendStrokes(id, pid, 0, batch([s]))])
  assert.equal(rs.filter((r) => 'seq' in r).length, 1)
  assert.equal(rs.filter((r) => 'error' in r && r.error === 'seq_conflict').length, 1)
  assert.equal(await potCu(id, 0), 5000 - cuOf(s))
})

test('undo refunds the pot when the recipe still matches, never below the undo floor', async () => {
  const { id, pid } = await painter()
  const ss = [stroke(0, 10), stroke(0, 30), stroke(0, 50)]
  await appendStrokes(id, pid, 0, batch(ss.slice(0, 2)))
  await appendStrokes(id, pid, 1, batch(ss.slice(2)))
  const full = await potCu(id, 0)
  assert.equal(full, 5000 - ss.reduce((n, s) => n + cuOf(s), 0))
  assert.deepEqual(await undoStrokes(id, pid, 4), { error: 'bad_truncate' })
  // Cut inside the first batch: the second goes, the first is rewritten with one stroke.
  const r = await undoStrokes(id, pid, 1)
  assert.ok('seq' in r, JSON.stringify(r))
  assert.equal(r.strokeCount, 1)
  assert.equal(r.seq, 1)
  assert.equal(r.pots[0]!.cu, 5000 - cuOf(ss[0]!))
  const left = await query<{ seq: number; data: Buffer }>(`select seq, data from painting_strokes where painting_id = $1`, [pid])
  assert.equal(left.length, 1)
  assert.deepEqual(new Uint8Array(left[0]!.data), batch([ss[0]!]))
  const p = await queryOne<{ stroke_count: number; bytes: number }>(`select stroke_count, bytes from paintings where id = $1`, [pid])
  assert.deepEqual(p, { stroke_count: 1, bytes: batch([ss[0]!]).length })
  // The seq is reusable after undo.
  assert.ok('seq' in (await appendStrokes(id, pid, 1, batch([ss[1]!]))))
  // Floor: scraping a pot raises it to the stroke count.
  await mixPot(id, 7, [[1, 1]], 5)
  await scrapePot(id, 7, 500)
  assert.deepEqual(await undoStrokes(id, pid, 1), { error: 'below_undo_floor' })
  assert.ok('seq' in (await undoStrokes(id, pid, 2))) // no-op at the floor
})

test('undo limits: at most 30 strokes back, and no refund into a pot that holds another recipe', async () => {
  const { id, pid } = await painter()
  const tiny = stroke(0, 10, 0, 2) // min cost 100 cu
  await appendStrokes(id, pid, 0, batch(Array.from({ length: 35 }, () => tiny)))
  assert.deepEqual(await undoStrokes(id, pid, 4), { error: 'below_undo_floor' })
  assert.ok('seq' in (await undoStrokes(id, pid, 5)))
  assert.equal(await potCu(id, 0), 4500)
  // Change the pot's recipe behind the painting's back (drained and re-mixed): the refund is lost.
  await appendStrokes(id, pid, 1, batch([tiny, tiny]))
  await query(`update paint_pots set recipe = '[[1,1]]'::jsonb where member_id = $1 and well = 0`, [id])
  const r = await undoStrokes(id, pid, 5)
  assert.ok('seq' in r)
  assert.equal(r.strokeCount, 5)
  assert.equal(await potCu(id, 0), 4300)
  const same = await queryOne<{ n: number }>(`select count(*)::int as n from painting_strokes where painting_id = $1`, [pid])
  assert.equal(same!.n, 1)
})

test('scrape canvas keeps the spent paint gone; sign only works on active paintings', async () => {
  const { id, pid } = await painter()
  await appendStrokes(id, pid, 0, batch([stroke(0)]))
  const spent = await potCu(id, 0)
  assert.deepEqual(await signPainting(id, pid, 'x'.repeat(41)), { error: 'bad_title' })
  assert.deepEqual(await signPainting(id, pid, '  Dusk  '), { ok: true })
  const row = await queryOne<{ status: string; title: string; signed_at: Date | null }>(
    `select status, title, signed_at from paintings where id = $1`,
    [pid],
  )
  assert.equal(row!.status, 'appraising')
  assert.equal(row!.title, 'Dusk')
  assert.ok(row!.signed_at)
  assert.deepEqual(await signPainting(id, pid), { error: 'not_active' })
  assert.deepEqual(await scrapePainting(id, pid), { error: 'not_active' })
  assert.deepEqual(await appendStrokes(id, pid, 1, batch([stroke(0)])), { error: 'not_active' })
  assert.deepEqual(await undoStrokes(id, pid, 0), { error: 'not_active' })
  assert.equal(await potCu(id, 0), spent)
})

test('scraping a canvas: status scraped, no refund, further strokes refused', async () => {
  const { id, pid } = await painter()
  await appendStrokes(id, pid, 0, batch([stroke(0)]))
  const spent = await potCu(id, 0)
  assert.deepEqual(await scrapePainting(id, pid), { ok: true })
  assert.equal((await queryOne<{ status: string }>(`select status from paintings where id = $1`, [pid]))!.status, 'scraped')
  assert.equal(await potCu(id, 0), spent)
  assert.deepEqual(await appendStrokes(id, pid, 1, batch([stroke(0)])), { error: 'not_active' })
})

// ---- render job ----

test('signing enqueues appraisal, writes auction-compatible features and renders idempotently', async () => {
  const { id, pid } = await painter()
  assert.ok('seq' in (await appendStrokes(id, pid, 0, batch([stroke(0), stroke(0, 40)]))))
  assert.deepEqual(await signPainting(id, pid), { ok: true })
  const jobs = await query<{ id: number; run_after: Date }>(
    `select id, run_after from jobs where kind = 'appraise_painting' and payload->>'paintingId' = $1`,
    [pid],
  )
  assert.equal(jobs.length, 1)
  assert.ok(jobs[0]!.run_after.getTime() <= Date.now() + 1000)
  const job = { id: jobs[0]!.id, kind: 'appraise_painting' as const, payload: { paintingId: pid }, attempts: 0 }
  const read = () => queryOne<AppraisalRow & {
    status: string; render_key: string; thumb_key: string; stroke_hash: Buffer; dhash: string; features: StoredFeatures
  }>(
    `select status, canvas_id, algo_version, features, quality, appraisal, render_key, thumb_key, stroke_hash, dhash::text
       from paintings where id = $1`,
    [pid],
  )
  await runJob(job)
  const row = (await read())!
  assert.equal(row.status, 'signed')
  assert.equal(row.render_key, `paintings/${pid}/render.png`)
  assert.equal(row.thumb_key, `paintings/${pid}/thumb.png`)
  assert.equal(row.stroke_hash.length, 32)
  assert.match(row.dhash, /^-?\d+$/)
  assert.equal(row.features.v, 1)
  assert.ok(row.features.tone?.meanL !== undefined)
  assert.equal(appraisalFromRow(row)?.a0, row.appraisal)
  const png = await getStorage().get(row.render_key)
  const meta = await sharp(png).metadata()
  assert.deepEqual([meta.width, meta.height], [320, 240])
  await runJob(job)
  assert.deepEqual(await read(), row)
})

test('an exact replay stays signed with zero quality even when its batch boundaries differ', async () => {
  const { id, pid } = await painter()
  const strokes = [stroke(0), stroke(0, 40)]
  assert.ok('seq' in (await appendStrokes(id, pid, 0, batch(strokes))))
  await signPainting(id, pid)
  await runJob({ id: 0, kind: 'appraise_painting', payload: { paintingId: pid }, attempts: 0 })

  await query('update wallets set balance = 20 where member_id = $1', [id])
  assert.ok('state' in (await buyPaint(id, 'canvas:postcard', 1)))
  const replay = await createPainting(id, 'postcard')
  assert.ok('paintingId' in replay)
  const copyId = replay.paintingId
  assert.ok('state' in (await mixPot(id, 0, [[0, 1]], 50)))
  assert.ok('seq' in (await appendStrokes(id, copyId, 0, batch([strokes[0]!]))))
  assert.ok('seq' in (await appendStrokes(id, copyId, 1, batch([strokes[1]!]))))
  await signPainting(id, copyId)
  await runJob({ id: 0, kind: 'appraise_painting', payload: { paintingId: copyId }, attempts: 0 })

  const first = await queryOne<{ stroke_hash: Buffer }>('select stroke_hash from paintings where id = $1', [pid])
  const copy = await queryOne<{ status: string; quality: number; stroke_hash: Buffer }>(
    'select status, quality, stroke_hash from paintings where id = $1',
    [copyId],
  )
  assert.equal(copy?.status, 'signed')
  assert.equal(copy.quality, 0)
  assert.deepEqual(copy.stroke_hash, first?.stroke_hash)
})

test('enqueue runAfter holds a job back; the default is now', async () => {
  const marker = randomBytes(6).toString('hex')
  await enqueue('seal_epoch', { marker, later: true }, new Date(Date.now() + 3_600_000))
  await enqueue('seal_epoch', { marker })
  const rows = await query<{ later: boolean; due: boolean }>(
    `select (payload ? 'later') as later, run_after <= now() as due from jobs where payload->>'marker' = $1`,
    [marker],
  )
  assert.equal(rows.length, 2)
  for (const r of rows) assert.equal(r.due, !r.later)
})

test('practice import: once per member, signed, display-only and never listable', async () => {
  const id = await member()
  const recipe = [[0, 1]] as [number, number][]
  const strokes: Stroke[] = [{ brush: 0, well: 0, t: 0, points: [[10, 10], [40, 12]] }]
  const data = encodeStrokes(strokes, { w: 160, h: 120 })
  const made = await importPracticePainting(id, 'postcard', [{ data, recipes: { '0': recipe } }])
  assert.ok('paintingId' in made, JSON.stringify(made))
  const row = await queryOne<{ origin: string; status: string; stroke_count: number; appraisal: number | null }>(
    `select origin, status, stroke_count, appraisal from paintings where id = $1`, [made.paintingId])
  assert.deepEqual(row, { origin: 'practice', status: 'signed', stroke_count: 1, appraisal: null })
  assert.deepEqual(await importPracticePainting(id, 'postcard', [{ data, recipes: { '0': recipe } }]), { error: 'already_imported' })
  assert.deepEqual(await importPracticePainting(await member(), 'postcard', [{ data, recipes: {} }]), { error: 'bad_strokes' })
  assert.deepEqual(await importPracticePainting(await member(), 'nope', [{ data, recipes: { '0': recipe } }]), { error: 'bad_canvas' })
})

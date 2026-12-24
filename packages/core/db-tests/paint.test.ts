import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { after, test } from 'node:test'
import { buy } from '../src/domain/wallet.ts'
import { deleteMember, signUp } from '../src/domain/members.ts'
import {
  appendStrokes,
  buyBasket,
  buyPaint,
  claimStarterKit,
  createPainting,
  getPaintState,
  importPracticePainting,
  mixPot,
  placeSignedPainting,
  scrapePainting,
  scrapePot,
  sellPaintingToSothebys,
  signPainting,
  SOTHEBYS_SALE_PRICE,
  undoStrokes,
} from '../src/domain/paint.ts'
import { getRoom, personalRoomFor } from '../src/domain/rooms.ts'
import { artworkImageKey, listPaintings, paintingsForSothebys } from '../src/domain/paint-read.ts'
import { encodeStrokes, type Stroke } from '../src/paint/strokes.ts'
import { PIGMENTS, tubeCu } from '../src/paint/pigments.ts'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { repoRoot } from '../src/infra/env.ts'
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

test('a paint is bought once and canvases add up, each debiting its price', async () => {
  const id = await member(100)
  const r = await buyPaint(id, 'tube:0', 3)
  assert.ok('state' in r)
  assert.deepEqual(r.state.tubes, { 0: 5 })
  assert.equal(await balanceOf(id), 90) // one tube lasts forever, so three cost one
  assert.ok('state' in (await buyPaint(id, 'tube:0', 1)))
  assert.equal(await balanceOf(id), 90) // already owned
  const c = await buyPaint(id, 'canvas:gallery2', 2)
  assert.ok('state' in c)
  assert.deepEqual(c.state.canvases, { gallery2: 2 })
  assert.equal(await balanceOf(id), 50)
  assert.deepEqual(await buyPaint(id, 'canvas:postcard2', 1), { error: 'unknown_item' }) // no longer sold
  assert.deepEqual(await buyPaint(id, 'tube:13', 1), { error: 'insufficient' }) // heritage tube: 60 stamps
})

test('a basket never charges for a paint already owned, or twice for the same one', async () => {
  const id = await member(200)
  assert.ok('state' in (await buyPaint(id, 'tube:0', 1)))
  const r = await buyBasket(id, [
    { item: 'tube:0', qty: 1 }, { item: 'tube:1', qty: 2 }, { item: 'tube:1', qty: 1 }, { item: 'canvas:gallery2', qty: 3 },
  ])
  assert.ok('state' in r, JSON.stringify(r))
  assert.equal(r.balance, 200 - 10 - 10 - 60)
  assert.deepEqual(r.state.tubes, { 0: 5, 1: 5 })
  assert.deepEqual(r.state.canvases, { gallery2: 3 })
})

test('blank canvases of the older sizes count as the one size and start it', async () => {
  const id = await member(0)
  await query(`insert into paint_canvases (member_id, canvas_id, count) values ($1, 'postcard', 1), ($1, 'study2', 1), ($1, 'gallery2', 1)`, [id])
  assert.deepEqual((await getPaintState(id)).canvases, { gallery2: 3 })
  const first = await createPainting(id, 'postcard2')
  assert.ok('paintingId' in first)
  assert.equal(first.canvasId, 'gallery2')
  assert.deepEqual(first.state.canvases, { gallery2: 2 })
  const second = await createPainting(id, 'gallery2') // from an older blank
  assert.ok('paintingId' in second)
  assert.deepEqual(second.state.canvases, { gallery2: 1 })
  const row = await queryOne<{ canvas_id: string }>('select canvas_id from paintings where id = $1', [second.paintingId])
  assert.equal(row!.canvas_id, 'gallery2')
})

test('buy without enough stamps, or with bad input, changes nothing', async () => {
  const id = await member(5)
  assert.deepEqual(await buyPaint(id, 'tube:0', 1), { error: 'insufficient' })
  assert.deepEqual(await buyPaint(id, 'canvas:gallery2', 1), { error: 'insufficient' })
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
  const id = await member(20)
  const results = await Promise.all([buyPaint(id, 'canvas:gallery2', 1), buyPaint(id, 'canvas:gallery2', 1)])
  assert.equal(results.filter((r) => 'state' in r).length, 1)
  assert.equal(results.filter((r) => 'error' in r && r.error === 'insufficient').length, 1)
  assert.equal(await balanceOf(id), 0)
  assert.equal((await getPaintState(id)).canvases.gallery2, 1)
})

test('starter kit is free and once only', async () => {
  const id = await member(0)
  const r = await claimStarterKit(id)
  assert.ok('state' in r)
  assert.deepEqual(r.state.tubes, { 0: 5, 1: 5, 2: 5, 3: 5, 4: 5 })
  assert.deepEqual(r.state.canvases, { gallery2: 1 })
  assert.equal(r.state.starterKitClaimed, true)
  assert.deepEqual(await claimStarterKit(id), { error: 'already_claimed' })
  const again = await Promise.all([claimStarterKit(id), claimStarterKit(id)])
  assert.ok(again.every((x) => 'error' in x))
  const s = await getPaintState(id)
  assert.deepEqual(s.tubes, r.state.tubes)
  assert.deepEqual(s.canvases, { gallery2: 1 })
  assert.equal(await balanceOf(id), 0)
})

test('extra easels are not sold any more', async () => {
  const id = await member(500)
  assert.deepEqual(await buy(id, 'easel:3'), { error: 'unknown_item' })
  assert.deepEqual(await buyBasket(id, [{ item: 'easel:3', qty: 1 }]), { error: 'unknown_item' })
  assert.equal(await balanceOf(id), 500)
})

test('extra easels already bought are paid back once and leave the room', async () => {
  const sql = await readFile(join(repoRoot, 'packages/core/schema/zz_easel_refund.sql'), 'utf8')
  const id = await member(40)
  const given = await member(7) // an admin unlock gave its easel for nothing
  const other = await member(9)
  const room = await personalRoomFor(id)
  const before = (await getRoom(room.slug))!
  const chair = { id: 'my-chair', kind: 'prop', ref: 'chair', zone: 'floor', x: 5 }
  const easel = { id: 'my-easel', kind: 'prop', ref: 'easel-3', zone: 'floor', x: 8.5 }
  await query('update rooms set draft = draft || $2::jsonb, published = published || $3::jsonb where slug = $1',
    [room.slug, JSON.stringify([easel, chair]), JSON.stringify([easel])])
  await query(`insert into wallet_items (member_id, item_id, price) values
    ($1, 'easel:3', 150), ($1, 'easel:4', 300), ($1, 'prop:chair', 12), ($2, 'easel:3', 0)`, [id, given])
  for (let run = 0; run < 2; run++) {
    await query(sql)
    assert.equal(await balanceOf(id), 40 + 450)
    assert.equal(await balanceOf(given), 7)
    assert.equal(await balanceOf(other), 9)
    const after = (await getRoom(room.slug))!
    assert.deepEqual(after.draft, [...before.draft, chair])
    assert.deepEqual(after.published, before.published)
    assert.equal(after.draftVersion, before.draftVersion + 1) // an open editor reloads; the second run touches nothing
  }
  const left = await query<{ item_id: string }>(`select item_id from wallet_items where member_id = any($1::uuid[]) and item_id like 'easel:%'`, [[id, given]])
  assert.deepEqual(left, [])
  assert.ok(await queryOne(`select 1 from wallet_items where member_id = $1 and item_id = 'prop:chair'`, [id]))
})

test('mix needs owned pigments, sets a reduced well and never touches the tubes', async () => {
  const id = await member(0)
  await claimStarterKit(id)
  const r = await mixPot(id, 2, [[2, 4], [0, 2]], 20) // 2:1 Blue:Lemon, reduces to 0:1,2:2; units is ignored
  assert.ok('state' in r)
  assert.deepEqual(r.state.tubes, { 0: 5, 1: 5, 2: 5, 3: 5, 4: 5 })
  assert.deepEqual(r.state.pots, { 2: { recipe: [[0, 1], [2, 2]] } })
  // Mixing again overwrites the well.
  const t = await mixPot(id, 2, [[1, 1]])
  assert.ok('state' in t)
  assert.deepEqual(t.state.pots, { 2: { recipe: [[1, 1]] } })
})

test('mix errors change nothing: no_paint, bad input', async () => {
  const id = await member(0)
  await claimStarterKit(id)
  await mixPot(id, 0, [[0, 1]])
  const before = await getPaintState(id)
  assert.deepEqual(await mixPot(id, 5, [[7, 1]]), { error: 'no_paint' }) // no tube row at all
  assert.deepEqual(await mixPot(id, 5, [[0, 1], [7, 1]]), { error: 'no_paint' }) // one pigment missing is enough
  assert.deepEqual(await mixPot(id, 5, [[0, 1], [0, 2]]), { error: 'bad_recipe' })
  assert.deepEqual(await mixPot(id, 120, [[0, 1]]), { error: 'bad_well' })
  assert.ok('state' in (await mixPot(id, 119, [[0, 9], [1, 1], [2, 1], [3, 1], [4, 1]])), 'the last color of a full palette, five paints in it')
  assert.ok('state' in (await scrapePot(id, 119)))
  const after = await getPaintState(id)
  assert.deepEqual(after.pots, before.pots)
  assert.deepEqual(after.tubes, before.tubes)
})

test('scrape pot empties the well, needs no proof, and leaves tubes and undo alone', async () => {
  const id = await member(0)
  await claimStarterKit(id)
  await mixPot(id, 4, [[3, 1]])
  const painting = await queryOne<{ id: string }>(
    `insert into paintings (painter_id, canvas_id, stroke_count) values ($1, 'postcard', 7) returning id`,
    [id],
  )
  assert.deepEqual(await scrapePot(id, 9), { error: 'empty' })
  assert.deepEqual(await scrapePot(id, 120), { error: 'bad_well' })
  const r = await scrapePot(id, 4, 12345) // a stale lostCu is ignored
  assert.ok('state' in r)
  assert.deepEqual(r.state.pots, {})
  assert.equal(r.state.tubes[3], 5)
  const floor = await queryOne<{ undo_floor: number }>(`select undo_floor from paintings where id = $1`, [painting!.id])
  assert.equal(floor!.undo_floor, 0)
  assert.ok('state' in (await mixPot(id, 4, [[0, 1]])))
})

test('deleting a member cascades to every paint table', async () => {
  const id = await member(100)
  await claimStarterKit(id)
  await mixPot(id, 0, [[0, 1]])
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

const POSTCARD = { w: 640, h: 480 }
/** A brush-24 stroke of 100 px. */
const stroke = (well: number, x = 10, brush = 3, len = 100): Stroke => ({ well, brush, t: 5, points: [[x, 10], [x, 10 + len]] })
const batch = (strokes: Stroke[]) => encodeStrokes(strokes, POSTCARD)

/** A member with the starter kit, a Lemon well 0 (recipe [[0,1]]) and one open postcard. */
async function painter(): Promise<{ id: string; pid: string }> {
  const id = await member(0)
  await claimStarterKit(id)
  assert.ok('state' in (await mixPot(id, 0, [[0, 1]])))
  const r = await createPainting(id, 'gallery2')
  assert.ok('paintingId' in r, JSON.stringify(r))
  return { id, pid: r.paintingId }
}

const usesOf = async (id: string, pigment: number) =>
  (await getPaintState(id)).tubes[pigment] ?? 0

test('create consumes a canvas and needs one; any number can be in progress', async () => {
  const id = await member(200)
  assert.deepEqual(await createPainting(id, 'huge'), { error: 'bad_canvas' })
  assert.deepEqual(await createPainting(id, 'gallery2'), { error: 'no_canvas' })
  await buyPaint(id, 'canvas:gallery2', 4)
  for (let left = 3; left >= 0; left--) {
    const made = await createPainting(id, 'gallery2')
    assert.ok('paintingId' in made)
    assert.equal(made.state.canvases.gallery2 ?? 0, left)
  }
  assert.deepEqual(await createPainting(id, 'gallery2'), { error: 'no_canvas' })
  assert.equal((await listPaintings(id)).active.length, 4)
})

test('two concurrent creates with one canvas left: one wins', async () => {
  const id = await member(200)
  await buyPaint(id, 'canvas:gallery2', 1)
  const rs = await Promise.all([createPainting(id, 'gallery2'), createPainting(id, 'gallery2')])
  assert.equal(rs.filter((r) => 'paintingId' in r).length, 1)
  assert.equal(rs.filter((r) => 'error' in r && r.error === 'no_canvas').length, 1)
})

test('Sothebys buys a finished painting from the wall and pays exactly once', async () => {
  const id = await member(200)
  const other = await member()
  const room = await personalRoomFor(id)
  const price = SOTHEBYS_SALE_PRICE
  await buyPaint(id, 'canvas:gallery2', 2)
  const draft = await createPainting(id, 'gallery2')
  const finished = await createPainting(id, 'gallery2')
  assert.ok('paintingId' in draft && 'paintingId' in finished)
  assert.deepEqual(await signPainting(id, finished.paintingId, 'Sunny Hills', { x: 9, y: 2 }), { ok: true })
  assert.deepEqual(await paintingsForSothebys(id), [{ id: finished.paintingId, title: 'Sunny Hills' }])
  assert.deepEqual(await sellPaintingToSothebys(id, draft.paintingId, price), { error: 'not_found' })
  assert.deepEqual(await sellPaintingToSothebys(other, finished.paintingId, price), { error: 'not_found' })
  assert.deepEqual(await sellPaintingToSothebys(id, finished.paintingId, price - 1), { error: 'price_changed' })

  const balance = async () => (await queryOne<{ balance: number }>('select balance from wallets where member_id = $1', [id]))!.balance
  const before = await balance()
  const sale = () => sellPaintingToSothebys(id, finished.paintingId, price)
  assert.deepEqual(await Promise.all([sale(), sale()]), [{ price }, { price }])
  assert.equal(await balance(), before + price)
  assert.deepEqual(await paintingsForSothebys(id), [])
  assert.deepEqual((await listPaintings(id)).portfolio, [])
  const saved = (await getRoom(room.slug))!
  assert.ok([...saved.draft, ...saved.published].every((p) => p.ref !== `art:${finished.paintingId}`))
  const owner = await queryOne('select status, owner_id, owner_npc from paintings where id = $1', [finished.paintingId])
  assert.deepEqual(owner, { status: 'sold', owner_id: null, owner_npc: 'sothebys' })

  // A painting sold before its preview was ready still renders for the seller's receipt.
  const job = await queryOne<{ id: number }>(
    "select id from jobs where kind = 'render_painting' and payload->>'paintingId' = $1",
    [finished.paintingId],
  )
  assert.ok(job)
  await runJob({ id: job.id, kind: 'render_painting', payload: { paintingId: finished.paintingId }, attempts: 0 })
  assert.ok(await artworkImageKey(finished.paintingId, id, false))
  assert.equal(await artworkImageKey(finished.paintingId, other, false), null)
  assert.equal(await artworkImageKey(finished.paintingId, null, false), null)
})

test('24 finished paintings are the most, hung ones included; one sold makes room for the next', async () => {
  const id = await member(100)
  const room = await personalRoomFor(id)
  const draftOnly = { id: 'draft-only', kind: 'prop', ref: 'shelf', zone: 'wall', x: 7, y: 1.3 }
  const cabinet = { id: 'cabinet', kind: 'prop', ref: 'cabinet', zone: 'floor', x: 3 }
  await query('update rooms set draft = draft || $2::jsonb where slug = $1', [room.slug, JSON.stringify([draftOnly, cabinet])])
  await buyPaint(id, 'canvas:gallery2', 3)
  for (const status of ['listed', 'sold', 'scraped']) {
    await query(`insert into paintings (painter_id, owner_id, canvas_id, status) values ($1, $1, 'postcard', $2)`, [id, status])
  }
  for (let i = 0; i < 22; i++) {
    await query(`insert into paintings (painter_id, owner_id, canvas_id, status) values ($1, $1, 'postcard', $2)`, [
      id, i % 2 ? 'signed' : 'appraising',
    ])
  }
  const last = await createPainting(id, 'gallery2')
  assert.ok('paintingId' in last)
  assert.deepEqual(await signPainting(id, last.paintingId), { ok: true }) // the 23rd

  const next = await createPainting(id, 'gallery2')
  assert.ok('paintingId' in next)
  assert.deepEqual(await signPainting(id, next.paintingId, undefined, { x: 0, y: 2 }), { error: 'bad_wall_spot' })
  assert.deepEqual(await signPainting(id, next.paintingId, undefined, { x: 7, y: 1.3 }), { error: 'wall_busy' }) // on the shelf
  assert.deepEqual(await signPainting(id, next.paintingId, undefined, { x: 3, y: 0.4 }), { error: 'wall_busy' }) // behind the cabinet
  assert.deepEqual(await signPainting(id, next.paintingId, 'Direct to the wall', { x: 9, y: 2 }), { ok: true }) // the 24th, hung

  const extra = await createPainting(id, 'gallery2')
  assert.ok('paintingId' in extra)
  assert.deepEqual(await signPainting(id, extra.paintingId), { error: 'portfolio_full' })
  assert.deepEqual(await signPainting(id, extra.paintingId, undefined, { x: 12, y: 2 }), { error: 'portfolio_full' })
  assert.equal((await listPaintings(id)).active.length, 1) // still there to finish later
  const saved = (await getRoom(room.slug))!
  assert.ok(saved.draft.some((p) => p.id === 'draft-only'))
  assert.ok(!saved.published.some((p) => p.id === 'draft-only'))
  assert.ok(saved.published.some((p) => p.ref === `art:${next.paintingId}`))

  await query("update paintings set render_key = 'test-art.png' where id = $1", [next.paintingId])
  assert.equal(await artworkImageKey(next.paintingId, id, false), 'test-art.png')
  assert.equal(await artworkImageKey(next.paintingId, null, false), null)

  assert.deepEqual(await placeSignedPainting(id, next.paintingId, null), { ok: true }) // off the wall is always fine
  assert.deepEqual(await sellPaintingToSothebys(id, last.paintingId, SOTHEBYS_SALE_PRICE), { price: SOTHEBYS_SALE_PRICE })
  assert.deepEqual(await signPainting(id, extra.paintingId), { ok: true })
})

test('strokes never debit paint, snapshot the recipe and advance seq', async () => {
  const { id, pid } = await painter()
  const a = stroke(0)
  const b = stroke(0, 40, 2, 50)
  const r = await appendStrokes(id, pid, 0, batch([a, b]))
  assert.ok('seq' in r, JSON.stringify(r))
  assert.equal(r.seq, 1)
  assert.equal(r.strokeCount, 2)
  assert.deepEqual(r.pots, { 0: { recipe: [[0, 1]] } })
  assert.equal(await usesOf(id, 0), 5)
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
  // Lots of ink in one painting costs nothing.
  assert.ok('seq' in (await appendStrokes(id, pid, 2, batch(Array.from({ length: 100 }, () => a)))))
  assert.equal(await usesOf(id, 0), 5)
})

test('watered-down and eraser strokes are saved; the eraser needs no paint and is stored without a recipe', async () => {
  const { id, pid } = await painter()
  const points: Stroke['points'] = [[20, 20], [60, 40]]
  const water: Stroke = { well: 0, brush: 30, opacity: 40, t: 0, points }
  const eraser: Stroke = { well: 127, brush: 75, t: 0, points }
  assert.ok('seq' in (await appendStrokes(id, pid, 0, batch([water, eraser]))))
  const row = await queryOne<{ recipes: unknown }>('select recipes from painting_strokes where painting_id = $1', [pid])
  assert.deepEqual(row!.recipes, { 0: [[0, 1]] })
  assert.ok('seq' in (await undoStrokes(id, pid, 1)))
  assert.ok('seq' in (await appendStrokes(id, pid, 1, batch([eraser]))))
  const guest = await importPracticePainting(await member(), 'gallery2', [
    { data: encodeStrokes([water, eraser]), recipes: { '0': [[0, 1]] } }, { data: encodeStrokes([eraser]), recipes: {} },
  ])
  assert.ok('paintingId' in guest, JSON.stringify(guest))
})

test('a batch on an empty well, or a malformed one, changes nothing', async () => {
  const { id, pid } = await painter()
  assert.deepEqual(await appendStrokes(id, pid, 0, batch([stroke(0), stroke(1)])), { error: 'no_paint', well: 1 })
  // Out of canvas bounds (valid u16 but outside 640x480), truncated bytes, empty and oversize input.
  const oob = encodeStrokes([{ well: 0, brush: 0, t: 0, points: [[700, 10]] }])
  assert.deepEqual(await appendStrokes(id, pid, 0, oob), { error: 'bad_strokes' })
  assert.deepEqual(await appendStrokes(id, pid, 0, batch([stroke(0)]).slice(0, 5)), { error: 'bad_strokes' })
  assert.deepEqual(await appendStrokes(id, pid, 0, new Uint8Array(0)), { error: 'bad_strokes' })
  assert.deepEqual(await appendStrokes(id, pid, 0, new Uint8Array(40000)), { error: 'batch_too_big' })
  const many = encodeStrokes(Array.from({ length: 201 }, () => stroke(0, 10, 0, 2)), POSTCARD)
  assert.deepEqual(await appendStrokes(id, pid, 0, many), { error: 'batch_too_big' })
  assert.deepEqual(await appendStrokes(id, '00000000-0000-0000-0000-000000000000', 0, batch([stroke(0)])), { error: 'not_found' })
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

test('two concurrent appends with the same seq: one wins, one gets seq_conflict, nothing is spent', async () => {
  const { id, pid } = await painter()
  const s = stroke(0)
  const rs = await Promise.all([appendStrokes(id, pid, 0, batch([s])), appendStrokes(id, pid, 0, batch([s]))])
  assert.equal(rs.filter((r) => 'seq' in r).length, 1)
  assert.equal(rs.filter((r) => 'error' in r && r.error === 'seq_conflict').length, 1)
  assert.equal(await usesOf(id, 0), 5)
})

test('undo cuts strokes and rewrites a split batch, never below the undo floor, and refunds nothing', async () => {
  const { id, pid } = await painter()
  const ss = [stroke(0, 10), stroke(0, 30), stroke(0, 50)]
  await appendStrokes(id, pid, 0, batch(ss.slice(0, 2)))
  await appendStrokes(id, pid, 1, batch(ss.slice(2)))
  assert.deepEqual(await undoStrokes(id, pid, 4), { error: 'bad_truncate' })
  // Cut inside the first batch: the second goes, the first is rewritten with one stroke.
  const r = await undoStrokes(id, pid, 1)
  assert.ok('seq' in r, JSON.stringify(r))
  assert.equal(r.strokeCount, 1)
  assert.equal(r.seq, 1)
  assert.equal(await usesOf(id, 0), 5)
  const left = await query<{ seq: number; data: Buffer }>(`select seq, data from painting_strokes where painting_id = $1`, [pid])
  assert.equal(left.length, 1)
  assert.deepEqual(new Uint8Array(left[0]!.data), batch([ss[0]!]))
  const p = await queryOne<{ stroke_count: number; bytes: number }>(`select stroke_count, bytes from paintings where id = $1`, [pid])
  assert.deepEqual(p, { stroke_count: 1, bytes: batch([ss[0]!]).length })
  // The seq is reusable after undo.
  assert.ok('seq' in (await appendStrokes(id, pid, 1, batch([ss[1]!]))))
  await query('update paintings set undo_floor = stroke_count where id = $1', [pid])
  assert.deepEqual(await undoStrokes(id, pid, 1), { error: 'below_undo_floor' })
  assert.ok('seq' in (await undoStrokes(id, pid, 2))) // no-op at the floor
})

test('undo limits: at most 30 strokes back', async () => {
  const { id, pid } = await painter()
  const tiny = stroke(0, 10, 0, 2)
  await appendStrokes(id, pid, 0, batch(Array.from({ length: 35 }, () => tiny)))
  assert.deepEqual(await undoStrokes(id, pid, 4), { error: 'below_undo_floor' })
  assert.ok('seq' in (await undoStrokes(id, pid, 5)))
  await appendStrokes(id, pid, 1, batch([tiny, tiny]))
  const r = await undoStrokes(id, pid, 5)
  assert.ok('seq' in r)
  assert.equal(r.strokeCount, 5)
  const same = await queryOne<{ n: number }>(`select count(*)::int as n from painting_strokes where painting_id = $1`, [pid])
  assert.equal(same!.n, 1)
  assert.equal(await usesOf(id, 0), 5)
})

test('sign only works on active paintings and uses up no paint', async () => {
  const { id, pid } = await painter()
  await appendStrokes(id, pid, 0, batch([stroke(0)]))
  assert.deepEqual(await signPainting(id, pid, 'x'.repeat(41)), { error: 'bad_title' })
  assert.equal(await usesOf(id, 0), 5)
  assert.deepEqual(await signPainting(id, pid, '  Dusk  '), { ok: true })
  assert.equal(await usesOf(id, 0), 5)
  assert.deepEqual(await signPainting(id, pid), { error: 'not_active' })
  assert.deepEqual(await scrapePainting(id, pid), { error: 'not_active' })
  assert.deepEqual(await appendStrokes(id, pid, 1, batch([stroke(0)])), { error: 'not_active' })
  assert.deepEqual(await undoStrokes(id, pid, 0), { error: 'not_active' })
  assert.equal(await usesOf(id, 0), 5)
})

test('scraping a canvas costs nothing and refuses further strokes', async () => {
  const { id, pid } = await painter()
  await appendStrokes(id, pid, 0, batch([stroke(0)]))
  assert.deepEqual(await scrapePainting(id, pid), { ok: true })
  assert.equal((await queryOne<{ status: string }>(`select status from paintings where id = $1`, [pid]))!.status, 'scraped')
  assert.equal(await usesOf(id, 0), 5)
  assert.deepEqual(await appendStrokes(id, pid, 1, batch([stroke(0)])), { error: 'not_active' })
})

test('paint never runs out: a tube at zero uses still mixes, paints and signs', async () => {
  const { id, pid } = await painter()
  await query('update paint_tubes set uses = 0 where member_id = $1', [id])
  assert.equal(await usesOf(id, 0), 5)
  assert.ok('state' in (await mixPot(id, 1, [[0, 1], [1, 1]])))
  assert.ok('seq' in (await appendStrokes(id, pid, 0, batch([stroke(0, 10), stroke(1, 30)]))))
  assert.deepEqual(await signPainting(id, pid), { ok: true })
  assert.equal(await usesOf(id, 0), 5)
  assert.equal(await usesOf(id, 1), 5)
})

test('the uses backfill converts leftover cu once and is safe to re-run', async () => {
  const id = await member(0)
  await query(
    `insert into paint_tubes (member_id, pigment_id, cu, uses) values ($1, 0, 10000, 0), ($1, 3, 2001, 0), ($1, 13, 5000, 0), ($1, 14, 1, 2)`,
    [id],
  )
  const sql = await readFile(join(repoRoot, 'packages/core/schema/paint.sql'), 'utf8')
  await query(sql)
  await query(sql)
  const rows = await query<{ pigment_id: number; cu: number; uses: number }>(
    `select pigment_id, cu, uses from paint_tubes where member_id = $1 order by pigment_id`,
    [id],
  )
  // ceil(cu * 5 / tube_cu): a full tube = 5, 2001 of 10000 = 2, a full 50-unit tube = 5, 1 of 5000 adds 1.
  assert.deepEqual(rows, [
    { pigment_id: 0, cu: 0, uses: 5 },
    { pigment_id: 3, cu: 0, uses: 2 },
    { pigment_id: 13, cu: 0, uses: 5 },
    { pigment_id: 14, cu: 0, uses: 3 },
  ])
})

test('the backfill CASE matches the pigment catalogue tube sizes', async () => {
  const sql = await readFile(join(repoRoot, 'packages/core/schema/paint.sql'), 'utf8')
  const small = PIGMENTS.filter((p) => tubeCu(p) === 5000).map((p) => p.id)
  assert.deepEqual(small, [13, 14, 15, 16])
  assert.ok(PIGMENTS.every((p) => tubeCu(p) === 5000 || tubeCu(p) === 10000))
  assert.ok(sql.includes('pigment_id between 13 and 16'))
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
  assert.deepEqual([meta.width, meta.height], [1280, 960])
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
  assert.ok('state' in (await buyPaint(id, 'canvas:gallery2', 1)))
  const replay = await createPainting(id, 'gallery2')
  assert.ok('paintingId' in replay)
  const copyId = replay.paintingId
  assert.ok('state' in (await mixPot(id, 0, [[0, 1]])))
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
  const data = encodeStrokes(strokes, { w: 320, h: 240 })
  const made = await importPracticePainting(id, 'postcard2', [{ data, recipes: { '0': recipe } }])
  assert.ok('paintingId' in made, JSON.stringify(made))
  const row = await queryOne<{ origin: string; status: string; stroke_count: number; appraisal: number | null }>(
    `select origin, status, stroke_count, appraisal from paintings where id = $1`, [made.paintingId])
  assert.deepEqual(row, { origin: 'practice', status: 'signed', stroke_count: 1, appraisal: null })
  assert.deepEqual(await importPracticePainting(id, 'postcard2', [{ data, recipes: { '0': recipe } }]), { error: 'already_imported' })
  assert.deepEqual(await importPracticePainting(await member(), 'postcard2', [{ data, recipes: {} }]), { error: 'bad_strokes' })
  assert.deepEqual(await importPracticePainting(await member(), 'nope', [{ data, recipes: { '0': recipe } }]), { error: 'bad_canvas' })
})

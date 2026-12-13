import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { after, test } from 'node:test'
import { signUp } from '../src/domain/members.ts'
import {
  MAX_LOTS_PER_WEEK,
  appraisalFromRow,
  auctionStateFor,
  closeLot,
  createLot,
  ensureAuctionCloses,
  listNotes,
  markNotesSeen,
  reservePresetFor,
  toStoredFeatures,
  withdrawLot,
} from '../src/domain/auction.ts'
import { closePool, query, queryOne } from '../src/infra/db.ts'
import type { Painting } from '../src/paint/analyze.ts'
import { appraise, type Appraisal } from '../src/paint/price.ts'
import { RESERVE_FACTOR, WEEKLY_ALLOWANCE, appraisalRange } from '../src/paint/resolve.ts'

after(() => closePool())

const HAND = new URL('../src/paint/fixtures/hand/autumn-tree.json', import.meta.url)
const APPRAISAL: Appraisal = appraise(JSON.parse(readFileSync(HAND, 'utf8')) as Painting)
const TONE = { coolShare: 0.2, meanL: 0.6, chroma: 0.4 }

async function member(balance = 0): Promise<string> {
  const result = await signUp(`auction-${randomBytes(8).toString('hex')}@example.test`, 'correct horse')
  assert.ok('member' in result, `sign-up failed: ${JSON.stringify(result)}`)
  const id = result.member.id
  await query(
    `insert into wallets (member_id, balance) values ($1, $2)
     on conflict (member_id) do update set balance = excluded.balance`,
    [id, balance],
  )
  return id
}

/** A signed, appraised painting owned by `owner`, written the way the appraise job will write it. */
async function painting(owner: string, over: { status?: string; features?: unknown; quality?: number | null } = {}): Promise<string> {
  const features = over.features === undefined ? toStoredFeatures(APPRAISAL, TONE) : over.features
  const row = await queryOne<{ id: string }>(
    `insert into paintings (painter_id, owner_id, canvas_id, status, title, features, quality, appraisal, algo_version, signed_at)
     values ($1, $1, $2, $3, 'Autumn Tree', $4::jsonb, $5, $6, $7, now())
     returning id`,
    [
      owner,
      APPRAISAL.canvas,
      over.status ?? 'signed',
      features === null ? null : JSON.stringify(features),
      over.quality === undefined ? APPRAISAL.q : over.quality,
      APPRAISAL.a0,
      APPRAISAL.algoVersion,
    ],
  )
  return row!.id
}

const balanceOf = async (id: string) =>
  (await queryOne<{ balance: number }>(`select balance from wallets where member_id = $1`, [id]))!.balance
const paintingRow = async (id: string) =>
  (await queryOne<{ status: string; owner_id: string | null; owner_npc: string | null }>(
    `select status, owner_id, owner_npc from paintings where id = $1`,
    [id],
  ))!
const lotRow = async (id: string) =>
  (await queryOne<{
    status: string
    reserve: number
    appraisal: number
    price: number | null
    buyer_profile: string | null
    commission: number | null
    payout: number | null
    demand: number | null
    closed_at: Date | null
  }>(`select * from auction_lots where id = $1`, [id]))!
const makeDue = (lotId: string) => query(`update auction_lots set closes_at = now() - interval '1 minute' where id = $1`, [lotId])
const closeJobs = async (lotId: string) =>
  (await queryOne<{ n: number }>(
    `select count(*)::int as n from jobs
      where kind = 'close_auction' and status in ('pending', 'running') and payload->>'lotId' = $1`,
    [lotId],
  ))!.n

async function listed(seller: string, reserve: 'none' | 'fair' | 'firm' | 'proud' = 'none'): Promise<{ paintingId: string; lotId: string }> {
  const paintingId = await painting(seller)
  const r = await createLot(seller, paintingId, reserve)
  assert.ok(r.ok, `listing failed: ${JSON.stringify(r)}`)
  return { paintingId, lotId: r.lotId }
}

test('stored features round-trip to the same appraisal, and bad rows decode to null', () => {
  assert.ok(APPRAISAL.listable, 'fixture painting should be listable')
  const stored = JSON.parse(JSON.stringify(toStoredFeatures(APPRAISAL, TONE)))
  assert.equal(stored.v, 1)
  assert.deepEqual(stored.tone, TONE)
  const row = { features: stored, quality: APPRAISAL.q, appraisal: APPRAISAL.a0, algo_version: APPRAISAL.algoVersion, canvas_id: APPRAISAL.canvas }
  assert.deepEqual(appraisalFromRow(row), APPRAISAL)
  assert.equal(toStoredFeatures(APPRAISAL).tone, undefined)

  assert.equal(appraisalFromRow({ ...row, features: null }), null)
  assert.equal(appraisalFromRow({ ...row, features: { ...stored, v: 2 } }), null)
  assert.equal(appraisalFromRow({ ...row, appraisal: null }), null)
  assert.equal(appraisalFromRow({ ...row, quality: null }), null)
  assert.equal(appraisalFromRow({ ...row, features: { v: 1 } }), null)
  assert.equal(appraisalFromRow({ ...row, quality: 0.05 })!.listable, false)
})

test('stored features survive the database: the row read back decodes', async () => {
  const seller = await member()
  const id = await painting(seller)
  const row = await queryOne<{ features: unknown; quality: number; appraisal: number; algo_version: number; canvas_id: string }>(
    `select features, quality, appraisal, algo_version, canvas_id from paintings where id = $1`,
    [id],
  )
  const a = appraisalFromRow(row!)
  assert.ok(a)
  assert.equal(a.a0, APPRAISAL.a0)
  assert.ok(Math.abs(a.q - APPRAISAL.q) < 1e-6) // quality is a real column
  assert.deepEqual(a.norm, APPRAISAL.norm)
  assert.equal(a.costBasis, APPRAISAL.costBasis)
})

test('reserve preset is recovered from the stored reserve price', () => {
  for (const a0 of [7, 120, 333, 700]) {
    for (const preset of ['none', 'fair', 'firm', 'proud'] as const) {
      assert.equal(reservePresetFor(Math.round(RESERVE_FACTOR[preset] * a0), a0), preset)
    }
  }
})

test('listing puts the lot on the block and enqueues its close at closes_at', async () => {
  const seller = await member()
  const paintingId = await painting(seller)
  const r = await createLot(seller, paintingId, 'firm')
  assert.ok(r.ok)
  assert.equal(r.reserve, Math.round(RESERVE_FACTOR.firm * APPRAISAL.a0))
  const lot = await lotRow(r.lotId)
  assert.equal(lot.status, 'open')
  assert.equal(lot.reserve, r.reserve)
  assert.equal(lot.appraisal, APPRAISAL.a0)
  const hours = (r.closesAt.getTime() - Date.now()) / 3_600_000
  assert.ok(hours > 23.9 && hours <= 24.01, `window ${hours} h`)
  assert.equal((await paintingRow(paintingId)).status, 'listed')
  const job = await queryOne<{ run_after: Date }>(
    `select run_after from jobs where kind = 'close_auction' and payload->>'lotId' = $1`,
    [r.lotId],
  )
  assert.equal(job!.run_after.getTime(), r.closesAt.getTime())
})

test('listing refusals', async () => {
  const seller = await member()
  const other = await member()
  const good = await painting(seller)

  assert.deepEqual(await createLot(seller, good, 'cheap' as never), { ok: false, reason: 'bad_reserve' })
  assert.deepEqual(await createLot(seller, 'nope', 'none'), { ok: false, reason: 'not_found' })
  assert.deepEqual(await createLot(other, good, 'none'), { ok: false, reason: 'not_found' })
  assert.deepEqual(await createLot(seller, await painting(seller, { status: 'active' }), 'none'), { ok: false, reason: 'not_signed' })
  assert.deepEqual(await createLot(seller, await painting(seller, { features: null }), 'none'), { ok: false, reason: 'not_appraised' })
  assert.deepEqual(await createLot(seller, await painting(seller, { features: { v: 2 } }), 'none'), { ok: false, reason: 'not_appraised' })
  assert.deepEqual(await createLot(seller, await painting(seller, { quality: 0.05 }), 'none'), { ok: false, reason: 'not_listable' })

  // Hung in a room (draft or published) as art:<id>.
  const hungDraft = await painting(other)
  const hungPublished = await painting(other)
  await query(
    `insert into rooms (slug, theme, kind, owner_member_id, draft, published)
     values ($1, 'hall', 'personal', $2, $3::jsonb, $4::jsonb)
     on conflict do nothing`,
    [`room-${randomBytes(5).toString('hex')}`, other, '[]', '[]'],
  )
  await query(`update rooms set draft = $2::jsonb, published = $3::jsonb where owner_member_id = $1`, [
    other,
    JSON.stringify([{ id: 'p1', kind: 'painting', ref: `art:${hungDraft}`, zone: 'wall', x: 1 }]),
    JSON.stringify([{ id: 'p2', kind: 'painting', ref: `art:${hungPublished}`, zone: 'wall', x: 2 }]),
  ])
  assert.deepEqual(await createLot(other, hungDraft, 'none'), { ok: false, reason: 'hung' })
  assert.deepEqual(await createLot(other, hungPublished, 'none'), { ok: false, reason: 'hung' })
  assert.equal((await paintingRow(hungDraft)).status, 'signed')

  // Two open lots at most.
  assert.ok((await createLot(seller, good, 'none')).ok)
  assert.ok((await createLot(seller, await painting(seller), 'none')).ok)
  assert.deepEqual(await createLot(seller, await painting(seller), 'none'), { ok: false, reason: 'too_many_open' })

  // Six lots in seven days at most (withdrawn ones count).
  const busy = await member()
  const old = await painting(busy)
  for (let i = 0; i < MAX_LOTS_PER_WEEK; i++) {
    await query(
      `insert into auction_lots (painting_id, seller_id, reserve, appraisal, status, opens_at, closes_at, closed_at)
       values ($1, $2, 0, 100, 'withdrawn', now() - interval '6 days', now() - interval '5 days', now() - interval '5 days')`,
      [old, busy],
    )
  }
  assert.deepEqual(await createLot(busy, await painting(busy), 'none'), { ok: false, reason: 'weekly_limit' })
  await query(`update auction_lots set opens_at = now() - interval '8 days' where seller_id = $1`, [busy])
  assert.ok((await createLot(busy, await painting(busy), 'none')).ok)

  // A 12 h rest after an unsold close.
  const rester = await member()
  const tired = await painting(rester)
  await query(
    `insert into auction_lots (painting_id, seller_id, reserve, appraisal, status, opens_at, closes_at, closed_at)
     values ($1, $2, 0, 100, 'unsold', now() - interval '30 hours', now() - interval '6 hours', now() - interval '6 hours')`,
    [tired, rester],
  )
  assert.deepEqual(await createLot(rester, tired, 'none'), { ok: false, reason: 'resting' })
  await query(`update auction_lots set closed_at = now() - interval '13 hours' where painting_id = $1`, [tired])
  assert.ok((await createLot(rester, tired, 'none')).ok)

})

test('withdraw: seller only, open lots only; the painting goes back to signed', async () => {
  const seller = await member()
  const other = await member()
  const { paintingId, lotId } = await listed(seller)
  assert.deepEqual(await withdrawLot(other, lotId), { ok: false, reason: 'not_found' })
  assert.deepEqual(await withdrawLot(seller, 'nope'), { ok: false, reason: 'not_found' })
  assert.deepEqual(await withdrawLot(seller, lotId), { ok: true })
  assert.equal((await lotRow(lotId)).status, 'withdrawn')
  assert.equal((await paintingRow(paintingId)).status, 'signed')
  assert.deepEqual(await withdrawLot(seller, lotId), { ok: false, reason: 'not_open' })
  // A withdrawn lot never closes.
  await makeDue(lotId)
  assert.equal(await closeLot(lotId), 'skipped')
})

test('close sells, pays once and writes a note without the buyer', async () => {
  const seller = await member(10)
  const { paintingId, lotId } = await listed(seller, 'none')
  assert.equal(await closeLot(lotId), 'skipped', 'not due yet')
  await makeDue(lotId)

  assert.equal(await closeLot(lotId), 'sold')
  const lot = await lotRow(lotId)
  assert.equal(lot.status, 'sold')
  assert.ok(lot.price! > 0)
  assert.ok(lot.buyer_profile)
  assert.equal(lot.commission, Math.round(0.1 * lot.price!))
  assert.ok(lot.payout! > 0 && lot.payout! <= lot.price! - lot.commission!)
  assert.ok(lot.demand! >= 0.9 && lot.demand! <= 1.08)
  assert.ok(lot.closed_at)
  const p = await paintingRow(paintingId)
  assert.deepEqual(p, { status: 'sold', owner_id: null, owner_npc: lot.buyer_profile })
  assert.equal(await balanceOf(seller), 10 + lot.payout!)
  const claim = await queryOne<{ source: string; amount: number; day: string | null }>(
    `select source, amount, day from coin_claims where member_id = $1 and claim_key = $2`,
    [seller, `auction:${lotId}`],
  )
  assert.deepEqual(claim, { source: 'auction', amount: lot.payout, day: null })

  const notes = await listNotes(seller)
  assert.equal(notes.length, 1)
  assert.equal(notes[0]!.kind, 'sold')
  assert.equal(notes[0]!.lotId, lotId)
  assert.deepEqual(notes[0]!.body, {
    paintingTitle: 'Autumn Tree',
    price: lot.price,
    commission: lot.commission,
    payout: lot.payout,
    throttled: false,
    featureKey: notes[0]!.body.featureKey,
  })
  assert.ok(['Cn', 'Vn', 'Xn', 'S'].includes(notes[0]!.body.featureKey as string))
  assert.ok(!JSON.stringify(notes).includes(lot.buyer_profile!))

  // A retried close pays nothing: once closed it is skipped, and even a lot forced open again cannot claim twice.
  assert.equal(await closeLot(lotId), 'skipped')
  await query(`update auction_lots set status = 'open' where id = $1`, [lotId])
  await query(`update paintings set status = 'listed', owner_id = $2 where id = $1`, [paintingId, seller])
  assert.equal(await closeLot(lotId), 'sold')
  assert.equal(await balanceOf(seller), 10 + lot.payout!)
  const claims = await queryOne<{ n: number }>(`select count(*)::int as n from coin_claims where member_id = $1 and source = 'auction'`, [seller])
  assert.equal(claims!.n, 1)
})

test('close unsold returns the painting to signed and starts the relist rest', async () => {
  const seller = await member()
  const { paintingId, lotId } = await listed(seller)
  // Below the listing floor at close: the auctioneer cannot sell it.
  await query(`update paintings set quality = 0.05 where id = $1`, [paintingId])
  await makeDue(lotId)
  assert.equal(await closeLot(lotId), 'unsold')
  const lot = await lotRow(lotId)
  assert.equal(lot.status, 'unsold')
  assert.ok(lot.closed_at)
  assert.equal(lot.price, null)
  assert.deepEqual(await paintingRow(paintingId), { status: 'signed', owner_id: seller, owner_npc: null })
  assert.equal(await balanceOf(seller), 0)
  const notes = await listNotes(seller)
  assert.equal(notes.length, 1)
  assert.equal(notes[0]!.kind, 'unsold')
  assert.equal(notes[0]!.body.payout, 0)

  await query(`update paintings set quality = $2 where id = $1`, [paintingId, APPRAISAL.q])
  assert.deepEqual(await createLot(seller, paintingId, 'none'), { ok: false, reason: 'resting' })

  // A painting that no longer decodes at close is unsold too.
  const second = await listed(seller)
  await query(`update paintings set features = null where id = $1`, [second.paintingId])
  await makeDue(second.lotId)
  assert.equal(await closeLot(second.lotId), 'unsold')
  assert.equal((await paintingRow(second.paintingId)).status, 'signed')
  const body = (await listNotes(seller))[0]!.body
  assert.equal(body.featureKey, null)
})

test('withdraw racing close has exactly one winner', async () => {
  const seller = await member()
  for (let i = 0; i < 4; i++) {
    const { paintingId, lotId } = await listed(seller)
    await makeDue(lotId)
    const [w, c] = await Promise.all([withdrawLot(seller, lotId), closeLot(lotId)])
    const withdrew = w.ok
    const closed = c !== 'skipped'
    assert.ok(withdrew !== closed, `withdraw ${JSON.stringify(w)} close ${c}`)
    const lot = await lotRow(lotId)
    const p = await paintingRow(paintingId)
    if (withdrew) {
      assert.equal(lot.status, 'withdrawn')
      assert.equal(p.status, 'signed')
    } else {
      assert.equal(lot.status, c)
      if (c === 'sold') await query(`update paintings set status = 'scraped' where id = $1`, [paintingId])
    }
    // Keep the seller under the weekly limit for the next round.
    await query(`update auction_lots set opens_at = now() - interval '8 days' where seller_id = $1`, [seller])
  }
})

test('ensureAuctionCloses enqueues a missed close exactly once', async () => {
  const seller = await member()
  const { lotId } = await listed(seller)
  await makeDue(lotId)
  assert.equal(await closeJobs(lotId), 1)
  await ensureAuctionCloses()
  assert.equal(await closeJobs(lotId), 1, 'the pending job already covers it')

  // The job is lost (e.g. failed out): the sweeper puts one back, and only one.
  await query(`update jobs set status = 'failed' where kind = 'close_auction' and payload->>'lotId' = $1`, [lotId])
  assert.ok((await ensureAuctionCloses()) >= 1)
  assert.equal(await closeJobs(lotId), 1)
  await ensureAuctionCloses()
  assert.equal(await closeJobs(lotId), 1)

  // Not yet due, or closed: nothing to enqueue.
  const later = await listed(seller)
  await query(`update jobs set status = 'failed' where kind = 'close_auction' and payload->>'lotId' = $1`, [later.lotId])
  await ensureAuctionCloses()
  assert.equal(await closeJobs(later.lotId), 0)
  assert.equal(await closeLot(lotId), 'sold')
  await query(`update jobs set status = 'done' where kind = 'close_auction' and payload->>'lotId' = $1`, [lotId])
  await ensureAuctionCloses()
  assert.equal(await closeJobs(lotId), 0)
})

test('notes are listed newest first and marked seen per member', async () => {
  const a = await member()
  const b = await member()
  const pa = await painting(a)
  const ids: string[] = []
  for (const [kind, ago] of [['unsold', 2], ['sold', 1]] as const) {
    const row = await queryOne<{ id: string }>(
      `insert into art_notes (member_id, kind, painting_id, body, at)
       values ($1, $2, $3, '{"price":0}'::jsonb, now() - ($4 || ' minutes')::interval) returning id`,
      [a, kind, pa, String(ago)],
    )
    ids.push(row!.id)
  }
  await query(`insert into art_notes (member_id, kind, painting_id) values ($1, 'sold', $2)`, [b, pa])

  const notes = await listNotes(a)
  assert.deepEqual(
    notes.map((n) => n.kind),
    ['sold', 'unsold'],
  )
  assert.equal(notes[0]!.id, ids[1])
  assert.equal((await listNotes(b)).length, 1)

  assert.equal(await markNotesSeen(b, ids), 0, "another member's notes stay unseen")
  assert.equal((await listNotes(a)).length, 2)
  assert.equal(await markNotesSeen(a, [ids[0]!, 'junk']), 1)
  assert.deepEqual(
    (await listNotes(a)).map((n) => n.id),
    [ids[1]],
  )
  assert.equal(await markNotesSeen(a, ids), 1)
  assert.equal(await markNotesSeen(a, ids), 0)
  assert.deepEqual(await listNotes(a), [])
  assert.equal((await listNotes(b)).length, 1)
})

test('auction state shows the seller only their lots, open first, without the buyer or the close time', async () => {
  const seller = await member()
  const other = await member()
  assert.deepEqual(await auctionStateFor(seller), { lots: [], paintings: [], allowanceLeft: WEEKLY_ALLOWANCE })

  const sold = await listed(seller, 'none')
  await makeDue(sold.lotId)
  assert.equal(await closeLot(sold.lotId), 'sold')
  const open = await listed(seller, 'firm')
  await listed(other)

  const state = await auctionStateFor(seller)
  assert.deepEqual(
    state.lots.map((l) => [l.id, l.status]),
    [
      [open.lotId, 'open'],
      [sold.lotId, 'sold'],
    ],
  )
  const soldRow = await lotRow(sold.lotId)
  assert.equal(state.allowanceLeft, Math.max(0, WEEKLY_ALLOWANCE - soldRow.payout!))
  assert.deepEqual(state.lots[0], {
    id: open.lotId,
    paintingId: open.paintingId,
    title: 'Autumn Tree',
    thumbKey: null,
    reserve: Math.round(RESERVE_FACTOR.firm * APPRAISAL.a0),
    appraisal: appraisalRange(APPRAISAL.a0),
    status: 'open',
    price: null,
    payout: null,
    closedAt: null,
  })
  const s = state.lots[1]!
  assert.equal(s.price, soldRow.price)
  assert.equal(s.payout, soldRow.payout)
  assert.equal(s.closedAt, soldRow.closed_at!.toISOString())
  for (const lot of state.lots) {
    assert.ok(!('buyerProfile' in lot) && !('buyer_profile' in lot) && !('closesAt' in lot))
    assert.ok(!JSON.stringify(lot).includes(soldRow.buyer_profile!))
  }
})

test('auction state offers signed, listable paintings with a range, and leaves out low-quality and listed ones', async () => {
  const seller = await member()
  const ready = await painting(seller)
  const weak = await painting(seller, { quality: 0 })
  await listed(seller)
  const state = await auctionStateFor(seller)
  assert.deepEqual(state.paintings.map((p) => p.id), [ready])
  assert.ok(state.paintings[0]!.appraisal.low > 0 && state.paintings[0]!.appraisal.high > state.paintings[0]!.appraisal.low)
  assert.ok(!state.paintings.some((p) => p.id === weak))
})

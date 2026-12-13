import type { PoolClient } from 'pg'
import { query, transaction } from '../infra/db.ts'
import { enqueue } from '../infra/jobs.ts'
import type { Analysis } from '../paint/analyze.ts'
import type { Tone } from '../paint/buyers.ts'
import { CANVASES } from '../paint/canvas.ts'
import { LISTING_FLOOR_Q, type Appraisal } from '../paint/price.ts'
import { RESERVE_FACTOR, WEEKLY_ALLOWANCE, appraisalRange, resolve, rngForLot, type Reserve } from '../paint/resolve.ts'

/**
 * The auction house (spec 8.1-8.4): list a signed painting, withdraw it, close a lot (the close_auction job body), Percy's
 * art notes, and the sweeper that re-enqueues lost closes. Buyers stay anonymous: nothing here returns a buyer profile.
 */

export const STORED_FEATURES_VERSION = 1
/** Open lots one seller may have at once. */
export const MAX_OPEN_LOTS = 2
/** Lots one seller may create in a rolling 7 days. */
export const MAX_LOTS_PER_WEEK = 6
/** Rest after an unsold close before that painting may be listed again. */
export const RELIST_REST_HOURS = 12
const DEFAULT_WINDOW_HOURS = 24
const DEV_AUCTION_SECRET = 'dev-only-auction-secret-0123456789abcdef'

/**
 * The contract T19 (the appraise job) writes into `paintings.features`, next to `quality` (Q), `appraisal` (A0),
 * `algo_version` and the painting's `canvas_id`. It is the painting's Analysis plus the colour facts (Tone) the buyer
 * profiles read; the columns carry the rest, so `appraisalFromRow` rebuilds the full Appraisal. Bump `v` on any change.
 */
export interface StoredFeatures extends Analysis {
  v: 1
  tone?: Tone
}

/** What the appraise job stores for an appraisal (its `a0`, `q`, `algoVersion` go into their own columns). */
export function toStoredFeatures(a: Appraisal, tone?: Tone): StoredFeatures {
  const stored: StoredFeatures = {
    v: STORED_FEATURES_VERSION,
    features: a.features,
    norm: a.norm,
    qRaw: a.qRaw,
    q: a.q,
    qSpec: a.qSpec,
    mCons: a.mCons,
    mVis: a.mVis,
    mEff: a.mEff,
  }
  if (tone) stored.tone = tone
  return stored
}

export interface AppraisalRow {
  features: unknown
  quality: number | null
  appraisal: number | null
  algo_version: number | null
  canvas_id: string
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isCanvasId = (id: string): id is keyof typeof CANVASES => Object.hasOwn(CANVASES, id)

function decodeStored(raw: unknown): StoredFeatures | null {
  if (!isRecord(raw) || raw.v !== STORED_FEATURES_VERSION) return null
  if (!isRecord(raw.features) || !isRecord(raw.norm)) return null
  const norm = raw.norm
  if (!['Cn', 'Vn', 'Xn', 'Dt', 'Nf', 'S', 'Mn'].every((k) => isNum(norm[k]))) return null
  if (!['qRaw', 'q', 'qSpec', 'mCons', 'mVis', 'mEff'].every((k) => isNum(raw[k]))) return null
  if (raw.tone !== undefined && !isRecord(raw.tone)) return null
  return raw as unknown as StoredFeatures
}

/**
 * Rebuilds a painting's Appraisal from its columns: A0, Q and the algorithm version from their own columns, the rest from
 * the stored features. Null when the painting has no usable appraisal yet (or one stored in another format).
 */
export function appraisalFromRow(row: AppraisalRow): Appraisal | null {
  if (row.features === null || row.features === undefined) return null
  if (row.appraisal === null || row.quality === null || row.algo_version === null) return null
  if (!isCanvasId(row.canvas_id)) return null
  const f = decodeStored(row.features)
  if (!f) return null
  const q = row.quality
  return {
    features: f.features,
    norm: f.norm,
    qRaw: f.qRaw,
    q,
    qSpec: f.qSpec,
    mCons: f.mCons,
    mVis: f.mVis,
    mEff: f.mEff,
    algoVersion: row.algo_version,
    a0: row.appraisal,
    costBasis: CANVASES[row.canvas_id].price + f.mCons,
    listable: q >= LISTING_FLOOR_Q,
    canvas: row.canvas_id,
  }
}

/** The stored tone, if the appraise job recorded one. */
function toneFromRow(features: unknown): Tone | undefined {
  return decodeStored(features)?.tone
}

/** The painting's strongest feature for Percy's note: the largest of Cn, Vn, Xn and S (first wins a tie). */
export function strongestFeature(norm: Analysis['norm']): 'Cn' | 'Vn' | 'Xn' | 'S' {
  const keys = ['Cn', 'Vn', 'Xn', 'S'] as const
  let best: (typeof keys)[number] = keys[0]
  for (const k of keys) if (norm[k] > norm[best]) best = k
  return best
}

/** Nearest reserve preset for a stored reserve price (the lot keeps the price, not the preset). */
export function reservePresetFor(reserve: number, appraisal: number): Reserve {
  let best: Reserve = 'none'
  let bestGap = Infinity
  for (const preset of Object.keys(RESERVE_FACTOR) as Reserve[]) {
    const gap = Math.abs(reserve - Math.round(RESERVE_FACTOR[preset] * appraisal))
    if (gap < bestGap) {
      best = preset
      bestGap = gap
    }
  }
  return best
}

function windowHours(): number {
  const raw = Number(process.env.AUCTION_WINDOW_HOURS)
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_WINDOW_HOURS
}

/** Keys the hidden buyer rolls. No production default, deliberately (like the other secrets). */
function auctionSecret(): string {
  const value = process.env.AUCTION_SECRET
  if (value !== undefined && value !== '') return value
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Missing required environment variable AUCTION_SECRET. It has no production default, deliberately.')
  }
  return DEV_AUCTION_SECRET
}

const uuidOk = (id: unknown): id is string =>
  typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)

const isReserve = (r: unknown): r is Reserve => typeof r === 'string' && Object.hasOwn(RESERVE_FACTOR, r)

export type ListError =
  | 'bad_reserve'
  | 'not_found'
  | 'not_signed'
  | 'not_appraised'
  | 'not_listable'
  | 'too_many_open'
  | 'weekly_limit'
  | 'resting'
  | 'hung'
export type ListResult = { ok: true; lotId: string; closesAt: Date; reserve: number } | { ok: false; reason: ListError }
export type WithdrawResult = { ok: true } | { ok: false; reason: 'not_found' | 'not_open' }
export type CloseOutcome = 'sold' | 'unsold' | 'skipped'

interface PaintingRow extends AppraisalRow {
  id: string
  owner_id: string | null
  status: string
  title: string | null
  hidden_at: Date | null
}

async function lockPainting(client: PoolClient, id: string): Promise<PaintingRow | null> {
  const { rows } = await client.query<PaintingRow>(
    `select id, owner_id, status, title, features, quality, appraisal, algo_version, canvas_id, hidden_at
       from paintings where id = $1 for update`,
    [id],
  )
  return rows[0] ?? null
}

/**
 * Lists a signed painting the member owns (spec 8.1). Refused below the listing floor, with 2 open lots, after 6 lots in
 * 7 days, within 12 h of that painting's last unsold close, or while it hangs in any room's draft or published placements.
 * The painting becomes `listed`; the close job is enqueued for `closes_at` in the same transaction. A per-seller advisory
 * lock keeps two tabs from both slipping under the open-lot and weekly limits.
 */
export async function createLot(memberId: string, paintingId: string, reserve: Reserve): Promise<ListResult> {
  if (!isReserve(reserve)) return { ok: false, reason: 'bad_reserve' }
  if (!uuidOk(paintingId)) return { ok: false, reason: 'not_found' }
  return transaction(async (client) => {
    await client.query(`select pg_advisory_xact_lock(hashtext('auction-seller:' || $1))`, [memberId])
    const p = await lockPainting(client, paintingId)
    if (!p || p.owner_id !== memberId) return { ok: false, reason: 'not_found' }
    if (p.status !== 'signed' || p.hidden_at) return { ok: false, reason: 'not_signed' }
    const a = appraisalFromRow(p)
    if (!a) return { ok: false, reason: 'not_appraised' }
    if (!a.listable) return { ok: false, reason: 'not_listable' }

    const { rows: counts } = await client.query<{ open: number; week: number }>(
      `select count(*) filter (where status = 'open')::int as open,
              count(*) filter (where opens_at > now() - interval '7 days')::int as week
         from auction_lots where seller_id = $1`,
      [memberId],
    )
    if (counts[0]!.open >= MAX_OPEN_LOTS) return { ok: false, reason: 'too_many_open' }
    if (counts[0]!.week >= MAX_LOTS_PER_WEEK) return { ok: false, reason: 'weekly_limit' }

    const resting = await client.query(
      `select 1 from auction_lots
        where painting_id = $1 and status = 'unsold' and closed_at > now() - ($2 || ' hours')::interval
        limit 1`,
      [paintingId, String(RELIST_REST_HOURS)],
    )
    if (resting.rows.length > 0) return { ok: false, reason: 'resting' }

    const hungAs = JSON.stringify([{ kind: 'painting', ref: `art:${paintingId}` }])
    const hung = await client.query(`select 1 from rooms where draft @> $1::jsonb or published @> $1::jsonb limit 1`, [hungAs])
    if (hung.rows.length > 0) return { ok: false, reason: 'hung' }

    const reservePrice = Math.round(RESERVE_FACTOR[reserve] * a.a0)
    const { rows } = await client.query<{ id: string; closes_at: Date }>(
      `insert into auction_lots (painting_id, seller_id, reserve, appraisal, closes_at)
       values ($1, $2, $3, $4, now() + ($5 || ' hours')::interval)
       returning id, closes_at`,
      [paintingId, memberId, reservePrice, a.a0, String(windowHours())],
    )
    const lot = rows[0]!
    await client.query(`update paintings set status = 'listed' where id = $1`, [paintingId])
    await enqueue('close_auction', { lotId: lot.id }, lot.closes_at, client)
    return { ok: true, lotId: lot.id, closesAt: lot.closes_at, reserve: reservePrice }
  })
}

interface LotRow {
  id: string
  painting_id: string
  seller_id: string
  reserve: number
  appraisal: number
  status: string
  due: boolean
}

async function lockLot(client: PoolClient, lotId: string): Promise<(LotRow & { painting: PaintingRow }) | null> {
  // All auction writes lock the painting before its lots, including moderation and listing.
  const { rows: paintings } = await client.query<{ painting_id: string }>(
    'select painting_id from auction_lots where id = $1', [lotId],
  )
  const painting = paintings[0] ? await lockPainting(client, paintings[0].painting_id) : null
  if (!painting) return null
  const { rows } = await client.query<LotRow>(
    `select id, painting_id, seller_id, reserve, appraisal, status, closes_at <= now() as due
       from auction_lots where id = $1 for update`,
    [lotId],
  )
  return rows[0] ? { ...rows[0], painting } : null
}

/**
 * Takes an open lot off the block and returns the painting to signed. A racing close observes the same locks.
 */
export async function withdrawLot(memberId: string, lotId: string): Promise<WithdrawResult> {
  if (!uuidOk(lotId)) return { ok: false, reason: 'not_found' }
  return transaction(async (client) => {
    const lot = await lockLot(client, lotId)
    if (!lot || lot.seller_id !== memberId) return { ok: false, reason: 'not_found' }
    if (lot.status !== 'open') return { ok: false, reason: 'not_open' }
    await client.query(`update auction_lots set status = 'withdrawn', closed_at = now() where id = $1`, [lotId])
    await client.query(`update paintings set status = 'signed' where id = $1 and status = 'listed'`, [lot.painting_id])
    return { ok: true }
  })
}

/**
 * Closes a lot (spec 8.1, the close_auction job body). One transaction and idempotent: the lot is locked `for update`
 * and anything not open (or not yet due) is left alone. The market reads L24, sellers active in 7 days and the seller's
 * auction payouts in 7 days; `resolve` does the rest. A sale moves the painting to its anonymous buyer (owner_npc) and
 * pays the seller through the once-only `auction:<lotId>` claim, so a retried close pays nothing. Either way the seller
 * gets a note from Percy.
 */
export async function closeLot(lotId: string): Promise<CloseOutcome> {
  if (!uuidOk(lotId)) return 'skipped'
  return transaction(async (client) => {
    const lot = await lockLot(client, lotId)
    if (!lot || lot.status !== 'open' || !lot.due) return 'skipped'
    const p = lot.painting
    const decoded = p.status === 'listed' && !p.hidden_at ? appraisalFromRow(p) : null
    // The lot's own A0 is the one the seller saw when listing: retuning never changes a lot in flight.
    const a = decoded ? { ...decoded, a0: lot.appraisal } : null

    const { rows: market } = await client.query<{ l24: number; sellers: number; earned: number }>(
      `select (select count(*)::int from auction_lots
                where status in ('sold', 'unsold') and closed_at > now() - interval '24 hours') as l24,
              (select count(distinct seller_id)::int from auction_lots
                where opens_at > now() - interval '7 days') as sellers,
              (select coalesce(sum(amount), 0)::int from coin_claims
                where member_id = $1 and source = 'auction' and at > now() - interval '7 days') as earned`,
      [lot.seller_id],
    )
    const m = market[0]!
    const r = a
      ? resolve(
          { lotId, paintingId: lot.painting_id, reserve: reservePresetFor(lot.reserve, lot.appraisal) },
          a,
          {
            lotsClosed24h: m.l24,
            sellersActive7d: m.sellers,
            sellerEarned7d: m.earned,
            secret: auctionSecret(),
            tone: toneFromRow(p!.features),
          },
          rngForLot(lotId),
        )
      : null

    if (r && r.sold) {
      await client.query(
        `update auction_lots
            set status = 'sold', price = $2, buyer_profile = $3, commission = $4, payout = $5, demand = $6, closed_at = now()
          where id = $1`,
        [lotId, r.price, r.buyerProfile, r.commission, r.payout, r.demand],
      )
      await client.query(`update paintings set status = 'sold', owner_npc = $2, owner_id = null where id = $1`, [
        lot.painting_id,
        r.buyerProfile,
      ])
      if (r.payout > 0) await creditPayout(client, lot.seller_id, lotId, r.payout)
    } else {
      await client.query(`update auction_lots set status = 'unsold', demand = $2, closed_at = now() where id = $1`, [
        lotId,
        r?.demand ?? null,
      ])
      if (p) await client.query(`update paintings set status = 'signed' where id = $1 and status = 'listed'`, [p.id])
    }

    const body = {
      paintingTitle: p?.title ?? null,
      price: r?.price ?? 0,
      commission: r?.commission ?? 0,
      payout: r?.payout ?? 0,
      throttled: r?.throttled ?? false,
      featureKey: a ? strongestFeature(a.norm) : null,
    }
    await client.query(
      `insert into art_notes (member_id, kind, lot_id, painting_id, body) values ($1, $2, $3, $4, $5::jsonb)`,
      [lot.seller_id, r?.sold ? 'sold' : 'unsold', lotId, lot.painting_id, JSON.stringify(body)],
    )
    return r?.sold ? 'sold' : 'unsold'
  })
}

/** Pays an auction payout once: the `auction:<lotId>` claim is the ledger row, and only a fresh claim credits the wallet. */
async function creditPayout(client: PoolClient, memberId: string, lotId: string, amount: number): Promise<void> {
  const inserted = await client.query(
    `insert into coin_claims (member_id, claim_key, source, day, amount)
     values ($1, $2, 'auction', null, $3)
     on conflict do nothing
     returning claim_key`,
    [memberId, `auction:${lotId}`, amount],
  )
  if (inserted.rows.length === 0) return
  await client.query(
    `insert into wallets (member_id, balance) values ($1, $2)
     on conflict (member_id) do update set balance = wallets.balance + excluded.balance`,
    [memberId, amount],
  )
}

/** Lots the auctioneer's sheet shows at most (open first, then the newest closes). */
const MAX_LOTS_SHOWN = 100

/**
 * One of the member's lots as the client sees it. Never the buyer, and never `closes_at` (owner: no countdown); the
 * appraisal is shown only as its range.
 */
export interface AuctionLotView {
  id: string
  paintingId: string
  title: string | null
  thumbKey: string | null
  reserve: number
  appraisal: { low: number; high: number }
  status: 'open' | 'sold' | 'unsold' | 'withdrawn'
  price: number | null
  payout: number | null
  closedAt: string | null
}

export interface ListablePainting {
  id: string
  title: string | null
  canvasId: string
  appraisal: { low: number; high: number }
}

export interface AuctionState {
  lots: AuctionLotView[]
  /** The member's signed paintings that can be offered now, with the range Percy may quote (never a promise). */
  paintings: ListablePainting[]
  /** Payout stamps left before the weekly allowance throttles: max(0, WEEKLY_ALLOWANCE - auction payouts in 7 days). */
  allowanceLeft: number
}

/** The member's own lots (open first, then by close, newest first) and what is left of their weekly allowance. */
export async function auctionStateFor(memberId: string): Promise<AuctionState> {
  const rows = await query<{
    id: string
    painting_id: string
    title: string | null
    thumb_key: string | null
    reserve: number
    appraisal: number
    status: AuctionLotView['status']
    price: number | null
    payout: number | null
    closed_at: Date | null
  }>(
    `select l.id, l.painting_id, p.title, p.thumb_key, l.reserve, l.appraisal, l.status, l.price, l.payout, l.closed_at
       from auction_lots l join paintings p on p.id = l.painting_id
      where l.seller_id = $1
      order by (l.status = 'open') desc, l.closed_at desc nulls first, l.opens_at desc, l.id desc
      limit $2`,
    [memberId, MAX_LOTS_SHOWN],
  )
  const earned = await query<{ earned: number }>(
    `select coalesce(sum(amount), 0)::int as earned from coin_claims
      where member_id = $1 and source = 'auction' and at > now() - interval '7 days'`,
    [memberId],
  )
  const own = await query<AppraisalRow & { id: string; title: string | null }>(
    `select id, title, canvas_id, features, quality, appraisal, algo_version from paintings
      where owner_id = $1 and status = 'signed' and origin = 'member' and hidden_at is null
      order by signed_at desc nulls last, id desc`,
    [memberId],
  )
  const paintings: ListablePainting[] = []
  for (const r of own) {
    const a = appraisalFromRow(r)
    if (a?.listable) paintings.push({ id: r.id, title: r.title, canvasId: r.canvas_id, appraisal: appraisalRange(a.a0) })
  }
  return {
    paintings,
    lots: rows.map((r) => ({
      id: r.id,
      paintingId: r.painting_id,
      title: r.title,
      thumbKey: r.thumb_key,
      reserve: r.reserve,
      appraisal: appraisalRange(r.appraisal),
      status: r.status,
      price: r.price,
      payout: r.payout,
      closedAt: r.closed_at ? r.closed_at.toISOString() : null,
    })),
    allowanceLeft: Math.max(0, WEEKLY_ALLOWANCE - (earned[0]?.earned ?? 0)),
  }
}

export interface ArtNote {
  id: string
  kind: 'sold' | 'unsold' | 'appraised' | 'allowance'
  lotId: string | null
  paintingId: string | null
  body: Record<string, unknown>
  at: string
}

/** The member's unseen notes from Percy, newest first. */
export async function listNotes(memberId: string): Promise<ArtNote[]> {
  const rows = await query<{
    id: string
    kind: ArtNote['kind']
    lot_id: string | null
    painting_id: string | null
    body: Record<string, unknown>
    at: Date
  }>(
    `select id, kind, lot_id, painting_id, body, at
       from art_notes
      where member_id = $1 and seen_at is null
      order by at desc, id desc`,
    [memberId],
  )
  return rows.map((r) => ({ id: r.id, kind: r.kind, lotId: r.lot_id, paintingId: r.painting_id, body: r.body, at: r.at.toISOString() }))
}

/** Marks the given notes seen; only the member's own unseen notes change. Returns how many did. */
export async function markNotesSeen(memberId: string, ids: readonly string[]): Promise<number> {
  const valid = Array.isArray(ids) ? ids.filter(uuidOk) : []
  if (valid.length === 0) return 0
  const rows = await query<{ id: string }>(
    `update art_notes set seen_at = now()
      where member_id = $1 and id = any($2::uuid[]) and seen_at is null
      returning id`,
    [memberId, valid],
  )
  return rows.length
}

/**
 * Sweeper for lost close jobs (spec 8.2), run on each worker drain: enqueues a close for every open lot past `closes_at`
 * with no pending or running close_auction job. Advisory-locked like the retention schedule so two drains never double up.
 */
export async function ensureAuctionCloses(): Promise<number> {
  return transaction(async (client) => {
    await client.query(`select pg_advisory_xact_lock(hashtext('auction-closes'))`)
    const { rows } = await client.query<{ id: string }>(
      `select l.id from auction_lots l
        where l.status = 'open' and l.closes_at <= now()
          and not exists (
            select 1 from jobs j
             where j.kind = 'close_auction' and j.status in ('pending', 'running') and j.payload->>'lotId' = l.id::text
          )`,
    )
    for (const row of rows) await enqueue('close_auction', { lotId: row.id }, undefined, client)
    return rows.length
  })
}

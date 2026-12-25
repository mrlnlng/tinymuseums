import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { ITEMS, STARTER_PROPS, isBuyable, priceOf } from '../economy/catalog.ts'
import { GAME_BURST, GAME_PER_MINUTE, SOURCES, validateClaim, type ParsedClaim } from '../economy/rules.ts'
import { ROOM_SIZES, roomSizesInOrder } from '../rooms/sizes.ts'
import { localDay } from '../economy/day.ts'
import { query, queryOne, transaction } from '../infra/db.ts'
import { baitOf } from './pond.ts'

export { buyPondBait as buyBait, type PondBaitResult as BuyBaitResult } from './pond.ts'

export interface Wallet {
  balance: number
  /** Item ids, one entry per copy owned. */
  items: string[]
  bait: Record<string, number>
}

export interface WalletToday {
  coin: number
  games: number
  note: number
}

export interface WalletView extends Wallet {
  today: WalletToday
}

export interface ClaimResult {
  granted: number
  balance: number
  capped: boolean
  already?: true
}

export type ClaimOutcome = ClaimResult | { error: 'invalid' }

export interface ClaimBatchResult {
  results: ClaimResult[]
  balance: number
}

export interface WalletExport {
  balance: number
  claims: { claim_key: string; amount: number; at: string }[]
  items: { item_id: string; price: number; count: number; at: string }[]
  bait: { bait_id: string; count: number }[]
}

export type BuyResult = Wallet | { error: 'unknown_item' | 'insufficient' | 'price_changed' | 'already_owned' | 'too_many' | 'room_order' }

const MAX_BATCH = 64

export async function ensureWallet(memberId: string): Promise<void> {
  await query(`insert into wallets (member_id) values ($1) on conflict do nothing`, [memberId])
}

async function lockWallet(client: PoolClient, memberId: string): Promise<number> {
  await client.query(`insert into wallets (member_id) values ($1) on conflict do nothing`, [memberId])
  const { rows } = await client.query<{ balance: number }>(
    `select balance from wallets where member_id = $1 for update`,
    [memberId],
  )
  return rows[0]?.balance ?? 0
}

async function itemsOf(client: PoolClient, memberId: string): Promise<string[]> {
  const { rows } = await client.query<{ item_id: string }>(
    `select item_id from wallet_items, generate_series(1, count) where member_id = $1 order by item_id`,
    [memberId],
  )
  return rows.map((row) => row.item_id)
}

function baitCounts(rows: { bait_id: string; count: number }[]): Record<string, number> {
  return Object.fromEntries(rows.map((row) => [row.bait_id, row.count]))
}

async function walletOf(client: PoolClient, memberId: string, balance: number): Promise<Wallet> {
  return { balance, items: await itemsOf(client, memberId), bait: await baitOf(client, memberId) }
}

async function pieceIsPublished(client: PoolClient, pieceId: string): Promise<boolean> {
  const { rows } = await client.query(
    `select 1
       from pieces p
       join artists a on a.id = p.artist_id
      where p.id::text = $1 and a.status = 'live'
      limit 1`,
    [pieceId],
  )
  return rows.length > 0
}

/**
 * Game stamps this member can still be paid now. Since any of their recent runs, games may have paid GAME_BURST plus
 * GAME_PER_MINUTE for each minute gone by. The caller holds the wallet lock, so two claims cannot both use it.
 */
async function gameAllowance(client: PoolClient, memberId: string): Promise<number> {
  const { rows } = await client.query<{ left: number | null }>(
    `select floor(min($2 + $3 * greatest(0, extract(epoch from clock_timestamp() - at)) / 60 - paid))::int as left
       from (select at, sum(amount) over (order by at desc) as paid
               from coin_claims
              where member_id = $1 and source = 'game' and at > clock_timestamp() - interval '1 hour') runs`,
    [memberId, GAME_BURST, GAME_PER_MINUTE],
  )
  return rows[0]?.left ?? GAME_BURST
}

async function applyClaim(
  client: PoolClient,
  memberId: string,
  claim: ParsedClaim,
  balance: number,
): Promise<ClaimOutcome> {
  const earlier = await client.query<{ amount: number }>(
    `select amount from coin_claims where member_id = $1 and claim_key = $2`,
    [memberId, claim.claimKey],
  )
  if (earlier.rows[0]) {
    return { granted: 0, balance, capped: false, already: true }
  }

  if (claim.source === 'art' && !(await pieceIsPublished(client, claim.claimKey.slice(4)))) {
    return { error: 'invalid' }
  }

  let amount = claim.requested
  if (claim.day !== null && claim.dailyCap !== null) {
    const { rows } = await client.query<{ total: number }>(
      `select coalesce(sum(amount), 0)::int as total
         from coin_claims
        where member_id = $1 and source = $2 and day = $3`,
      [memberId, claim.source, claim.day],
    )
    amount = Math.min(amount, claim.dailyCap - rows[0].total)
  }
  if (claim.source === 'game' && amount > 0) amount = Math.min(amount, await gameAllowance(client, memberId))
  if (amount <= 0) return { granted: 0, balance, capped: true }

  await client.query(
    `insert into coin_claims (member_id, claim_key, source, day, amount)
     values ($1, $2, $3, $4, $5)`,
    [memberId, claim.claimKey, claim.source, claim.day, amount],
  )
  const updated = await client.query<{ balance: number }>(
    `update wallets set balance = balance + $2 where member_id = $1 returning balance`,
    [memberId, amount],
  )
  return { granted: amount, balance: updated.rows[0].balance, capped: false }
}

export async function getWallet(memberId: string, today: string): Promise<WalletView> {
  await ensureWallet(memberId)
  const wallet = await queryOne<{ balance: number }>(
    `select balance from wallets where member_id = $1`,
    [memberId],
  )
  const items = await query<{ item_id: string }>(
    `select item_id from wallet_items, generate_series(1, count) where member_id = $1 order by item_id`,
    [memberId],
  )
  const bait = await query<{ bait_id: string; count: number }>(
    `select bait_id, count from wallet_bait
      where member_id = $1 and bait_id <> 'worm' and count > 0
      order by bait_id`,
    [memberId],
  )
  const sums = await query<{ source: string; total: number }>(
    `select source, sum(amount)::int as total
       from coin_claims
      where member_id = $1 and day = $2 and source in ('coin', 'game', 'note')
      group by source`,
    [memberId, today],
  )
  const totals: WalletToday = { coin: 0, games: 0, note: 0 }
  for (const row of sums) {
    if (row.source === 'coin') totals.coin = row.total
    else if (row.source === 'game') totals.games = row.total
    else if (row.source === 'note') totals.note = row.total
  }
  return {
    balance: wallet?.balance ?? 0,
    items: items.map((row) => row.item_id),
    bait: baitCounts(bait),
    today: totals,
  }
}

export async function claim(
  memberId: string,
  request: unknown,
  now: Date,
): Promise<ClaimOutcome> {
  const parsed = validateClaim(request, now)
  if (!parsed) return { error: 'invalid' }
  return transaction(async (client) => {
    const balance = await lockWallet(client, memberId)
    return applyClaim(client, memberId, parsed, balance)
  })
}

export async function claimBatch(
  memberId: string,
  requests: unknown[],
  now: Date,
): Promise<ClaimBatchResult> {
  if (requests.length > MAX_BATCH) {
    throw new Error(`claimBatch accepts at most ${MAX_BATCH} requests`)
  }
  return transaction(async (client) => {
    let balance = await lockWallet(client, memberId)
    const results: ClaimResult[] = []
    for (const request of requests) {
      const parsed = validateClaim(request, now)
      if (!parsed) continue
      const result = await applyClaim(client, memberId, parsed, balance)
      if ('error' in result) continue
      results.push(result)
      balance = result.balance
    }
    return { results, balance }
  })
}

/**
 * For trying the game out on a test deployment: every catalog item, free, plus stamps to spend.
 * Callers must refuse this outside test deployments; it is not an economy action.
 */
export async function unlockEverything(memberId: string, stamps: number): Promise<Wallet> {
  return transaction(async (client) => {
    await lockWallet(client, memberId)
    await client.query(
      `insert into wallet_items (member_id, item_id, price)
       select $1, item_id, 0 from unnest($2::text[]) as item_id
       on conflict do nothing`,
      // Room sizes and cleaning are left out, so the stamps can try knocking through and paying to clean;
      // the Advent Hunt's tree comes from starting the hunt, never a wallet row.
      [memberId, Object.keys(ITEMS).filter((itemId) => !itemId.startsWith('room:') && !itemId.startsWith('clean:') && !ITEMS[itemId].exclusiveGroup
        && ITEMS[itemId].earnedBy !== 'advent')],
    )
    const amount = Math.max(0, Math.floor(stamps))
    if (amount > 0) {
      // Recorded as a claim, so the ledger still adds up to the balance.
      await client.query(
        `insert into coin_claims (member_id, claim_key, source, amount) values ($1, $2, 'admin', $3)`,
        [memberId, `admin:${randomUUID()}`, amount],
      )
    }
    const updated = await client.query<{ balance: number }>(
      `update wallets set balance = balance + $2 where member_id = $1 returning balance`,
      [memberId, amount],
    )
    return walletOf(client, memberId, updated.rows[0].balance)
  })
}

/**
 * Takes back what admin unlocks gave, so a tester can play as anyone else would: the free items
 * (each unlock's rows share its claim's transaction time), the stamps, and, if some of those stamps
 * were already spent, the newest things bought since, until the books balance again.
 */
export async function undoAdminUnlock(memberId: string): Promise<Wallet> {
  return transaction(async (client) => {
    let balance = await lockWallet(client, memberId)
    const total = await client.query<{ stamps: number }>(
      `select coalesce(sum(amount), 0)::int as stamps from coin_claims where member_id = $1 and source = 'admin'`,
      [memberId],
    )
    const stamps = total.rows[0]?.stamps ?? 0
    await client.query(
      `delete from wallet_items w
        where w.member_id = $1 and w.price = 0 and not (w.item_id = any($2::text[]))
          and exists (select 1 from coin_claims c where c.member_id = w.member_id and c.source = 'admin' and c.at = w.at)`,
      [memberId, [...STARTER_PROPS]],
    )
    if (balance < stamps) {
      const spent = await client.query<{ item_id: string; price: number }>(
        `select item_id, price from wallet_items
          where member_id = $1 and price > 0
            and at >= (select min(at) from coin_claims where member_id = $1 and source = 'admin')
          order by at desc`,
        [memberId],
      )
      for (const row of spent.rows) {
        if (balance >= stamps) break
        await client.query(`delete from wallet_items where member_id = $1 and item_id = $2`, [memberId, row.item_id])
        balance += Number(row.price)
      }
    }
    await client.query(`delete from coin_claims where member_id = $1 and source = 'admin'`, [memberId])
    const updated = await client.query<{ balance: number }>(
      `update wallets set balance = $2 where member_id = $1 returning balance`,
      [memberId, Math.max(0, balance - stamps)],
    )
    return walletOf(client, memberId, updated.rows[0].balance)
  })
}

/** Copies of one piece a member may own; a room holds fewer things than this. */
export const MAX_COPIES = 50

/** Furniture can be bought again. An original is one per player, and clothes, walls and floors are kept once. */
export function canBuyAgain(itemId: string): boolean {
  return isBuyable(itemId) && ITEMS[itemId].kind === 'prop' && !ITEMS[itemId].exclusiveGroup
}

/**
 * One more copy of a piece. `have` is how many the buyer saw they owned: a retry of an order that already
 * went through finds more than that and is not charged again.
 */
export async function buyCopy(memberId: string, itemId: string, have: number): Promise<BuyResult> {
  if (!canBuyAgain(itemId)) return { error: 'unknown_item' }
  return transaction(async (client) => {
    const balance = await lockWallet(client, memberId)
    const { rows } = await client.query<{ count: number }>(
      `select count from wallet_items where member_id = $1 and item_id = $2`,
      [memberId, itemId],
    )
    const owned = rows[0]?.count ?? 0
    if (owned > have) return walletOf(client, memberId, balance)
    if (owned >= MAX_COPIES) return { error: 'too_many' }
    const price = priceOf(itemId) ?? 0
    if (balance < price) return { error: 'insufficient' }
    await client.query(
      `insert into wallet_items (member_id, item_id, price) values ($1, $2, $3)
       on conflict (member_id, item_id) do update
         set count = wallet_items.count + 1, price = wallet_items.price + excluded.price`,
      [memberId, itemId, price],
    )
    const updated = await client.query<{ balance: number }>(
      `update wallets set balance = balance - $2 where member_id = $1 returning balance`,
      [memberId, price],
    )
    return walletOf(client, memberId, updated.rows[0].balance)
  })
}

export function buy(memberId: string, itemId: string): Promise<BuyResult> {
  return buyItems(memberId, [itemId])
}

export async function buyItems(memberId: string, itemIds: readonly string[], maxPrice = Infinity): Promise<BuyResult> {
  if (itemIds.length === 0 || itemIds.length > 32 || itemIds.some((id) => !isBuyable(id))) {
    return { error: 'unknown_item' }
  }
  return transaction(async (client) => {
    const balance = await lockWallet(client, memberId)
    const groups = new Set(itemIds.map((id) => ITEMS[id].exclusiveGroup).filter(Boolean))
    const candidates = groups.size ? Object.keys(ITEMS).filter((id) => groups.has(ITEMS[id].exclusiveGroup)) : []
    const owned = await client.query<{ item_id: string }>(
      `select item_id from wallet_items where member_id = $1 and item_id = any($2::text[])`,
      [memberId, [...itemIds, ...candidates, ...ROOM_SIZES.map((size) => `room:${size.id}`)]],
    )
    const ownedIds = new Set(owned.rows.map((row) => row.item_id))
    const missing = [...new Set(itemIds)].filter((id) => !ownedIds.has(id))
    if (missing.length === 0) return walletOf(client, memberId, balance)
    const usedGroups = new Set([...ownedIds].map((id) => ITEMS[id].exclusiveGroup).filter(Boolean))
    for (const id of missing) {
      const group = ITEMS[id].exclusiveGroup
      if (!group) continue
      if (usedGroups.has(group)) return { error: 'already_owned' }
      usedGroups.add(group)
    }
    if (!roomSizesInOrder(missing.filter((id) => id.startsWith('room:')), ownedIds)) return { error: 'room_order' }
    const prices = missing.map((id) => priceOf(id) ?? 0)
    const price = prices.reduce((sum, cost) => sum + cost, 0)
    if (price > maxPrice) return { error: 'price_changed' }
    if (balance < price) return { error: 'insufficient' }

    await client.query(
      `insert into wallet_items (member_id, item_id, price)
       select $1, item_id, price from unnest($2::text[], $3::integer[]) as pieces(item_id, price)`,
      [memberId, missing, prices],
    )
    const updated = await client.query<{ balance: number }>(
      `update wallets set balance = balance - $2 where member_id = $1 returning balance`,
      [memberId, price],
    )
    return walletOf(client, memberId, updated.rows[0].balance)
  })
}

export async function grantWelcome(memberId: string): Promise<ClaimOutcome> {
  return claim(memberId, { source: 'welcome' }, new Date())
}

export async function grantNote(
  memberId: string,
  now: Date,
  tzOffset: number,
): Promise<ClaimOutcome> {
  return claim(memberId, { source: 'note', tzOffset }, now)
}

/** The broom's finishing reward, one five-stamp claim per local day. */
export async function grantSweep(
  memberId: string,
  now: Date,
  tzOffset: number,
): Promise<ClaimOutcome> {
  return claim(memberId, { source: 'sweep', tzOffset }, now)
}

/**
 * A won rock, paper, scissors round (presence ticket.ts verifyWin gives `round`): three stamps, once per
 * round key whoever presents it, and every won round pays.
 */
export async function grantRpsWin(
  memberId: string,
  round: string,
  now: Date,
  tzOffset: number,
): Promise<ClaimOutcome> {
  const day = localDay(tzOffset, now)
  const claimKey = `rps:${round}`
  const parsed: ParsedClaim = { source: 'rps', claimKey, day, requested: SOURCES.rps.amount, dailyCap: null }
  // Two accounts racing for one round: the unique coin_claims_rps_round index refuses the second insert.
  const run = (): Promise<ClaimOutcome> => transaction(async (client) => {
    const balance = await lockWallet(client, memberId)
    // A round pays once in all: a receipt passed to a second account is already spent.
    const spent = await client.query(`select 1 from coin_claims where claim_key = $1 and source = 'rps' limit 1`, [claimKey])
    if (spent.rows.length > 0) return { granted: 0, balance, capped: false, already: true }
    return applyClaim(client, memberId, parsed, balance)
  })
  try {
    return await run()
  } catch (err) {
    if ((err as { code?: string }).code !== '23505') throw err
    const row = await queryOne<{ balance: number }>(`select balance from wallets where member_id = $1`, [memberId])
    return { granted: 0, balance: row?.balance ?? 0, capped: false, already: true }
  }
}

export async function exportWallet(memberId: string): Promise<WalletExport> {
  const wallet = await queryOne<{ balance: number }>(
    `select balance from wallets where member_id = $1`,
    [memberId],
  )
  const claims = await query<{ claim_key: string; amount: number; at: Date }>(
    `select claim_key, amount, at from coin_claims where member_id = $1 order by at, claim_key`,
    [memberId],
  )
  const items = await query<{ item_id: string; price: number; count: number; at: Date }>(
    `select item_id, price, count, at from wallet_items where member_id = $1 order by at, item_id`,
    [memberId],
  )
  const bait = await query<{ bait_id: string; count: number }>(
    `select bait_id, count from wallet_bait where member_id = $1 order by bait_id`,
    [memberId],
  )
  return {
    balance: wallet?.balance ?? 0,
    claims: claims.map((row) => ({
      claim_key: row.claim_key,
      amount: row.amount,
      at: row.at.toISOString(),
    })),
    items: items.map((row) => ({ item_id: row.item_id, price: row.price, count: row.count, at: row.at.toISOString() })),
    bait: bait.map((row) => ({ bait_id: row.bait_id, count: row.count })),
  }
}

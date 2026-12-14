import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { isCatalogItem } from '../economy/catalog.ts'
import {
  POND_BAIT_COST,
  POND_CHAIN_MAX,
  POND_NET_COST,
  POND_TIRE_SWING_ITEM,
  POND_SCOOP_GAP_MS,
  POND_TRADE_MAX,
  POND_WAGER_DAILY_CAP,
  POND_WAGER_MAX,
  POND_WAGER_MIN,
  isPondBait,
  isPondJunk,
  isPondTier,
  isPondTradeItem,
  isoWeek,
  issuePondTicket,
  pondBountiesFor,
  pondBountyProgress,
  pondCatchStamps,
  pondChainPayout,
  pondFishTradeStamps,
  pondMoon,
  pondNetSpeciesFor,
  pondNetSpeciesProbability,
  pondNibblesFor,
  pondNonce,
  pondOdds,
  pondRoll,
  pondShadowFor,
  pondSizeFor,
  pondSpeciesById,
  pondSpeciesFor,
  pondSpeciesProbability,
  pondTreasureFor,
  pondTreasureLoot,
  pondTradePrice,
  pondTradePrices,
  pondKeepsakeItem,
  pondDecorFor,
  pondKeepsakeFor,
  type PondKeepsake,
  type PondBucketItemId,
  pondSpecialFor,
  POND_SPECIAL_STAMPS,
  pondGradeDry,
  pondRepeatFamily,
  pondVariantFor,
  pondVariantOdds,
  POND_GRADE_DRY_SPELL,
  POND_VARIANTS,
  type PondRecentCatch,
  readPondTicket,
  type PondBaitId,
  type PondBountyCatch,
  type PondFishId,
  type PondOdds,
  type PondSpecies,
  type PondTier,
  type PondTreasure,
  type PondVariant,
  type PondWager,
} from '../economy/pond.ts'
import { SOURCES } from '../economy/rules.ts'
import { hit } from '../infra/rate-limit.ts'
import { transaction } from '../infra/db.ts'

export interface PondState {
  streak: number
  pity: number
  lucky: number
  chainLevel: number
  chainPot: number
  chainCatch: string | null
  wageredDay: string | null
  wageredToday: number
  ownsNet: boolean
  lastScoopAt: Date | null
}

export interface PondStateView {
  /** The member's museum stamp balance, the same wallet the rest of the app uses. */
  stamps: number
  bait: Record<string, number>
  /** Everything in the member's bucket, by fish id or junk id; ids with no count are left out. */
  bucket: Record<string, number>
  /** The junk slice of the bucket, kept for older clients; new clients should read `bucket`. */
  junk: Record<string, number>
  /** The bucket's fish by species and variant, so Wade's list can name the fish actually caught. */
  fish: Array<{ item: string; variant: PondVariant; count: number }>
  /** Wade's server-set stamp price for every fish and junk id; never computed by the client. */
  prices: Record<string, number>
  streak: number
  chain: { level: number; pot: number }
  lucky: number
  pity: number
  wageredToday: number
  ownsNet: boolean
  moon: 'full' | 'other'
  odds: PondOdds
}

interface PondStateRow {
  streak: number
  pity: number
  lucky: number
  chain_level: number
  chain_pot: number
  chain_catch: string | null
  wagered_day: string | null
  wagered_today: number
  owns_net: boolean
  last_scoop_at: Date | null
}

const ONCE = { limit: 1, windowSeconds: 5 * 60 }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10)
}

type PondEarnSource = 'pondCatch' | 'pondTreasure' | 'pondBounty' | 'pondSpecial' | 'pondJunk'

const POND_SOURCE_CAP: Record<PondEarnSource, number> = {
  pondCatch: SOURCES.pondCatch.cap,
  pondTreasure: SOURCES.pondTreasure.cap,
  pondBounty: SOURCES.pondBounty.cap,
  pondSpecial: SOURCES.pondSpecial.cap,
  pondJunk: SOURCES.pondJunk.cap,
}

async function walletBalance(client: PoolClient, memberId: string): Promise<number> {
  await client.query(`insert into wallets (member_id) values ($1) on conflict do nothing`, [memberId])
  const { rows } = await client.query<{ balance: number }>(
    `select balance from wallets where member_id = $1`,
    [memberId],
  )
  return rows[0]?.balance ?? 0
}

async function lockWalletBalance(client: PoolClient, memberId: string): Promise<number> {
  await client.query(`insert into wallets (member_id) values ($1) on conflict do nothing`, [memberId])
  const { rows } = await client.query<{ balance: number }>(
    `select balance from wallets where member_id = $1 for update`,
    [memberId],
  )
  return rows[0]?.balance ?? 0
}

async function addStamps(client: PoolClient, memberId: string, amount: number): Promise<number> {
  if (amount <= 0) return walletBalance(client, memberId)
  const { rows } = await client.query<{ balance: number }>(
    `update wallets set balance = balance + $2 where member_id = $1 returning balance`,
    [memberId, amount],
  )
  return rows[0]?.balance ?? 0
}

async function spendStamps(client: PoolClient, memberId: string, amount: number): Promise<boolean> {
  if (amount <= 0) return true
  const { rows } = await client.query(
    `update wallets set balance = balance - $2 where member_id = $1 and balance >= $2 returning balance`,
    [memberId, amount],
  )
  return rows.length > 0
}

/**
 * Credits a pond reward into the shared wallet and records it in coin_claims, the same ledger the
 * rest of the economy uses. Each source has a daily ceiling following the game/note pattern.
 */
async function creditPond(
  client: PoolClient,
  memberId: string,
  source: PondEarnSource,
  claimKey: string,
  day: string,
  amount: number,
): Promise<number> {
  if (!Number.isFinite(amount) || amount <= 0) return 0
  const used = await client.query<{ total: number }>(
    `select coalesce(sum(amount), 0)::int as total
       from coin_claims
      where member_id = $1 and source = $2 and day = $3`,
    [memberId, source, day],
  )
  const remaining = Math.max(0, POND_SOURCE_CAP[source] - used.rows[0].total)
  const granted = Math.min(Math.floor(amount), remaining)
  if (granted <= 0) return 0
  const inserted = await client.query(
    `insert into coin_claims (member_id, claim_key, source, day, amount)
     values ($1, $2, $3, $4, $5)
     on conflict do nothing
     returning claim_key`,
    [memberId, claimKey, source, day, granted],
  )
  if (inserted.rows.length === 0) return 0
  await addStamps(client, memberId, granted)
  return granted
}

function stateOf(row: PondStateRow): PondState {
  return {
    streak: row.streak,
    pity: row.pity,
    lucky: row.lucky,
    chainLevel: row.chain_level,
    chainPot: row.chain_pot,
    chainCatch: row.chain_catch,
    wageredDay: row.wagered_day,
    wageredToday: row.wagered_today,
    ownsNet: row.owns_net,
    lastScoopAt: row.last_scoop_at,
  }
}

async function readPondState(client: PoolClient, memberId: string): Promise<PondState> {
  await client.query(`insert into pond_state (member_id) values ($1) on conflict do nothing`, [memberId])
  const { rows } = await client.query<PondStateRow>(
    `select streak, pity, lucky, chain_level, chain_pot, chain_catch,
            wagered_day::text as wagered_day, wagered_today, owns_net, last_scoop_at
       from pond_state where member_id = $1`,
    [memberId],
  )
  return stateOf(rows[0])
}

async function lockPondState(client: PoolClient, memberId: string): Promise<PondState> {
  await client.query(`insert into pond_state (member_id) values ($1) on conflict do nothing`, [memberId])
  const { rows } = await client.query<PondStateRow>(
    `select streak, pity, lucky, chain_level, chain_pot, chain_catch,
            wagered_day::text as wagered_day, wagered_today, owns_net, last_scoop_at
       from pond_state where member_id = $1 for update`,
    [memberId],
  )
  return stateOf(rows[0])
}

async function savePondState(client: PoolClient, memberId: string, state: PondState): Promise<void> {
  await client.query(
    `update pond_state
        set streak = $2, pity = $3, lucky = $4,
            chain_level = $5, chain_pot = $6, chain_catch = $7,
            wagered_day = $8, wagered_today = $9, owns_net = $10, last_scoop_at = $11,
            updated_at = now()
      where member_id = $1`,
    [
      memberId,
      state.streak,
      state.pity,
      state.lucky,
      state.chainLevel,
      state.chainPot,
      state.chainCatch,
      state.wageredDay,
      state.wageredToday,
      state.ownsNet,
      state.lastScoopAt,
    ],
  )
}

/** The member's latest landed catches, newest first: enough for the repeat and dry-spell rules. */
async function recentCatches(client: PoolClient, memberId: string): Promise<PondRecentCatch[]> {
  const { rows } = await client.query<PondRecentCatch>(
    `select species, variant from pond_catches where member_id = $1 order by at desc limit $2`,
    [memberId, Math.max(2, POND_GRADE_DRY_SPELL)],
  )
  return rows
}

/** Grades of this family the member hasn't landed yet. */
async function missingGrades(client: PoolClient, memberId: string, species: string): Promise<PondVariant[]> {
  const { rows } = await client.query<{ variant: string }>(
    `select distinct variant from pond_catches where member_id = $1 and species = $2`,
    [memberId, species],
  )
  const caught = new Set(rows.map((row) => row.variant))
  return POND_VARIANTS.filter((variant) => !caught.has(variant))
}

export async function baitOf(client: PoolClient, memberId: string): Promise<Record<string, number>> {
  const { rows } = await client.query<{ bait_id: string; count: number }>(
    `select bait_id, count from wallet_bait
      where member_id = $1 and bait_id <> 'worm' and count > 0
      order by bait_id`,
    [memberId],
  )
  return Object.fromEntries(rows.map((row) => [row.bait_id, row.count]))
}

/** Everything a member is holding for Wade, by fish or junk id; empty rows are never stored. */
export async function bucketOf(client: PoolClient, memberId: string): Promise<Record<string, number>> {
  const { rows } = await client.query<{ item_id: string; count: number }>(
    `select item_id, sum(count)::int as count from pond_bucket where member_id = $1
      group by item_id order by item_id`,
    [memberId],
  )
  return Object.fromEntries(rows.map((row) => [row.item_id, row.count]))
}

/** The bucket's fish by species and variant (junk has no variant and stays in `bucket`). */
export async function fishOf(
  client: PoolClient,
  memberId: string,
): Promise<Array<{ item: string; variant: PondVariant; count: number }>> {
  const { rows } = await client.query<{ item_id: string; variant: string; count: number }>(
    `select item_id, variant, count from pond_bucket where member_id = $1 order by item_id, variant`,
    [memberId],
  )
  return rows
    .filter((row) => !isPondJunk(row.item_id))
    .map((row) => ({ item: row.item_id, variant: row.variant as PondVariant, count: row.count }))
}

/** The junk slice of the bucket, kept for clients that still read `state.junk`. */
export async function junkOf(client: PoolClient, memberId: string): Promise<Record<string, number>> {
  const bucket = await bucketOf(client, memberId)
  return Object.fromEntries(Object.entries(bucket).filter(([itemId]) => isPondJunk(itemId)))
}

function junkFromBucket(bucket: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(bucket).filter(([itemId]) => isPondJunk(itemId)))
}

async function stateView(
  client: PoolClient,
  memberId: string,
  state: PondState,
  now: Date,
  options: { bait?: PondBaitId; chain?: boolean } = {},
): Promise<PondStateView> {
  const bait = options.bait ?? 'worm'
  const chainLevel = options.chain ? Math.max(1, state.chainLevel) : 0
  const wageredToday = state.wageredDay === utcDay(now) ? state.wageredToday : 0
  const bucket = await bucketOf(client, memberId)
  return {
    stamps: await walletBalance(client, memberId),
    bait: await baitOf(client, memberId),
    bucket,
    junk: junkFromBucket(bucket),
    fish: await fishOf(client, memberId),
    prices: pondTradePrices(),
    streak: state.streak,
    chain: { level: state.chainLevel, pot: state.chainPot },
    lucky: state.lucky,
    pity: state.pity,
    wageredToday,
    ownsNet: state.ownsNet,
    moon: pondMoon(now),
    odds: pondOdds({
      bait,
      chainLevel,
      pity: state.pity,
      repeat: pondRepeatFamily(await recentCatches(client, memberId)),
    }),
  }
}

export async function getPondState(
  memberId: string,
  now = new Date(),
  options: { bait?: PondBaitId; chain?: boolean } = {},
): Promise<PondStateView> {
  return transaction(async (client) => {
    const state = await readPondState(client, memberId)
    return stateView(client, memberId, state, now, options)
  })
}

export type PondBaitResult = { state: PondStateView } | { error: 'unknown_bait' | 'insufficient' }

export async function buyPondBait(memberId: string, baitId: string): Promise<PondBaitResult> {
  if (baitId === 'worm' || !isPondBait(baitId)) return { error: 'unknown_bait' }
  const { pack, cost } = POND_BAIT_COST[baitId]
  return transaction(async (client) => {
    const state = await lockPondState(client, memberId)
    const balance = await lockWalletBalance(client, memberId)
    if (balance < cost) return { error: 'insufficient' }
    await spendStamps(client, memberId, cost)
    await client.query(
      `insert into wallet_bait (member_id, bait_id, count) values ($1, $2, $3)
       on conflict (member_id, bait_id) do update set count = wallet_bait.count + excluded.count`,
      [memberId, baitId, pack],
    )
    await savePondState(client, memberId, state)
    return { state: await stateView(client, memberId, state, new Date()) }
  })
}

export type PondNetResult = { state: PondStateView } | { error: 'insufficient' | 'owned' }

export async function buyPondNet(memberId: string): Promise<PondNetResult> {
  return transaction(async (client) => {
    const state = await lockPondState(client, memberId)
    const balance = await lockWalletBalance(client, memberId)
    if (state.ownsNet) return { error: 'owned' as const }
    if (balance < POND_NET_COST) return { error: 'insufficient' as const }
    await spendStamps(client, memberId, POND_NET_COST)
    const next = { ...state, ownsNet: true }
    await savePondState(client, memberId, next)
    return { state: await stateView(client, memberId, next, new Date()) }
  })
}

export type PondCastError =
  | 'invalid_bait'
  | 'invalid_wager'
  | 'no_bait'
  | 'insufficient'
  | 'wager_cap'
  | 'no_chain'

export type PondCastResult =
  | {
      ticket: string
      shadow: 'tiny' | 'small' | 'big' | 'huge'
      nibbles: number
      fight: number
      treasure: boolean
      wager: PondWager | null
      state: PondStateView
    }
  | { error: PondCastError }

export async function castPond(
  memberId: string,
  request: unknown,
  secret: string,
  now = new Date(),
): Promise<PondCastResult> {
  if (!isRecord(request)) return { error: 'invalid_bait' }
  const baitValue = request.bait === undefined ? 'worm' : request.bait
  if (!isPondBait(baitValue)) return { error: 'invalid_bait' }
  const bait = baitValue

  let wanted: { tier: PondTier; stake: number } | null = null
  if (request.wager !== undefined && request.wager !== null) {
    if (!isRecord(request.wager)) return { error: 'invalid_wager' }
    const tier = request.wager.tier
    const stake = request.wager.stake
    if (
      !isPondTier(tier) ||
      !Number.isSafeInteger(stake) ||
      (stake as number) < POND_WAGER_MIN ||
      (stake as number) > POND_WAGER_MAX
    ) {
      return { error: 'invalid_wager' }
    }
    wanted = { tier, stake: stake as number }
  }

  const chain = request.chain === true
  const nonce = pondNonce()
  const treasure = pondTreasureFor(pondRoll(secret, 'treasure', nonce))

  return transaction(async (client) => {
    const state = await lockPondState(client, memberId)
    const balance = await lockWalletBalance(client, memberId)
    const day = utcDay(now)
    const wagered = state.wageredDay === day ? state.wageredToday : 0

    if (chain && state.chainLevel <= 0) return { error: 'no_chain' as const }
    if (wanted) {
      if (wagered + wanted.stake > POND_WAGER_DAILY_CAP) return { error: 'wager_cap' as const }
      if (balance < wanted.stake) return { error: 'insufficient' as const }
    }

    const config = {
      bait,
      chainLevel: chain ? state.chainLevel : 0,
      pity: state.pity,
      repeat: pondRepeatFamily(await recentCatches(client, memberId)),
    }
    const odds = pondOdds(config)
    if (wanted && !(odds.payouts[wanted.tier] > 0)) return { error: 'invalid_wager' as const }

    if (bait !== 'worm') {
      const spent = await client.query(
        `update wallet_bait set count = count - 1
          where member_id = $1 and bait_id = $2 and count > 0
          returning count`,
        [memberId, bait],
      )
      if (spent.rows.length === 0) return { error: 'no_bait' as const }
    }

    const species = pondSpeciesFor(pondRoll(secret, 'species', nonce), config)
    const fish = pondSpeciesById(species)
    const lucky = state.lucky > 0
    const wager: PondWager | null = wanted
      ? { ...wanted, multiplier: odds.payouts[wanted.tier] }
      : null

    if (wanted) await spendStamps(client, memberId, wanted.stake)
    const next: PondState = {
      ...state,
      pity: fish.tier === 'legendary' ? state.pity : state.pity + 1,
      lucky: lucky ? state.lucky - 1 : state.lucky,
      wageredDay: day,
      wageredToday: wanted ? wagered + wanted.stake : wagered,
    }
    await savePondState(client, memberId, next)

    return {
      ticket: issuePondTicket(secret, memberId, now.getTime(), bait, {
        nonce,
        species,
        wager,
        chainLevel: chain ? state.chainLevel : 0,
        chainPot: chain ? state.chainPot : 0,
        lucky,
        treasure,
      }),
      shadow: pondShadowFor(pondRoll(secret, 'shadow', nonce), fish.tier),
      nibbles: pondNibblesFor(pondRoll(secret, 'nibbles', nonce)),
      fight: fish.fight,
      treasure,
      wager,
      state: await stateView(client, memberId, next, now, { bait, chain }),
    }
  })
}

export type PondReelError =
  | 'invalid'
  | 'invalid_ticket'
  | 'too_soon'
  | 'expired'
  | 'used_ticket'

export interface PondCatch {
  id: string
  species: PondFishId
  tier: PondTier
  variant: PondVariant
  sizeCm: number
  trophy: boolean
  /** The catch-time value used by the haul board and stamp bounties; it is not paid on landing. */
  stamps: number
  /** Wade's server-set price for the fish once it is sold from the bucket. */
  tradePrice: number
  breakdown: { base: number; size: number; variant: number; streak: number }
  isNewSpecies: boolean
  isNewVariant: boolean
  personalBest: boolean
}

export type PondReelResult =
  | {
      catch: PondCatch
      treasure: PondTreasure | null
      /** Stamps for landing today's special fish, the first time today. */
      special: { stamps: number } | null
      /** A gadget handed over by this catch, the first time it is landed. */
      keepsake: PondKeepsake | null
      wagerWon: number | null
      chainPaid: number | null
      trophyCollected: boolean
      state: PondStateView
    }
  | { lost: true; state: PondStateView }
  | { error: PondReelError }

async function addBait(client: PoolClient, memberId: string, baitId: PondBaitId, count: number): Promise<void> {
  await client.query(
    `insert into wallet_bait (member_id, bait_id, count) values ($1, $2, $3)
     on conflict (member_id, bait_id) do update set count = wallet_bait.count + excluded.count`,
    [memberId, baitId, count],
  )
}

async function addBucket(
  client: PoolClient,
  memberId: string,
  itemId: PondBucketItemId,
  count: number,
  variant: PondVariant = 'normal',
): Promise<void> {
  await client.query(
    `insert into pond_bucket (member_id, item_id, variant, count) values ($1, $2, $3, $4)
     on conflict (member_id, item_id, variant) do update set count = pond_bucket.count + excluded.count`,
    [memberId, itemId, variant, count],
  )
}

interface LandedCatchInput {
  species: PondSpecies
  variant: PondVariant
  size: { sizeCm: number; trophy: boolean }
  stamps: number
  breakdown: PondCatch['breakdown']
  odds: number
  score: number
}

interface LandedCatchResult {
  catch: PondCatch
  special: { stamps: number } | null
  keepsake: PondKeepsake | null
  trophyCollected: boolean
}

/** The journal, wallet, keepsake, special and trophy work shared by every landed catch. */
async function recordLandedCatch(
  client: PoolClient,
  memberId: string,
  caught: LandedCatchInput,
  now: Date,
): Promise<LandedCatchResult> {
  const { species, variant, size } = caught
  const prior = await client.query<{ species_count: number; variant_count: number; best: number | null }>(
    `select count(*) filter (where species = $2)::int as species_count,
            count(*) filter (where species = $2 and variant = $3)::int as variant_count,
            max(size_cm) filter (where species = $2) as best
       from pond_catches where member_id = $1`,
    [memberId, species.id, variant],
  )
  const earlier = prior.rows[0]
  const isNewSpecies = earlier.species_count === 0
  const isNewVariant = earlier.variant_count === 0
  const personalBest = earlier.best === null || size.sizeCm > earlier.best

  const inserted = await client.query<{ id: string }>(
    `insert into pond_catches
       (member_id, species, tier, variant, size_cm, pearls, odds, week, at, chained, score, trophy)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, false, $10, $11)
     returning id`,
    [
      memberId,
      species.id,
      species.tier,
      variant,
      size.sizeCm,
      caught.stamps,
      caught.odds,
      isoWeek(now),
      now,
      caught.score,
      size.trophy,
    ],
  )
  const catchId = inserted.rows[0].id

  // The fish itself goes to Wade's bucket; only the catch-time value stays on the journal row.
  await addBucket(client, memberId, species.id, 1, variant)

  const itemId = `prop:fish-${species.id}`
  const collected = isCatalogItem(itemId)
    ? await client.query(
        `insert into wallet_items (member_id, item_id, price) values ($1, $2, 0)
         on conflict do nothing
         returning item_id`,
        [memberId, itemId],
      )
    : { rows: [] }

  // Landing the Basic or Fine sunken treasure for the first time hands over its gadget.
  const gadget = pondKeepsakeFor(species.id, variant)
  let keepsake: PondKeepsake | null = null
  if (gadget) {
    const added = await client.query(
      `insert into wallet_items (member_id, item_id, price) values ($1, $2, 0) on conflict do nothing returning item_id`,
      [memberId, pondKeepsakeItem(gadget)],
    )
    if (added.rows.length > 0) keepsake = gadget
  }
  const decor = pondDecorFor(species.id, variant)
  if (decor) {
    await client.query(`insert into wallet_items (member_id, item_id, price) values ($1, $2, 0) on conflict do nothing`, [memberId, decor])
  }

  const today = pondSpecialFor(utcDay(now))
  let specialStamps = 0
  if (today.species === species.id && today.variant === variant) {
    const won = await client.query(
      `insert into pond_special_claims (member_id, day) values ($1, $2) on conflict do nothing returning day`,
      [memberId, utcDay(now)],
    )
    if (won.rows.length > 0) specialStamps = POND_SPECIAL_STAMPS
  }

  return {
    catch: {
      id: catchId,
      species: species.id,
      tier: species.tier,
      variant,
      sizeCm: size.sizeCm,
      trophy: size.trophy,
      stamps: caught.stamps,
      tradePrice: pondFishTradeStamps(species.id),
      breakdown: caught.breakdown,
      isNewSpecies,
      isNewVariant,
      personalBest,
    },
    special: specialStamps > 0 ? { stamps: specialStamps } : null,
    keepsake,
    trophyCollected: collected.rows.length > 0,
  }
}

export async function reelPond(
  memberId: string,
  request: unknown,
  secret: string,
  now = new Date(),
): Promise<PondReelResult> {
  if (!isRecord(request)) return { error: 'invalid' }
  const landed = request.landed
  if (typeof landed !== 'boolean') return { error: 'invalid' }
  const perfectCast = request.perfectCast === true
  const treasureGrabbed = request.treasureGrabbed === true

  const check = readPondTicket(secret, request.ticket, memberId, now.getTime())
  if (!check.ok) {
    return { error: check.reason === 'invalid' ? 'invalid_ticket' : check.reason }
  }

  const once = await hit(`pond-ticket:${check.nonce}`, ONCE)
  if (!once.allowed) return { error: 'used_ticket' }

  return transaction(async (client) => {
    const state = await lockPondState(client, memberId)
    await lockWalletBalance(client, memberId)
    const species = pondSpeciesById(check.species)

    if (!landed) {
      const next: PondState = {
        ...state,
        streak: 0,
        pity: species.tier === 'legendary' ? state.pity + 1 : state.pity,
        chainLevel: 0,
        chainPot: 0,
        chainCatch: null,
      }
      await savePondState(client, memberId, next)
      return { lost: true as const, state: await stateView(client, memberId, next, now) }
    }

    const moon = pondMoon(now)
    const size = pondSizeFor(pondRoll(secret, 'size', check.nonce), species.id, perfectCast)
    const recent = await recentCatches(client, memberId)
    const grade = {
      missing: await missingGrades(client, memberId, species.id),
      dry: pondGradeDry(recent),
    }
    const variant = pondVariantFor(pondRoll(secret, 'variant', check.nonce), check.lucky, moon === 'full', grade)
    const streak = state.streak + 1
    const { stamps: catchStamps, breakdown } = pondCatchStamps(species.id, size.sizeCm, variant, streak)
    const { stamps: score } = pondCatchStamps(species.id, size.sizeCm, variant, 1)

    const castPity =
      species.tier === 'legendary' ? state.pity : Math.max(0, state.pity - 1)
    const speciesOdds = pondSpeciesProbability(
      { bait: check.bait, chainLevel: check.chainLevel, pity: castPity, repeat: pondRepeatFamily(recent) },
      species.id,
    )
    const variantOdds =
      pondVariantOdds(check.lucky, moon === 'full', grade).find((row) => row.variant === variant)?.probability ?? 1

    const wagerWon = check.wager
      ? species.tier === check.wager.tier
        ? Math.round(check.wager.stake * check.wager.multiplier)
        : 0
      : null
    const chainPaid = check.chainLevel > 0 ? pondChainPayout(check.chainPot, check.chainLevel) : null

    let treasure: PondTreasure | null = null
    let treasureStamps = 0
    let lucky = state.lucky
    if (check.treasure && treasureGrabbed) {
      treasure = pondTreasureLoot(
        pondRoll(secret, 'loot', check.nonce),
        pondRoll(secret, 'loot-detail', check.nonce),
      )
      if (treasure.kind === 'stamps') treasureStamps = treasure.stamps
      else if (treasure.kind === 'bait') await addBait(client, memberId, treasure.bait, treasure.count)
      else if (treasure.kind === 'charm') lucky = treasure.casts
      else if (treasure.kind === 'junk') await addBucket(client, memberId, treasure.junk, 1)
    }

    const recorded = await recordLandedCatch(
      client,
      memberId,
      {
        species,
        variant,
        size,
        stamps: catchStamps,
        breakdown,
        odds: speciesOdds * variantOdds,
        score,
      },
      now,
    )

    const day = utcDay(now)
    if (treasureStamps > 0) {
      await creditPond(client, memberId, 'pondTreasure', `pond-treasure:${check.nonce}`, day, treasureStamps)
    }
    if (recorded.special) {
      await creditPond(client, memberId, 'pondSpecial', `pond-special:${day}`, day, recorded.special.stamps)
    }
    // A won wager returns the stake plus the fishmonger's cut; the chain returns its pot.
    await addStamps(client, memberId, (wagerWon ?? 0) + (chainPaid ?? 0))

    const next: PondState = {
      ...state,
      streak,
      pity: species.tier === 'legendary' ? 0 : state.pity,
      lucky,
      chainLevel: 0,
      chainPot: 0,
      chainCatch: null,
    }
    await savePondState(client, memberId, next)

    return {
      catch: recorded.catch,
      treasure,
      special: recorded.special,
      keepsake: recorded.keepsake,
      wagerWon,
      chainPaid,
      trophyCollected: recorded.trophyCollected,
      state: await stateView(client, memberId, next, now),
    }
  })
}

export type PondScoopError = 'no_net' | 'too_soon'

export type PondScoopResult =
  | {
      catch: PondCatch
      treasure: null
      special: { stamps: number } | null
      keepsake: PondKeepsake | null
      wagerWon: null
      chainPaid: null
      trophyCollected: boolean
      state: PondStateView
    }
  | { error: PondScoopError }

export async function scoopPond(
  memberId: string,
  secret: string,
  now = new Date(),
): Promise<PondScoopResult> {
  return transaction(async (client) => {
    const state = await lockPondState(client, memberId)
    await lockWalletBalance(client, memberId)
    if (!state.ownsNet) return { error: 'no_net' as const }
    if (state.lastScoopAt !== null && now.getTime() - state.lastScoopAt.getTime() < POND_SCOOP_GAP_MS) {
      return { error: 'too_soon' as const }
    }

    const nonce = pondNonce()
    const species = pondSpeciesById(pondNetSpeciesFor(pondRoll(secret, 'species', nonce)))
    const variant = 'normal' as const
    const size = pondSizeFor(pondRoll(secret, 'size', nonce), species.id)
    const streak = state.streak + 1
    const { stamps: catchStamps, breakdown } = pondCatchStamps(species.id, size.sizeCm, variant, streak)
    const { stamps: score } = pondCatchStamps(species.id, size.sizeCm, variant, 1)

    const recorded = await recordLandedCatch(
      client,
      memberId,
      {
        species,
        variant,
        size,
        stamps: catchStamps,
        breakdown,
        odds: pondNetSpeciesProbability(species.id),
        score,
      },
      now,
    )

    const day = utcDay(now)
    if (recorded.special) {
      await creditPond(client, memberId, 'pondSpecial', `pond-special:${day}`, day, recorded.special.stamps)
    }

    // Scooping leaves pity, lucky and the chain alone; it is a small catch, not a cast.
    const next: PondState = {
      ...state,
      streak,
      lastScoopAt: now,
    }
    await savePondState(client, memberId, next)

    return {
      catch: recorded.catch,
      treasure: null,
      special: recorded.special,
      keepsake: recorded.keepsake,
      wagerWon: null,
      chainPaid: null,
      trophyCollected: recorded.trophyCollected,
      state: await stateView(client, memberId, next, now),
    }
  })
}

export type PondChainResult = { state: PondStateView } | { error: 'not_chainable' }

export async function chainPondBait(
  memberId: string,
  catchId: unknown,
  now = new Date(),
): Promise<PondChainResult> {
  if (typeof catchId !== 'string') return { error: 'not_chainable' }
  return transaction(async (client) => {
    const state = await lockPondState(client, memberId)
    if (state.chainLevel >= POND_CHAIN_MAX) return { error: 'not_chainable' as const }

    const { rows } = await client.query<{ id: string; tier: string; stamps: number; chained: boolean }>(
      `select id, tier, pearls as stamps, chained
         from pond_catches where member_id = $1
        order by at desc, id desc
        limit 1`,
      [memberId],
    )
    const last = rows[0]
    if (!last || last.id !== catchId || last.chained) return { error: 'not_chainable' as const }
    if (last.tier !== 'common' && last.tier !== 'uncommon') return { error: 'not_chainable' as const }

    await client.query(`update pond_catches set chained = true where id = $1`, [catchId])
    const next: PondState = {
      ...state,
      chainLevel: state.chainLevel + 1,
      chainPot: state.chainPot + last.stamps,
      chainCatch: catchId,
    }
    await savePondState(client, memberId, next)
    return { state: await stateView(client, memberId, next, now) }
  })
}

export interface PondBountyView {
  id: string
  text: string
  progress: number
  target: number
  reward: number
  done: boolean
  claimed: boolean
}

export interface PondBountiesView {
  day: string
  bounties: PondBountyView[]
}

export type PondBountyClaimResult =
  | { state: PondStateView; bounties: PondBountiesView }
  | { error: 'invalid' | 'not_done' | 'already_claimed' }

interface BountyCatchRow {
  species: string
  tier: string
  variant: string
  size_cm: number
  trophy: boolean
  stamps: number
}

async function bountyCatches(
  client: PoolClient,
  memberId: string,
  day: string,
): Promise<PondBountyCatch[]> {
  const start = new Date(`${day}T00:00:00.000Z`)
  const end = new Date(start.getTime() + 86_400_000)
  const { rows } = await client.query<BountyCatchRow>(
    `select species, tier, variant, size_cm, trophy, pearls as stamps
       from pond_catches
      where member_id = $1 and at >= $2 and at < $3`,
    [memberId, start, end],
  )
  return rows.map((row) => ({
    species: row.species as PondFishId,
    tier: row.tier as PondTier,
    variant: row.variant as PondVariant,
    sizeCm: row.size_cm,
    trophy: row.trophy,
    stamps: row.stamps,
  }))
}

async function bountyViews(
  client: PoolClient,
  memberId: string,
  now: Date,
): Promise<PondBountiesView> {
  const day = utcDay(now)
  const catches = await bountyCatches(client, memberId, day)
  const claimed = await client.query<{ bounty_id: string }>(
    `select bounty_id from pond_bounty_claims where member_id = $1 and day = $2`,
    [memberId, day],
  )
  const claimedIds = new Set(claimed.rows.map((row) => row.bounty_id))
  return {
    day,
    bounties: pondBountiesFor(day).map((bounty) => {
      const progress = pondBountyProgress(bounty, catches)
      return {
        id: bounty.id,
        text: bounty.text,
        progress,
        target: bounty.target,
        reward: bounty.reward,
        done: progress >= bounty.target,
        claimed: claimedIds.has(bounty.id),
      }
    }),
  }
}

export async function getPondBounties(
  memberId: string,
  now = new Date(),
): Promise<PondBountiesView> {
  return transaction(async (client) => bountyViews(client, memberId, now))
}

export async function claimPondBounty(
  memberId: string,
  bountyId: unknown,
  now = new Date(),
): Promise<PondBountyClaimResult> {
  if (typeof bountyId !== 'string') return { error: 'invalid' }
  return transaction(async (client) => {
    const state = await lockPondState(client, memberId)
    await lockWalletBalance(client, memberId)
    const day = utcDay(now)
    const bounty = pondBountiesFor(day).find((entry) => entry.id === bountyId)
    if (!bounty) return { error: 'invalid' as const }

    const catches = await bountyCatches(client, memberId, day)
    if (pondBountyProgress(bounty, catches) < bounty.target) {
      return { error: 'not_done' as const }
    }

    const inserted = await client.query(
      `insert into pond_bounty_claims (member_id, day, bounty_id)
       values ($1, $2, $3)
       on conflict do nothing
       returning bounty_id`,
      [memberId, day, bounty.id],
    )
    if (inserted.rows.length === 0) return { error: 'already_claimed' as const }

    await creditPond(
      client,
      memberId,
      'pondBounty',
      `pond-bounty:${day}:${bounty.id}`,
      day,
      bounty.reward,
    )
    return {
      state: await stateView(client, memberId, state, now),
      bounties: await bountyViews(client, memberId, now),
    }
  })
}

export type PondTradeError = 'unknown_item' | 'no_item' | 'invalid_count'

export interface PondTraded {
  item: string
  count: number
  /** The advertised stamp price for one item. */
  price: number
  /** Stamps actually credited; the first old tire becomes a tire swing instead. */
  stamps: number
  /** The variant sold when the request named one. */
  variant?: PondVariant
}

export type PondTradeResult =
  | {
      /** The wallet balance after the trade, the same number as `state.stamps`. */
      stamps: number
      balance: number
      bucket: Record<string, number>
      /** The junk slice of the bucket, kept for older clients. */
      junk: Record<string, number>
      /** The item handed over, if this trade granted one (the first old tire's swing). */
      item: string | null
      sold: PondTraded
      state: PondStateView
    }
  | { error: PondTradeError }

/**
 * Wade's trade, priced by the server. The requested number of items leaves the bucket in the same
 * transaction that credits stamps. A fresh claim key means a retry after an unknown outcome cannot
 * pay twice: the bucket row is already gone, so it gets `no_item` (409).
 */
export async function tradePondItem(
  memberId: string,
  itemId: unknown,
  count: unknown = 1,
  now = new Date(),
  variant?: unknown,
): Promise<PondTradeResult> {
  if (!isPondTradeItem(itemId)) return { error: 'unknown_item' }
  // A named variant sells that exact kind of fish; without one the species sells plainest first.
  if (variant !== undefined && !(POND_VARIANTS as readonly unknown[]).includes(variant)) {
    return { error: 'unknown_item' }
  }
  const quantity = count as number
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > POND_TRADE_MAX) {
    return { error: 'invalid_count' }
  }

  return transaction(async (client) => {
    const state = await lockPondState(client, memberId)
    await lockWalletBalance(client, memberId)

    const held = await client.query<{ variant: PondVariant; count: number }>(
      `select variant, count from pond_bucket
        where member_id = $1 and item_id = $2 and ($3::text is null or variant = $3) for update`,
      [memberId, itemId, variant ?? null],
    )
    const rows = [...held.rows].sort(
      (a, b) => POND_VARIANTS.indexOf(a.variant) - POND_VARIANTS.indexOf(b.variant),
    )
    const have = rows.reduce((sum, row) => sum + row.count, 0)
    if (have < quantity) return { error: 'no_item' as const }

    let left = quantity
    for (const row of rows) {
      if (left === 0) break
      const take = Math.min(row.count, left)
      left -= take
      if (take === row.count) {
        await client.query(
          `delete from pond_bucket where member_id = $1 and item_id = $2 and variant = $3`,
          [memberId, itemId, row.variant],
        )
      } else {
        await client.query(
          `update pond_bucket set count = count - $4 where member_id = $1 and item_id = $2 and variant = $3`,
          [memberId, itemId, row.variant, take],
        )
      }
    }

    const day = utcDay(now)
    const claimKey = `pond-junk:${randomUUID()}`
    const price = pondTradePrice(itemId)
    let total = price * quantity
    let item: string | null = null

    if (itemId === 'old-tire') {
      const owned = await client.query(
        `select 1 from wallet_items where member_id = $1 and item_id = $2`,
        [memberId, POND_TIRE_SWING_ITEM],
      )
      if (owned.rows.length === 0) {
        await client.query(
          `insert into wallet_items (member_id, item_id, price) values ($1, $2, 0)
           on conflict do nothing`,
          [memberId, POND_TIRE_SWING_ITEM],
        )
        item = POND_TIRE_SWING_ITEM
        total = price * (quantity - 1)
      }
    }

    const granted = total > 0 ? await creditPond(client, memberId, 'pondJunk', claimKey, day, total) : 0
    const view = await stateView(client, memberId, state, now)
    return {
      stamps: view.stamps,
      balance: view.stamps,
      bucket: view.bucket,
      junk: view.junk,
      item,
      sold: { item: itemId, count: quantity, price, stamps: granted, ...(variant ? { variant: variant as PondVariant } : {}) },
      state: view,
    }
  })
}

export type PondJunkTradeError = 'unknown_junk' | 'no_junk'

export type PondJunkTradeResult =
  | {
      /** The wallet balance after the trade, the same number as `state.stamps`. */
      stamps: number
      balance: number
      junk: Record<string, number>
      /** The item handed over, if this trade granted one. */
      item: string | null
      state: PondStateView
    }
  | { error: PondJunkTradeError }

/** The one-junk call old clients and routes still use; it is `tradePondItem(item, 1)`. */
export async function tradePondJunk(
  memberId: string,
  junkId: unknown,
  now = new Date(),
): Promise<PondJunkTradeResult> {
  if (!isPondJunk(junkId)) return { error: 'unknown_junk' }
  const result = await tradePondItem(memberId, junkId, 1, now)
  if ('error' in result) {
    return { error: result.error === 'no_item' ? 'no_junk' : 'unknown_junk' }
  }
  return result
}

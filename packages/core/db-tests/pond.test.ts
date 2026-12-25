import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { after, test } from 'node:test'
import {
  POND_MIN_REEL_MS,
  POND_NET_COST,
  POND_NET_SPECIES,
  POND_SCOOP_GAP_MS,
  buyPondNet,
  castPond,
  chainPondBait,
  claimPondBounty,
  getPondBounties,
  getPondDex,
  getPondFeed,
  getPondLeaderboard,
  getPondState,
  isoWeek,
  issuePondTicket,
  pondBountiesFor,
  reelPond,
  scoopPond,
  tradePondJunk,
  POND_TIRE_SWING_ITEM,
  pondFishTradeStamps,
  tradePondItem,
  type PondCastResult,
} from '../src/index.ts'
import { buyPondBait } from '../src/domain/pond.ts'
import {
  POND_BAIT_COST,
  POND_SPECIAL_STAMPS,
  pondRoll,
  pondSpecialFor,
  pondTreasureLoot,
} from '../src/economy/pond.ts'
import { signUp } from '../src/domain/members.ts'
import { nameFromSeed } from '../src/presence/names.ts'
import { closePool, query, queryOne } from '../src/infra/db.ts'

after(() => closePool())

const PASSWORD = 'correct horse'
const SECRET = 'pond-db-test-secret'

function randomId(): string {
  return randomBytes(8).toString('hex')
}

async function member(): Promise<string> {
  const result = await signUp(`pond-${randomId()}@example.test`, PASSWORD)
  assert.ok('member' in result, `sign-up failed: ${JSON.stringify(result)}`)
  return result.member.id
}

interface StatePatch {
  streak?: number
  pity?: number
  lucky?: number
  chainLevel?: number
  chainPot?: number
  chainCatch?: string | null
  wageredDay?: string | null
  wageredToday?: number
  ownsNet?: boolean
  lastScoopAt?: Date | null
}

const COLUMNS: Record<keyof StatePatch, string> = {
  streak: 'streak',
  pity: 'pity',
  lucky: 'lucky',
  chainLevel: 'chain_level',
  chainPot: 'chain_pot',
  chainCatch: 'chain_catch',
  wageredDay: 'wagered_day',
  wageredToday: 'wagered_today',
  ownsNet: 'owns_net',
  lastScoopAt: 'last_scoop_at',
}

async function setState(memberId: string, patch: StatePatch): Promise<void> {
  await query(`insert into pond_state (member_id) values ($1) on conflict do nothing`, [memberId])
  const params: unknown[] = [memberId]
  const sets: string[] = []
  for (const [key, value] of Object.entries(patch) as [keyof StatePatch, unknown][]) {
    params.push(value)
    sets.push(`${COLUMNS[key]} = $${params.length}`)
  }
  if (sets.length > 0) {
    await query(`update pond_state set ${sets.join(', ')} where member_id = $1`, params)
  }
}

async function clearCatches(): Promise<void> {
  await query(`delete from pond_catches`)
}

async function grantPearls(memberId: string, amount: number): Promise<void> {
  await query(`insert into wallets (member_id) values ($1) on conflict do nothing`, [memberId])
  await query(`update wallets set balance = balance + $2 where member_id = $1`, [memberId, amount])
}

interface CatchExtra {
  species?: string
  variant?: string
  sizeCm?: number
  odds?: number
  score?: number
  trophy?: boolean
  week?: string
}

async function insertCatch(
  memberId: string,
  tier: 'common' | 'uncommon' | 'rare' | 'legendary',
  pearls: number,
  at: Date,
  extra: CatchExtra = {},
): Promise<string> {
  const species =
    extra.species ??
    (tier === 'common' ? 'star-snapper' : tier === 'uncommon' ? 'crab' : tier === 'rare' ? 'puffer' : 'blobfish')
  const row = await queryOne<{ id: string }>(
    `insert into pond_catches
       (member_id, species, tier, variant, size_cm, pearls, odds, week, at, score, trophy)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     returning id`,
    [
      memberId,
      species,
      tier,
      extra.variant ?? 'normal',
      extra.sizeCm ?? 20,
      pearls,
      extra.odds ?? 0.5,
      extra.week ?? isoWeek(at),
      at,
      extra.score ?? pearls,
      extra.trophy ?? false,
    ],
  )
  assert.ok(row)
  return row.id
}

async function namedMember(name: string): Promise<string> {
  const id = await member()
  await query(`update members set display_name = $2 where id = $1`, [id, name])
  return id
}

function castResult(result: PondCastResult): Extract<PondCastResult, { ticket: string }> {
  assert.ok('ticket' in result, `cast failed: ${JSON.stringify(result)}`)
  return result
}

function reelTime(castAt: Date): Date {
  return new Date(castAt.getTime() + POND_MIN_REEL_MS + 10)
}

function ticketSpecies(ticket: string): string {
  const [payload] = ticket.split('.')
  return (JSON.parse(Buffer.from(payload, 'base64url').toString()) as { k: string }).k
}

test('a landed cast records a catch, buckets the fish and collects the species trophy', async () => {
  const id = await member()
  const castAt = new Date()
  const cast = castResult(await castPond(id, { bait: 'worm' }, SECRET, castAt))
  const reel = await reelPond(
    id,
    { ticket: cast.ticket, landed: true, perfectCast: false, perfectHook: false, treasureGrabbed: false },
    SECRET,
    reelTime(castAt),
  )
  assert.ok('catch' in reel, JSON.stringify(reel))
  assert.ok(reel.catch.stamps >= 1)
  assert.equal(reel.catch.tradePrice, pondFishTradeStamps(reel.catch.species))
  assert.equal(reel.state.stamps, reel.special?.stamps ?? 0)
  assert.deepEqual(reel.state.bucket, { [reel.catch.species]: 1 })
  assert.deepEqual(reel.state.junk, {})
  assert.equal(reel.trophyCollected, true)
  const catchCredits = await query(
    `select 1 from coin_claims where member_id = $1 and source = 'pondCatch'`,
    [id],
  )
  assert.equal(catchCredits.length, 0)

  const rows = await query(
    `select species, tier, variant, size_cm, pearls, week from pond_catches where member_id = $1`,
    [id],
  )
  assert.equal(rows.length, 1)
  assert.equal((rows[0] as { species: string }).species, reel.catch.species)
  const trophy = await query(`select 1 from wallet_items where member_id = $1 and item_id = $2`, [
    id,
    `prop:fish-${reel.catch.species}`,
  ])
  assert.equal(trophy.length, 1)
})

test('a lost fish resets the streak and empties the chain pot', async () => {
  const id = await member()
  await setState(id, { streak: 3, chainLevel: 2, chainPot: 7 })
  const castAt = new Date()
  const cast = castResult(await castPond(id, { bait: 'worm', chain: true }, SECRET, castAt))
  const reel = await reelPond(id, { ticket: cast.ticket, landed: false }, SECRET, reelTime(castAt))
  assert.ok('lost' in reel)
  assert.equal(reel.state.streak, 0)
  assert.deepEqual(reel.state.chain, { level: 0, pot: 0 })
})

test('a won wager pays its locked multiplier, and a wrong tier loses the stake', async () => {
  const winner = await member()
  await grantPearls(winner, 100)
  await setState(winner, { pity: 120 })
  const wonAt = new Date()
  const wonCast = castResult(
    await castPond(winner, { bait: 'worm', wager: { tier: 'legendary', stake: 2 } }, SECRET, wonAt),
  )
  const won = await reelPond(
    winner,
    { ticket: wonCast.ticket, landed: true, perfectCast: false, perfectHook: false, treasureGrabbed: false },
    SECRET,
    reelTime(wonAt),
  )
  assert.ok('catch' in won)
  assert.equal(won.catch.species, 'blobfish')
  // Pity 120 guarantees the legendary, so this cast locks the fair 0.9x on a certainty, not the
  // species' base 30x. The reel must pay that locked rate: round(2 * 0.9) = 2.
  assert.equal(wonCast.wager?.multiplier, 0.9)
  assert.equal(won.wagerWon, Math.round(2 * 0.9))

  // At base odds the legendary lock is 30x, so a 2-stamp call pays 60. Issue the ticket directly:
  // the cast path above already proves the lock, this proves the payout multiplies it.
  const baseAt = new Date(reelTime(wonAt).getTime() + 1_000)
  const baseTicket = issuePondTicket(SECRET, winner, baseAt.getTime(), 'worm', {
    nonce: randomId(),
    species: 'blobfish',
    wager: { tier: 'legendary', stake: 2, multiplier: 30 },
  })
  const baseWon = await reelPond(
    winner,
    { ticket: baseTicket, landed: true, perfectCast: false, perfectHook: false, treasureGrabbed: false },
    SECRET,
    reelTime(baseAt),
  )
  assert.ok('catch' in baseWon)
  assert.equal(baseWon.catch.species, 'blobfish')
  assert.equal(baseWon.wagerWon, 60)

  const loser = await member()
  await grantPearls(loser, 200)
  const lostAt = new Date()
  let lostCast = castResult(
    await castPond(loser, { bait: 'worm', wager: { tier: 'common', stake: 2 } }, SECRET, lostAt),
  )
  for (let attempt = 0; attempt < 20 && ticketSpecies(lostCast.ticket) === 'star-snapper'; attempt++) {
    lostCast = castResult(
      await castPond(loser, { bait: 'worm', wager: { tier: 'common', stake: 2 } }, SECRET, lostAt),
    )
  }
  assert.notEqual(ticketSpecies(lostCast.ticket), 'star-snapper')
  const lost = await reelPond(
    loser,
    { ticket: lostCast.ticket, landed: true, perfectCast: false, perfectHook: false, treasureGrabbed: false },
    SECRET,
    reelTime(lostAt),
  )
  assert.ok('catch' in lost)
  assert.equal(lost.wagerWon, 0)
})

test('the wager cap is per UTC day and resets with the day', async () => {
  const id = await member()
  const now = new Date()
  await grantPearls(id, 100)
  await setState(id, { wageredDay: now.toISOString().slice(0, 10), wageredToday: 19 })
  const capped = await castPond(id, { bait: 'worm', wager: { tier: 'common', stake: 2 } }, SECRET, now)
  assert.deepEqual(capped, { error: 'wager_cap' })

  await setState(id, { wageredDay: '2026-01-01', wageredToday: 20 })
  const nextDay = castResult(
    await castPond(id, { bait: 'worm', wager: { tier: 'common', stake: 2 } }, SECRET, now),
  )
  assert.equal(nextDay.wager?.stake, 2)
  assert.equal(nextDay.state.wageredToday, 2)
})

test('buying bait spends stamps and refuses when they are short', async () => {
  const id = await member()
  await grantPearls(id, POND_BAIT_COST.shrimp.cost)
  const bought = await buyPondBait(id, 'shrimp')
  assert.ok('state' in bought)
  assert.equal(bought.state.stamps, 0)
  assert.deepEqual(bought.state.bait, { shrimp: 5 })
  assert.deepEqual(await buyPondBait(id, 'cupcake'), { error: 'insufficient' })
})

test('the net is bought once, then scoops net fish on a cooldown', async () => {
  const id = await member()
  await grantPearls(id, POND_NET_COST + 5)
  const bought = await buyPondNet(id)
  assert.ok('state' in bought)
  assert.equal(bought.state.ownsNet, true)
  assert.equal(bought.state.stamps, 5)
  assert.deepEqual(await buyPondNet(id), { error: 'owned' })

  const poor = await member()
  await grantPearls(poor, POND_NET_COST - 1)
  assert.deepEqual(await buyPondNet(poor), { error: 'insufficient' })

  await setState(id, { streak: 2, pity: 4, lucky: 1, chainLevel: 1, chainPot: 3 })
  const now = new Date()
  const first = await scoopPond(id, SECRET, now)
  assert.ok('catch' in first, JSON.stringify(first))
  assert.ok((POND_NET_SPECIES as readonly string[]).includes(first.catch.species))
  assert.equal(first.catch.variant, 'normal')
  assert.equal(first.treasure, null)
  assert.equal(first.wagerWon, null)
  assert.equal(first.chainPaid, null)
  assert.equal(first.state.streak, 3)
  assert.equal(first.state.pity, 4)
  assert.equal(first.state.lucky, 1)
  assert.deepEqual(first.state.chain, { level: 1, pot: 3 })
  assert.equal(first.state.stamps, 5 + (first.special?.stamps ?? 0))
  assert.deepEqual(first.state.bucket, { [first.catch.species]: 1 })

  const rows = await query(`select species, variant from pond_catches where member_id = $1`, [id])
  assert.equal(rows.length, 1)
  assert.equal((rows[0] as { species: string }).species, first.catch.species)
  assert.equal((rows[0] as { variant: string }).variant, 'normal')

  assert.deepEqual(
    await scoopPond(id, SECRET, new Date(now.getTime() + POND_SCOOP_GAP_MS - 1)),
    { error: 'too_soon' },
  )
  const second = await scoopPond(id, SECRET, new Date(now.getTime() + POND_SCOOP_GAP_MS))
  assert.ok('catch' in second)
  assert.equal(second.state.streak, 4)

  const noNet = await member()
  assert.deepEqual(await scoopPond(noNet, SECRET, new Date()), { error: 'no_net' })
})

test('only the last landed common or uncommon can become chain bait', async () => {
  const id = await member()
  const first = await insertCatch(id, 'common', 4, new Date(Date.now() - 2000))
  const chained = await chainPondBait(id, first)
  assert.ok('state' in chained)
  assert.deepEqual(chained.state.chain, { level: 1, pot: 4 })

  const second = await insertCatch(id, 'common', 6, new Date())
  const linked = await chainPondBait(id, second)
  assert.ok('state' in linked)
  assert.deepEqual(linked.state.chain, { level: 2, pot: 10 })
  assert.deepEqual(await chainPondBait(id, second), { error: 'not_chainable' })

  const other = await member()
  const common = await insertCatch(other, 'common', 4, new Date(Date.now() - 2000))
  const rare = await insertCatch(other, 'rare', 8, new Date())
  assert.deepEqual(await chainPondBait(other, common), { error: 'not_chainable' })
  assert.ok(rare)
})

test('a ticket cannot be reeled twice', async () => {
  const id = await member()
  const castAt = new Date()
  const cast = castResult(await castPond(id, { bait: 'worm' }, SECRET, castAt))
  const body = { ticket: cast.ticket, landed: false }
  const first = await reelPond(id, body, SECRET, reelTime(castAt))
  assert.ok('lost' in first)
  assert.deepEqual(await reelPond(id, body, SECRET, reelTime(castAt)), { error: 'used_ticket' })
})


test('biggest keeps the top ten and fills me with the two rows above', async () => {
  await clearCatches()
  const now = new Date()
  const ids: string[] = []
  for (let index = 0; index < 12; index++) {
    const id = await namedMember(`Rank ${String(index + 1).padStart(2, '0')}`)
    ids.push(id)
    await insertCatch(id, 'common', 12 - index, now, {
      score: 12 - index,
      sizeCm: 20 + index / 10,
    })
  }

  const board = await getPondLeaderboard('biggest', 'week', ids[11], now)
  assert.equal(board.week, isoWeek(now))
  assert.equal(board.rows.length, 10)
  assert.deepEqual(board.rows.map((row) => row.rank), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  assert.deepEqual(board.rows.map((row) => row.value), [12, 11, 10, 9, 8, 7, 6, 5, 4, 3])
  assert.equal(board.me?.rank, 12)
  assert.equal(board.me?.value, 1)
  assert.deepEqual(board.me?.above.map((row) => row.rank), [10, 11])
})

test('biggest ties share a rank and generated names fall back without writes', async () => {
  await clearCatches()
  const now = new Date()
  const first = await namedMember('Tie A')
  const second = await namedMember('Tie B')
  const generated = await member()
  await query(`update members set display_name = null, name_seed = $2 where id = $1`, [
    generated,
    12345,
  ])
  await insertCatch(first, 'common', 50, now, { score: 50, sizeCm: 21 })
  await insertCatch(second, 'common', 50, now, { score: 50, sizeCm: 22 })
  await insertCatch(generated, 'common', 40, now, { score: 40, sizeCm: 20 })

  const board = await getPondLeaderboard('biggest', 'week', null, now)
  assert.deepEqual(board.rows.map((row) => row.rank), [1, 1, 3])
  assert.ok(board.rows.some((row) => row.name === nameFromSeed(12345)))
})

test('weekly boards filter by ISO week while all-time does not', async () => {
  await clearCatches()
  const oldAt = new Date('2000-01-03T12:00:00Z')
  const old = await namedMember('Old Best')
  await insertCatch(old, 'common', 999, oldAt, { score: 999, week: isoWeek(oldAt) })
  const current = await namedMember('Current Best')
  await insertCatch(current, 'common', 10, new Date(), { score: 10 })

  const week = await getPondLeaderboard('biggest', 'week', null, new Date())
  assert.deepEqual(week.rows.map((row) => row.name), ['Current Best'])
  const all = await getPondLeaderboard('biggest', 'all', null, new Date())
  assert.equal(all.rows[0]?.name, 'Old Best')
})

test('haul sums catch stamps and rarest breaks equal odds by size', async () => {
  await clearCatches()
  const now = new Date()
  const first = await namedMember('Haul A')
  const second = await namedMember('Haul B')
  await insertCatch(first, 'common', 10, now)
  await insertCatch(first, 'common', 5, now)
  await insertCatch(second, 'common', 12, now)

  const haul = await getPondLeaderboard('haul', 'week', first, now)
  assert.deepEqual(haul.rows.map((row) => [row.name, row.value]), [
    ['Haul A', 15],
    ['Haul B', 12],
  ])
  assert.equal(haul.rows[0]?.species, null)
  assert.equal(haul.me?.rank, 1)

  const third = await namedMember('Rare C')
  await insertCatch(first, 'rare', 8, now, { odds: 0.001, sizeCm: 10 })
  await insertCatch(second, 'rare', 8, now, { odds: 0.001, sizeCm: 20 })
  await insertCatch(third, 'legendary', 8, now, { odds: 0.0005, sizeCm: 5 })

  const rarest = await getPondLeaderboard('rarest', 'week', null, now)
  assert.deepEqual(
    rarest.rows.map((row) => [row.name, row.rank, row.value, row.sizeCm]),
    [
      ['Rare C', 1, 0.0005, 5],
      ['Haul B', 2, 0.001, 20],
      ['Haul A', 3, 0.001, 10],
    ],
  )
})

test('feed shows only rare, legendary or non-normal catches, newest first', async () => {
  await clearCatches()
  const id = await namedMember('Feed Tester')
  const now = Date.now()
  await insertCatch(id, 'common', 2, new Date(now - 4000))
  await insertCatch(id, 'rare', 8, new Date(now - 3000), { trophy: true })
  await insertCatch(id, 'common', 2, new Date(now - 2000), { variant: 'shiny' })
  await insertCatch(id, 'legendary', 40, new Date(now - 1000))

  const feed = await getPondFeed()
  assert.equal(feed.length, 3)
  assert.deepEqual(feed.map((item) => item.species), ['blobfish', 'star-snapper', 'puffer'])
  assert.equal(feed[0]?.name, 'Feed Tester')
  assert.equal(feed[1]?.variant, 'shiny')
  assert.equal(feed[2]?.trophy, true)
  assert.ok(feed.every((item) => item.id.length > 0))
})

test('dex counts caught cells and their best size', async () => {
  await clearCatches()
  const id = await namedMember('Dex Tester')
  const other = await namedMember('Other Dex')
  const now = new Date()
  await insertCatch(id, 'common', 2, now, { species: 'star-snapper', sizeCm: 22 })
  await insertCatch(id, 'common', 2, now, { species: 'star-snapper', sizeCm: 30 })
  await insertCatch(id, 'common', 2, now, { species: 'star-snapper', variant: 'shiny', sizeCm: 25 })
  await insertCatch(id, 'uncommon', 4, now, { species: 'crab', variant: 'golden', sizeCm: 18 })
  await insertCatch(other, 'rare', 8, now, { species: 'puffer', sizeCm: 40 })

  const dex = await getPondDex(id)
  assert.deepEqual(dex.entries['star-snapper']?.['normal'], { count: 2, bestCm: 30 })
  assert.deepEqual(dex.entries['star-snapper']?.['shiny'], { count: 1, bestCm: 25 })
  assert.deepEqual(dex.entries['crab']?.['golden'], { count: 1, bestCm: 18 })
  assert.deepEqual(dex.totals, { found: 3, possible: 20 })
})

test('bounties progress from today catches and a claim pays once', async () => {
  await clearCatches()
  const now = new Date()
  const noon = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 12))
  const day = noon.toISOString().slice(0, 10)
  const id = await namedMember('Bounty Tester')

  const species = ['star-snapper', 'crab', 'puffer'] as const
  const tiers = ['common', 'uncommon', 'rare'] as const
  for (let index = 0; index < 15; index++) {
    const which = index % 3
    await insertCatch(id, tiers[which], 10, noon, {
      species: species[which],
      variant: index === 0 ? 'shiny' : 'normal',
      sizeCm: species[which] === 'crab' ? 26 : 20,
      trophy: index === 1,
      score: 10,
    })
  }

  const board = await getPondBounties(id, noon)
  assert.equal(board.day, day)
  assert.equal(board.bounties.length, 3)
  assert.deepEqual(
    board.bounties.map((bounty) => bounty.id),
    pondBountiesFor(day).map((bounty) => bounty.id),
  )
  for (const bounty of board.bounties) {
    assert.equal(bounty.done, true)
    assert.equal(bounty.claimed, false)
    assert.ok(bounty.progress >= bounty.target)
    assert.ok(bounty.reward >= 1 && bounty.reward <= 6)
  }

  const first = board.bounties[0]
  const claimed = await claimPondBounty(id, first.id, noon)
  assert.ok('state' in claimed)
  assert.equal(claimed.state.stamps, first.reward)
  assert.equal(claimed.bounties.bounties.find((bounty) => bounty.id === first.id)?.claimed, true)
  assert.deepEqual(await claimPondBounty(id, first.id, noon), { error: 'already_claimed' })

  const empty = await namedMember('Empty Bounty')
  const emptyBoard = await getPondBounties(empty, noon)
  assert.ok(emptyBoard.bounties.every((bounty) => !bounty.done))
  assert.deepEqual(await claimPondBounty(empty, emptyBoard.bounties[0].id, noon), {
    error: 'not_done',
  })
  assert.deepEqual(await claimPondBounty(empty, 'not-a-bounty', noon), { error: 'invalid' })
})

test('today\'s special fish pays once per member per day', async () => {
  // A day whose special is the common Basic star snapper, so a few casts land it.
  let day = new Date(Date.UTC(2030, 0, 1, 12))
  while (pondSpecialFor(day.toISOString().slice(0, 10)).species !== 'star-snapper' || pondSpecialFor(day.toISOString().slice(0, 10)).variant !== 'normal') {
    day = new Date(day.getTime() + 86_400_000)
  }
  const id = await member()
  const paid: number[] = []
  for (let attempt = 0; attempt < 60 && paid.length < 2; attempt++) {
    const castAt = new Date(day.getTime() + attempt * 5_000)
    const cast = castResult(await castPond(id, { bait: 'worm' }, SECRET, castAt))
    const reel = await reelPond(
      id,
      { ticket: cast.ticket, landed: true, perfectCast: false, perfectHook: false, treasureGrabbed: false },
      SECRET,
      reelTime(castAt),
    )
    assert.ok('catch' in reel, JSON.stringify(reel))
    if (reel.catch.species === 'star-snapper' && reel.catch.variant === 'normal') paid.push(reel.special?.stamps ?? 0)
    else assert.equal(reel.special, null)
  }
  assert.deepEqual(paid, [POND_SPECIAL_STAMPS, 0])
})

test('a photo upload retried with the same Idempotency-Key saves one photo; other keys save their own', async () => {
  const { addPondPhoto, listPondPhotos } = await import('../src/domain/pond-photos.ts')
  const { pondKeepsakeItem } = await import('../src/economy/pond.ts')
  const started = await signUp(`photo-${randomBytes(6).toString('hex')}@example.test`, 'correct horse')
  assert.ok('member' in started)
  const id = started.member.id
  await query(`insert into wallet_items (member_id, item_id, price) values ($1, $2, 0)`, [id, pondKeepsakeItem('camera')])
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9])
  const first = await addPondPhoto(id, jpeg, 'retry-key-0123456789')
  assert.ok(first.ok && !first.repeated)
  const [again, racing] = await Promise.all([addPondPhoto(id, jpeg, 'retry-key-0123456789'), addPondPhoto(id, jpeg, 'retry-key-0123456789')])
  assert.ok(again.ok && again.repeated && racing.ok && racing.repeated)
  assert.equal(again.ok && again.photo.id, first.ok && first.photo.id)
  const other = await addPondPhoto(id, jpeg, 'another-key-0123456789')
  const keyless = await addPondPhoto(id, jpeg)
  assert.ok(other.ok && !other.repeated && keyless.ok && !keyless.repeated)
  assert.equal((await listPondPhotos(id)).length, 3)
})

test('a photo outside the pond needs no camera; a pond photo still does', async () => {
  const { addPondPhoto, listPondPhotos } = await import('../src/domain/pond-photos.ts')
  const started = await signUp(`place-${randomBytes(6).toString('hex')}@example.test`, 'correct horse')
  assert.ok('member' in started)
  const id = started.member.id
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9])

  const hall = await addPondPhoto(id, jpeg, 'hall-key-0123456789', 'hall')
  assert.ok(hall.ok && !hall.repeated)
  assert.equal(hall.photo.place, 'hall')
  const again = await addPondPhoto(id, jpeg, 'hall-key-0123456789', 'hall')
  assert.ok(again.ok && again.repeated)
  assert.equal(again.photo.id, hall.photo.id)

  assert.deepEqual(await addPondPhoto(id, jpeg, null, 'pond'), { ok: false, error: 'no_camera' })
  assert.deepEqual(await addPondPhoto(id, jpeg), { ok: false, error: 'no_camera' })

  // An old row has no place; a new one records the room.
  const old = await queryOne<{ id: string }>(
    `insert into pond_photos (member_id, key) values ($1, $2) returning id`,
    [id, 'members/old/photo.jpg'],
  )
  assert.ok(old)
  const listed = await listPondPhotos(id)
  assert.equal(listed.find((photo) => photo.id === hall.photo.id)?.place, 'hall')
  assert.equal(listed.find((photo) => photo.id === old.id)?.place, null)

  await query(`insert into wallet_items (member_id, item_id, price) values ($1, $2, 0)`, [id, 'keepsake:camera'])
  const pond = await addPondPhoto(id, jpeg)
  assert.ok(pond.ok)
  assert.equal(pond.photo.place, 'pond')
  const personal = await addPondPhoto(id, jpeg, null, 'personal')
  assert.ok(personal.ok)
  assert.equal(personal.photo.place, 'personal')
})

test('only the photo owner can save or reset the caption on an existing photo', async () => {
  const { listPondPhotos, updatePondPhotoCaption } = await import('../src/domain/pond-photos.ts')
  const owner = await member()
  const visitor = await member()
  const old = await queryOne<{ id: string }>(
    'insert into pond_photos (member_id, key) values ($1, $2) returning id',
    [owner, 'members/old/caption.jpg'],
  )
  assert.ok(old)
  assert.equal((await listPondPhotos(owner))[0].caption, null)
  assert.deepEqual(await updatePondPhotoCaption(visitor, old.id, 'Changed'), { ok: false, error: 'not_found' })
  assert.deepEqual(await updatePondPhotoCaption(owner, old.id, 'x'.repeat(121)), { ok: false, error: 'invalid' })
  const updated = await updatePondPhotoCaption(owner, old.id, '  Café by the pond  ')
  assert.ok(updated.ok)
  assert.equal(updated.photo.caption, 'Café by the pond')
  assert.deepEqual((await listPondPhotos(owner))[0], updated.photo)
  assert.ok((await updatePondPhotoCaption(owner, old.id, '')).ok)
  assert.equal((await listPondPhotos(owner))[0].caption, null)
})

test('a landed junk treasure is kept in the bucket and appears in pond state', async () => {
  const id = await member()
  let nonce = ''
  let expectedJunk: string | null = null
  for (let attempt = 0; attempt < 500 && expectedJunk === null; attempt++) {
    const candidate = `junk-${randomId()}-${attempt}`
    const loot = pondTreasureLoot(
      pondRoll(SECRET, 'loot', candidate),
      pondRoll(SECRET, 'loot-detail', candidate),
    )
    if (loot.kind === 'junk') {
      nonce = candidate
      expectedJunk = loot.junk
    }
  }
  assert.ok(expectedJunk, 'no junk roll found')

  const at = new Date()
  const ticket = issuePondTicket(SECRET, id, at.getTime(), 'worm', {
    nonce,
    species: 'puffer',
    treasure: true,
  })
  const reel = await reelPond(
    id,
    { ticket, landed: true, perfectCast: false, perfectHook: false, treasureGrabbed: true },
    SECRET,
    reelTime(at),
  )
  assert.ok('catch' in reel, JSON.stringify(reel))
  const treasure = reel.treasure
  assert.ok(treasure && treasure.kind === 'junk')
  assert.equal(treasure.junk, expectedJunk)
  assert.deepEqual(reel.state.junk, { [expectedJunk]: 1 })
  assert.deepEqual(reel.state.bucket, { puffer: 1, [expectedJunk]: 1 })
  assert.deepEqual((await getPondState(id)).junk, { [expectedJunk]: 1 })
  assert.deepEqual((await getPondState(id)).bucket, { puffer: 1, [expectedJunk]: 1 })
})

test('treasure stamps pay in full however many were found today', async () => {
  const id = await member()
  const at = new Date()
  await query(
    `insert into coin_claims (member_id, claim_key, source, day, amount) values ($1, 'pond-treasure:earlier', 'pondTreasure', $2, 500)`,
    [id, at.toISOString().slice(0, 10)],
  )
  let nonce = ''
  let stamps = 0
  for (let attempt = 0; attempt < 500 && stamps === 0; attempt++) {
    const candidate = `stamps-${randomId()}-${attempt}`
    const loot = pondTreasureLoot(pondRoll(SECRET, 'loot', candidate), pondRoll(SECRET, 'loot-detail', candidate))
    if (loot.kind === 'stamps') {
      nonce = candidate
      stamps = loot.stamps
    }
  }
  assert.ok(stamps > 0, 'no stamps roll found')
  const ticket = issuePondTicket(SECRET, id, at.getTime(), 'worm', { nonce, species: 'puffer', treasure: true })
  const reel = await reelPond(
    id,
    { ticket, landed: true, perfectCast: false, perfectHook: false, treasureGrabbed: true },
    SECRET,
    reelTime(at),
  )
  assert.ok('catch' in reel, JSON.stringify(reel))
  const paid = await query<{ amount: number }>(
    `select amount from coin_claims where member_id = $1 and claim_key = $2`,
    [id, `pond-treasure:${nonce}`],
  )
  assert.equal(paid[0]?.amount, stamps)
})

test('Wade prices junk in stamps and turns the first old tire into a tire swing', async () => {
  const id = await member()
  await query(
    `insert into pond_bucket (member_id, item_id, count)
     values ($1, 'boot', 2), ($1, 'tin-can', 1), ($1, 'old-tire', 1)`,
    [id],
  )
  assert.deepEqual((await getPondState(id)).junk, { boot: 2, 'tin-can': 1, 'old-tire': 1 })
  assert.deepEqual((await getPondState(id)).bucket, { boot: 2, 'tin-can': 1, 'old-tire': 1 })

  const boots = await tradePondJunk(id, 'boot')
  assert.ok('stamps' in boots)
  assert.equal(boots.stamps, 8)
  assert.equal(boots.balance, 8)
  assert.equal(boots.item, null)
  assert.deepEqual(boots.junk, { boot: 1, 'tin-can': 1, 'old-tire': 1 })

  const tin = await tradePondJunk(id, 'tin-can')
  assert.ok('stamps' in tin)
  assert.equal(tin.stamps, 13)
  assert.deepEqual(tin.junk, { boot: 1, 'old-tire': 1 })

  const tire = await tradePondJunk(id, 'old-tire')
  assert.ok('stamps' in tire)
  assert.equal(tire.stamps, 13)
  assert.equal(tire.item, POND_TIRE_SWING_ITEM)
  assert.deepEqual(tire.junk, { boot: 1 })
  const owned = await queryOne<{ price: number }>(
    `select price from wallet_items where member_id = $1 and item_id = $2`,
    [id, POND_TIRE_SWING_ITEM],
  )
  assert.equal(owned?.price, 0)

  // A second old tire is paid for in stamps, not handed over as a second swing.
  await query(`insert into pond_bucket (member_id, item_id, count) values ($1, 'old-tire', 1)`, [id])
  const spare = await tradePondJunk(id, 'old-tire')
  assert.ok('stamps' in spare)
  assert.equal(spare.stamps, 28)
  assert.equal(spare.item, null)

  const lastBoot = await tradePondJunk(id, 'boot')
  assert.ok('stamps' in lastBoot)
  assert.equal(lastBoot.stamps, 36)
  assert.deepEqual(lastBoot.junk, {})
  assert.deepEqual(await tradePondJunk(id, 'boot'), { error: 'no_junk' })
  assert.deepEqual(await tradePondJunk(id, 'pearl'), { error: 'unknown_junk' })
  assert.deepEqual((await getPondState(id)).junk, {})
  assert.deepEqual((await getPondState(id)).bucket, {})

  // One claim per trade: the repeat 409 above did not add another.
  const claims = await query<{ amount: number }>(
    `select amount from coin_claims where member_id = $1 and source = 'pondJunk'`,
    [id],
  )
  assert.deepEqual(
    claims.map((row) => row.amount).sort((a, b) => a - b),
    [5, 8, 8, 15],
  )
  assert.equal((await getPondState(id)).stamps, 36)
})

test('the bucket keeps which fish was caught and a sale can name the variant', async () => {
  const id = await member()
  await query(
    `insert into pond_bucket (member_id, item_id, variant, count)
     values ($1, 'star-snapper', 'normal', 2), ($1, 'star-snapper', 'golden', 1), ($1, 'crab', 'shiny', 1)`,
    [id],
  )
  const state = await getPondState(id)
  assert.deepEqual(state.bucket, { crab: 1, 'star-snapper': 3 }, 'species totals keep their old shape')
  assert.deepEqual(state.fish, [
    { item: 'crab', variant: 'shiny', count: 1 },
    { item: 'star-snapper', variant: 'golden', count: 1 },
    { item: 'star-snapper', variant: 'normal', count: 2 },
  ])

  const golden = await tradePondItem(id, 'star-snapper', 1, new Date(), 'golden')
  assert.ok('sold' in golden, JSON.stringify(golden))
  assert.equal(golden.sold.variant, 'golden')
  assert.deepEqual(golden.state.fish.map((row) => `${row.item}:${row.variant}:${row.count}`), [
    'crab:shiny:1',
    'star-snapper:normal:2',
  ])
  assert.deepEqual(await tradePondItem(id, 'crab', 1, new Date(), 'golden'), { error: 'no_item' })
  assert.deepEqual(await tradePondItem(id, 'crab', 1, new Date(), 'bogus'), { error: 'unknown_item' })

  // No variant named: the species sells plainest first, then the rest.
  const all = await tradePondItem(id, 'star-snapper', 2)
  assert.ok('sold' in all)
  assert.deepEqual(all.bucket, { crab: 1 })
})

test('Wade buys bucket fish at the listed price and a count sells several at once', async () => {
  const id = await member()
  await query(
    `insert into pond_bucket (member_id, item_id, count)
     values ($1, 'blobfish', 2), ($1, 'boot', 3)`,
    [id],
  )
  const state = await getPondState(id)
  assert.equal(state.prices.blobfish, pondFishTradeStamps('blobfish'))
  assert.equal(state.prices.boot, 8)
  assert.equal(state.prices['old-tire'], 15)

  const fish = await tradePondItem(id, 'blobfish', 2)
  assert.ok('sold' in fish, JSON.stringify(fish))
  assert.deepEqual(fish.sold, {
    item: 'blobfish',
    count: 2,
    price: pondFishTradeStamps('blobfish'),
    stamps: pondFishTradeStamps('blobfish') * 2,
  })
  assert.equal(fish.stamps, fish.sold.stamps)
  assert.deepEqual(fish.bucket, { boot: 3 })

  const boots = await tradePondItem(id, 'boot', 2)
  assert.ok('sold' in boots)
  assert.equal(boots.sold.stamps, 16)
  assert.deepEqual(boots.bucket, { boot: 1 })
  assert.deepEqual(await tradePondItem(id, 'boot', 2), { error: 'no_item' })
  assert.deepEqual(await tradePondItem(id, 'pearl'), { error: 'unknown_item' })
  assert.deepEqual(await tradePondItem(id, 'boot', 0), { error: 'invalid_count' })
  assert.deepEqual(await tradePondItem(id, 'boot', 1.5), { error: 'invalid_count' })

  assert.equal((await getPondState(id)).stamps, fish.sold.stamps + 16)
  const claims = await query<{ amount: number }>(
    `select amount from coin_claims where member_id = $1 and source = 'pondJunk'`,
    [id],
  )
  assert.deepEqual(
    claims.map((row) => row.amount).sort((a, b) => a - b),
    [8, 16],
  )
})

test('Masterpiece paintings already landed are given to hang, once', async () => {
  const id = await member()
  const other = await member()
  for (const [who, species, variant] of [
    [id, 'crab', 'moonlit'], [id, 'crab', 'moonlit'], [id, 'puffer', 'moonlit'], [id, 'blobfish', 'moonlit'],
    [other, 'crab', 'golden'], [other, 'koi', 'moonlit'],
  ]) {
    await query(
      `insert into pond_catches (member_id, species, tier, variant, size_cm, pearls, odds, week) values ($1, $2, 'rare', $3, 10, 1, 0.1, '2026-W50')`,
      [who, species, variant],
    )
  }
  const sql = await readFile(new URL('../schema/pond.sql', import.meta.url), 'utf8')
  for (let run = 0; run < 2; run++) {
    await query(sql)
    const rows = await query<{ member_id: string; item_id: string }>(
      `select member_id, item_id from wallet_items where member_id = any($1::uuid[]) and item_id like 'prop:pond-%' order by item_id`,
      [[id, other]],
    )
    assert.deepEqual(rows, ['mona-lisa', 'pearl-bear', 'venus'].map((name) => ({ member_id: id, item_id: `prop:pond-${name}` })))
  }
})

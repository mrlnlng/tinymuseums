import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { test } from 'node:test'
import {
  pondShadowFor,
  POND_BAIT,
  POND_BAIT_COST,
  POND_FISH,
  POND_JUNK,
  POND_JUNK_STAMPS,
  POND_MAX_REEL_MS,
  POND_MIN_REEL_MS,
  POND_NET_COST,
  POND_NET_SPECIES,
  POND_SCOOP_GAP_MS,
  POND_SPECIES,
  POND_TIRE_STAMPS,
  POND_TIRE_SWING_ITEM,
  isPondJunk,
  isoWeek,
  issuePondTicket,
  pondBountiesFor,
  pondBountyProgress,
  pondCatchStamps,
  pondChainPayout,
  pondFishTradeStamps,
  pondTradePrice,
  pondTradePrices,
  pondFishFor,
  pondMoon,
  pondNetSpeciesFor,
  pondNetSpeciesProbability,
  pondOdds,
  pondPayoutMultiplier,
  pondSizeFor,
  pondSpeciesFor,
  pondSpeciesProbability,
  pondSpeciesWeights,
  pondStreakMultiplier,
  pondVariantFor,
  pondVariantOdds,
  pondGradeDry,
  pondRepeatFamily,
  POND_GRADE_DRY_SPELL,
  POND_LUCKY_SCALE,
  POND_NEW_GRADE_BOOST,
  POND_REPEAT_FAMILY_FACTOR,
  POND_VARIANT_MULTIPLIER,
  pondWeights,
  readPondTicket,
  pondTreasureLoot,
  pondSpecialFor,
  pondKeepsakeFor,
  pondDecorFor,
} from './pond.ts'

const SECRET = 'test-secret'

function forgedTicket(body: Record<string, unknown>): string {
  const payload = Buffer.from(JSON.stringify(body)).toString('base64url')
  const signature = createHmac('sha256', SECRET).update(`pond-ticket:${payload}`).digest('base64url')
  return `${payload}.${signature}`
}

test('a ticket reels in a fish for its own member after the bite delay', () => {
  const ticket = issuePondTicket(SECRET, 'member-a', 1_000, 'worm')
  const result = readPondTicket(SECRET, ticket, 'member-a', 1_000 + POND_MIN_REEL_MS)
  assert.ok(result.ok)
  assert.equal(result.bait, 'worm')
  assert.ok(POND_FISH.some((fish) => fish.id === result.fish))
  // The same ticket always rolls the same fish.
  assert.deepEqual(readPondTicket(SECRET, ticket, 'member-a', 5_000), result)
})

test('a ticket carries its bait and rolls with that bait weights', () => {
  const ticket = issuePondTicket(SECRET, 'member-a', 1_000, 'cupcake')
  const [payload] = ticket.split('.')
  const body = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { b: string }
  assert.equal(body.b, 'cupcake')

  const result = readPondTicket(SECRET, ticket, 'member-a', 5_000)
  assert.ok(result.ok)
  assert.equal(result.bait, 'cupcake')
  const roll =
    createHmac('sha256', SECRET).update(`pond-fish:${result.nonce}`).digest().readUInt32BE(0) / 2 ** 32
  assert.equal(result.fish, pondFishFor(roll, 'cupcake'))
})

test('a ticket is refused too early, too late, for another member, or tampered with', () => {
  const ticket = issuePondTicket(SECRET, 'member-a', 1_000, 'worm')
  assert.deepEqual(readPondTicket(SECRET, ticket, 'member-a', 1_500), { ok: false, reason: 'too_soon' })
  assert.deepEqual(readPondTicket(SECRET, ticket, 'member-a', 1_001 + POND_MAX_REEL_MS), { ok: false, reason: 'expired' })
  assert.deepEqual(readPondTicket(SECRET, ticket, 'member-b', 5_000), { ok: false, reason: 'invalid' })
  assert.deepEqual(readPondTicket('other-secret', ticket, 'member-a', 5_000), { ok: false, reason: 'invalid' })
  const [payload, signature] = ticket.split('.')
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url').toString()), t: 0 })).toString('base64url')
  assert.deepEqual(readPondTicket(SECRET, `${forged}.${signature}`, 'member-a', 5_000), { ok: false, reason: 'invalid' })
  for (const junk of [null, 7, '', 'a.b.c', 'x'.repeat(301)]) {
    assert.equal(readPondTicket(SECRET, junk, 'member-a', 5_000).ok, false)
  }
})

test('a ticket with an unknown or missing bait is invalid', () => {
  const ticket = issuePondTicket(SECRET, 'member-a', 1_000, 'worm')
  const [payload] = ticket.split('.')
  const body = JSON.parse(Buffer.from(payload, 'base64url').toString()) as Record<string, unknown>
  assert.deepEqual(readPondTicket(SECRET, forgedTicket({ ...body, b: 'nope' }), 'member-a', 5_000), {
    ok: false,
    reason: 'invalid',
  })
  const { b: _bait, ...withoutBait } = body
  assert.deepEqual(readPondTicket(SECRET, forgedTicket(withoutBait), 'member-a', 5_000), {
    ok: false,
    reason: 'invalid',
  })
})

test('fish odds follow the base weights', () => {
  assert.equal(pondFishFor(0), 'star-snapper')
  assert.equal(pondFishFor(0.449), 'star-snapper')
  assert.equal(pondFishFor(0.45), 'crab')
  assert.equal(pondFishFor(0.749), 'crab')
  assert.equal(pondFishFor(0.75), 'puffer')
  assert.equal(pondFishFor(0.949), 'puffer')
  assert.equal(pondFishFor(0.95), 'blobfish')
  assert.equal(pondFishFor(1), 'blobfish')
})

test('the net only scoops net fish at their base weights', () => {
  assert.equal(POND_NET_COST, 10)
  assert.deepEqual(POND_NET_SPECIES, ['star-snapper', 'crab'])
  assert.equal(POND_SCOOP_GAP_MS, 2500)
  assert.equal(pondNetSpeciesFor(0), 'star-snapper')
  assert.equal(pondNetSpeciesFor(0.57), 'star-snapper')
  assert.equal(pondNetSpeciesFor(0.58), 'crab')
  assert.equal(pondNetSpeciesFor(1), 'crab')
  assert.equal(pondNetSpeciesProbability('star-snapper'), 45 / 78)
  assert.equal(pondNetSpeciesProbability('crab'), 33 / 78)
})

test('bait multiplies its species weight', () => {
  assert.deepEqual(pondWeights('worm'), POND_FISH.map((fish) => ({ id: fish.id, weight: fish.weight })))
  assert.deepEqual(pondWeights('shrimp'), [
    { id: 'star-snapper', weight: 45 },
    { id: 'crab', weight: 90 },
    { id: 'puffer', weight: 20 },
    { id: 'blobfish', weight: 5 },
  ])
  assert.deepEqual(pondWeights('berry'), [
    { id: 'star-snapper', weight: 45 },
    { id: 'crab', weight: 30 },
    { id: 'puffer', weight: 60 },
    { id: 'blobfish', weight: 5 },
  ])
  assert.deepEqual(pondWeights('cupcake'), [
    { id: 'star-snapper', weight: 45 },
    { id: 'crab', weight: 30 },
    { id: 'puffer', weight: 20 },
    { id: 'blobfish', weight: 20 },
  ])
  assert.equal(POND_BAIT.shrimp.pack, 5)
  assert.equal(POND_BAIT.cupcake.price, 9)
})

test('fish odds follow the bait weights', () => {
  assert.equal(pondFishFor(0.28, 'shrimp'), 'star-snapper')
  assert.equal(pondFishFor(0.29, 'shrimp'), 'crab')
  assert.equal(pondFishFor(0.8, 'berry'), 'puffer')
  assert.equal(pondFishFor(0.9, 'cupcake'), 'blobfish')
})


test('the build-contract species table carries tiers, base values and sizes', () => {
  assert.deepEqual(
    POND_SPECIES.map((fish) => [fish.id, fish.tier, fish.weight, fish.base, fish.medianCm, fish.minCm, fish.maxCm, fish.fight]),
    [
      ['star-snapper', 'common', 45, 2, 22, 14, 40, 0],
      ['crab', 'uncommon', 33, 4, 18, 10, 34, 1],
      ['puffer', 'rare', 16, 8, 26, 15, 45, 2],
      ['blobfish', 'legendary', 6, 40, 35, 22, 60, 3],
    ],
  )
  assert.deepEqual(POND_BAIT_COST, {
    worm: { pack: 0, cost: 0 },
    shrimp: { pack: 5, cost: 20 },
    berry: { pack: 5, cost: 20 },
    cupcake: { pack: 3, cost: 40 },
  })
})

test('tier odds and payouts follow the weights and the 10% cut', () => {
  const odds = pondOdds({ bait: 'worm', chainLevel: 0, pity: 0 })
  assert.deepEqual(odds.tiers, { common: 0.45, uncommon: 0.33, rare: 0.16, legendary: 0.06 })
  assert.deepEqual(odds.payouts, { common: 2, uncommon: 2.7, rare: 5.6, legendary: 15 })
  assert.equal(pondPayoutMultiplier(0.5), 1.8)
  assert.equal(pondPayoutMultiplier(0), 0)
  assert.equal(pondPayoutMultiplier(1), 0.9)

  const shrimp = pondOdds({ bait: 'shrimp', chainLevel: 0, pity: 0 })
  assert.deepEqual(shrimp.tiers, {
    common: 45 / 166,
    uncommon: 99 / 166,
    rare: 16 / 166,
    legendary: 6 / 166,
  })
})

test('worm catches stay varied while each tier is rarer than the one below', () => {
  const odds = pondOdds({ bait: 'worm', chainLevel: 0, pity: 0 })
  const shares = POND_SPECIES.map((fish) => pondSpeciesProbability({ bait: 'worm', chainLevel: 0, pity: 0 }, fish.id))
  // No fish is half the catches, and two of a kind in a row stays near one cast in three.
  assert.ok(Math.max(...shares) < 0.5)
  assert.ok(shares.reduce((sum, share) => sum + share * share, 0) < 0.36)
  assert.ok(odds.tiers.common > odds.tiers.uncommon)
  assert.ok(odds.tiers.uncommon > odds.tiers.rare)
  assert.ok(odds.tiers.rare > odds.tiers.legendary)
  assert.ok(odds.tiers.legendary <= 0.06)
})

test('live bait doubles then triples rare and legendary weights', () => {
  const one = pondSpeciesWeights({ bait: 'worm', chainLevel: 1, pity: 0 })
  const two = pondSpeciesWeights({ bait: 'worm', chainLevel: 2, pity: 0 })
  assert.deepEqual(one.map((fish) => fish.weight), [45, 33, 32, 12])
  assert.deepEqual(two.map((fish) => fish.weight), [45, 33, 48, 18])
})

test('pity lifts the legendary from cast 60 and guarantees it at 120', () => {
  const soft = pondSpeciesWeights({ bait: 'worm', chainLevel: 0, pity: 60 })
  assert.equal(soft.find((fish) => fish.tier === 'legendary')?.weight, 9)
  const later = pondSpeciesWeights({ bait: 'worm', chainLevel: 0, pity: 119 })
  assert.equal(later.find((fish) => fish.tier === 'legendary')?.weight, 186)
  const certain = pondOdds({ bait: 'worm', chainLevel: 0, pity: 120 })
  assert.equal(certain.tiers.legendary, 1)
  assert.equal(certain.tiers.common, 0)
  assert.equal(pondSpeciesFor(0, { bait: 'worm', chainLevel: 0, pity: 120 }), 'blobfish')
  assert.equal(pondSpeciesFor(0.999999, { bait: 'worm', chainLevel: 0, pity: 120 }), 'blobfish')
})

test('size is log-normal around the median, clamped, and top 1% is trophy', () => {
  const median = pondSizeFor(0.5, 'star-snapper')
  assert.equal(median.sizeCm, 22)
  assert.equal(median.trophy, false)
  assert.equal(pondSizeFor(0, 'star-snapper').sizeCm, 14)
  assert.equal(pondSizeFor(1, 'star-snapper').sizeCm, 40)
  assert.equal(pondSizeFor(0.5, 'star-snapper', true).sizeCm, 24.2)
  assert.equal(pondSizeFor(0.995, 'blobfish').trophy, true)
  assert.equal(pondSizeFor(0.98, 'blobfish').trophy, false)
})

test('variant odds include full moon and a lucky charm doubling every chance', () => {
  const normal = pondVariantOdds()
  assert.ok(Math.abs(normal.reduce((sum, row) => sum + row.probability, 0) - 1) < 1e-12)
  const byId = Object.fromEntries(normal.map((row) => [row.variant, row.probability]))
  assert.ok(Math.abs(byId.shiny - 1 / 4) < 1e-12)
  assert.ok(Math.abs(byId.golden - 1 / 10) < 1e-12)
  assert.ok(Math.abs(byId.moonlit - 1 / 25) < 1e-12)
  assert.ok(Math.abs(byId.prismatic - 1 / 60) < 1e-12)
  // About six catches in ten are Basic, so most casts show a different picture from the last.
  assert.ok(byId.normal > 0.55 && byId.normal < 0.62)

  const full = pondVariantOdds(false, true)
  assert.ok(Math.abs((full.find((row) => row.variant === 'moonlit')?.probability ?? 0) - 2 / 25) < 1e-12)

  const lucky = pondVariantOdds(true, false)
  assert.equal(POND_LUCKY_SCALE, 2)
  assert.ok(Math.abs((lucky.find((row) => row.variant === 'shiny')?.probability ?? 0) - 1 / 2) < 1e-12)
  assert.ok((lucky.find((row) => row.variant === 'normal')?.probability ?? 0) > 0.15)
  assert.equal(pondVariantFor(0), 'prismatic')
  assert.equal(pondVariantFor(0.999999), 'normal')
})

test('grades not yet in the journal are twice as likely', () => {
  const missing = pondVariantOdds(false, false, { missing: ['golden', 'prismatic'] })
  const byId = Object.fromEntries(missing.map((row) => [row.variant, row.probability]))
  assert.equal(POND_NEW_GRADE_BOOST, 2)
  assert.ok(Math.abs(byId.golden - 2 / 10) < 1e-12)
  assert.ok(Math.abs(byId.prismatic - 2 / 60) < 1e-12)
  assert.ok(Math.abs(byId.shiny - 1 / 4) < 1e-12)
  assert.ok(Math.abs(missing.reduce((sum, row) => sum + row.probability, 0) - 1) < 1e-12)
  // A charm and a new grade together still sum to one and never go negative.
  const both = pondVariantOdds(true, true, { missing: ['normal', 'shiny', 'golden', 'moonlit', 'prismatic'] })
  assert.ok(both.every((row) => row.probability >= 0))
  assert.ok(Math.abs(both.reduce((sum, row) => sum + row.probability, 0) - 1) < 1e-12)
})

test('after four Basic catches in a row the next is Fine or better', () => {
  const basic = { species: 'star-snapper', variant: 'normal' }
  const fine = { species: 'crab', variant: 'shiny' }
  assert.equal(POND_GRADE_DRY_SPELL, 4)
  assert.equal(pondGradeDry([basic, basic, basic]), false)
  assert.equal(pondGradeDry([basic, basic, basic, fine]), false)
  assert.equal(pondGradeDry([basic, basic, basic, basic]), true)
  assert.equal(pondGradeDry([fine, basic, basic, basic, basic]), false)

  const dry = pondVariantOdds(false, false, { dry: true })
  const byId = Object.fromEntries(dry.map((row) => [row.variant, row.probability]))
  assert.equal(byId.normal, 0)
  assert.ok(Math.abs(dry.reduce((sum, row) => sum + row.probability, 0) - 1) < 1e-12)
  // The other grades keep their proportions: Fine stays 2.5 times as likely as Premium.
  assert.ok(Math.abs(byId.shiny / byId.golden - 2.5) < 1e-9)
  for (let step = 0; step < 1000; step++) assert.notEqual(pondVariantFor(step / 1000, false, false, { dry: true }), 'normal')
  assert.equal(pondVariantFor(1, false, false, { dry: true }), 'shiny')
})

test('the family landed twice running is half as likely next, unless the bait asks for it', () => {
  const snapper = { species: 'star-snapper', variant: 'normal' }
  const crab = { species: 'crab', variant: 'normal' }
  assert.equal(pondRepeatFamily([snapper, snapper, crab]), 'star-snapper')
  assert.equal(pondRepeatFamily([snapper, crab, crab]), null)
  assert.equal(pondRepeatFamily([snapper]), null)
  assert.equal(pondRepeatFamily([{ species: 'boot', variant: 'normal' }, { species: 'boot', variant: 'normal' }]), null)

  const worm = pondSpeciesWeights({ bait: 'worm', chainLevel: 0, pity: 0, repeat: 'star-snapper' })
  assert.equal(POND_REPEAT_FAMILY_FACTOR, 0.5)
  assert.deepEqual(worm.map((fish) => fish.weight), [22.5, 33, 16, 6])
  const shrimp = pondSpeciesWeights({ bait: 'shrimp', chainLevel: 0, pity: 0, repeat: 'crab' })
  assert.deepEqual(shrimp.map((fish) => fish.weight), [45, 99, 16, 6])
  // Wager payouts follow the odds of this cast, so they stay fair less the 10% cut.
  const odds = pondOdds({ bait: 'worm', chainLevel: 0, pity: 0, repeat: 'star-snapper' })
  assert.equal(odds.payouts.common, pondPayoutMultiplier(22.5 / 77.5))
  // A certain legendary stays certain.
  const certain = pondOdds({ bait: 'worm', chainLevel: 0, pity: 120, repeat: 'blobfish' })
  assert.equal(certain.tiers.legendary, 1)
})

test('streak multipliers rise to a x3 cap', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 9].map(pondStreakMultiplier), [1, 1, 1.25, 1.5, 2, 3, 3])
})

test('catch stamps convert base, size, variant and streak at 10 pearls to 1, floor of one', () => {
  const catchResult = pondCatchStamps('star-snapper', 22, 'normal', 1)
  assert.equal(catchResult.stamps, 1)
  assert.deepEqual(catchResult.breakdown, { base: 2, size: 1, variant: 1, streak: 1 })
  const big = pondCatchStamps('blobfish', 60, 'prismatic', 5)
  assert.ok(big.stamps > 150)
  assert.deepEqual(POND_VARIANT_MULTIPLIER, { normal: 1, shiny: 1.5, golden: 2, moonlit: 3, prismatic: 5 })
  assert.equal(pondCatchStamps('blobfish', 1, 'normal', 1).stamps, 1)
})

test('chain payouts pay 1.5x or 2x the pot and round to stamps', () => {
  assert.equal(pondChainPayout(10, 1), 15)
  assert.equal(pondChainPayout(10, 2), 20)
  assert.equal(pondChainPayout(7, 1), 11)
  assert.equal(pondChainPayout(10, 0), 0)
})

test('full moon days sit within a day of the synodic full moon', () => {
  assert.equal(pondMoon(new Date('2024-04-23T23:49:00Z')), 'full')
  assert.equal(pondMoon(new Date('2024-04-24T12:00:00Z')), 'full')
  assert.equal(pondMoon(new Date('2024-04-21T12:00:00Z')), 'other')
  assert.equal(isoWeek(new Date('2026-11-07T12:00:00Z')), '2026-W45')
  assert.equal(isoWeek(new Date('2026-11-02T00:00:00Z')), '2026-W45')
  assert.equal(isoWeek(new Date('2026-11-09T00:00:00Z')), '2026-W46')
})

test('a ticket carries the locked species, wager, chain and lucky flag', () => {
  const wager = { tier: 'rare' as const, stake: 5, multiplier: 6.4 }
  const ticket = issuePondTicket(SECRET, 'member-a', 1_000, 'berry', {
    species: 'puffer',
    wager,
    chainLevel: 2,
    chainPot: 3,
    lucky: true,
    treasure: true,
  })
  const result = readPondTicket(SECRET, ticket, 'member-a', 5_000)
  assert.ok(result.ok)
  assert.equal(result.species, 'puffer')
  assert.equal(result.fish, 'puffer')
  assert.deepEqual(result.wager, wager)
  assert.equal(result.chainLevel, 2)
  assert.equal(result.chainPot, 3)
  assert.equal(result.lucky, true)
  assert.equal(result.treasure, true)
  assert.ok(ticket.length <= 300)
})

test('shadows grow with the tier, and a legendary always looks huge', () => {
  assert.equal(pondShadowFor(0.99, 'legendary'), 'huge')
  assert.equal(pondShadowFor(0, 'legendary'), 'huge')
  assert.equal(pondShadowFor(0, 'common'), 'tiny')
  assert.equal(pondShadowFor(0.95, 'common'), 'big')
  assert.equal(pondShadowFor(0, 'rare'), 'big')
})


test('daily bounties are deterministic, distinct and valid', () => {
  const day = '2026-11-07'
  const first = pondBountiesFor(day)
  assert.deepEqual(pondBountiesFor(day), first)
  assert.equal(first.length, 3)
  assert.equal(new Set(first.map((bounty) => bounty.id)).size, 3)
  for (const bounty of first) {
    assert.ok(['fish', 'crab', 'puffer', 'variant', 'trophy', 'species', 'stamps'].includes(bounty.kind))
    assert.ok(bounty.text.length > 0)
    assert.ok(bounty.target > 0)
    assert.ok(bounty.reward >= 1 && bounty.reward <= 6)
    if (bounty.kind === 'fish') assert.ok(bounty.target >= 5 && bounty.target <= 15)
  }
  const boards = new Set(
    Array.from({ length: 14 }, (_, index) =>
      pondBountiesFor(`2026-11-${String(index + 1).padStart(2, '0')}`)
        .map((bounty) => bounty.id)
        .join(','),
    ),
  )
  assert.ok(boards.size > 3)
})

test('bounty progress follows the catches of the day', () => {
  const catches = [
    { species: 'star-snapper', tier: 'common', variant: 'normal', sizeCm: 30, trophy: false, stamps: 3 },
    { species: 'crab', tier: 'uncommon', variant: 'golden', sizeCm: 27, trophy: false, stamps: 9 },
    { species: 'puffer', tier: 'rare', variant: 'normal', sizeCm: 40, trophy: true, stamps: 12 },
  ] as const
  assert.equal(pondBountyProgress({ kind: 'fish', target: 5 }, catches), 3)
  assert.equal(pondBountyProgress({ kind: 'crab', target: 1 }, catches), 1)
  assert.equal(pondBountyProgress({ kind: 'puffer', target: 1 }, catches), 1)
  assert.equal(pondBountyProgress({ kind: 'variant', target: 1 }, catches), 1)
  assert.equal(pondBountyProgress({ kind: 'trophy', target: 1 }, catches), 1)
  assert.equal(pondBountyProgress({ kind: 'species', target: 3 }, catches), 3)
  assert.equal(pondBountyProgress({ kind: 'stamps', target: 20 }, catches), 20)
  assert.equal(pondBountyProgress({ kind: 'stamps', target: 60 }, catches), 24)
  assert.equal(pondBountyProgress({ kind: 'species', target: 3 }, []), 0)
  // The grade goal asks for Premium or better now that Fine is common.
  const fineOnly = [{ species: 'crab', tier: 'uncommon', variant: 'shiny', sizeCm: 20, trophy: false, stamps: 1 }] as const
  assert.equal(pondBountyProgress({ kind: 'variant', target: 1 }, fineOnly), 0)
})

test('the Basic and Fine sunken treasures are the gadgets', () => {
  assert.equal(pondKeepsakeFor('puffer', 'normal'), 'mp3-player')
  assert.equal(pondKeepsakeFor('puffer', 'shiny'), 'camera')
  assert.equal(pondDecorFor('puffer', 'golden'), 'prop:disco-ball')
  assert.equal(pondDecorFor('puffer', 'shiny'), null)
  assert.equal(pondDecorFor('crab', 'golden'), null)
  assert.equal(pondKeepsakeFor('puffer', 'golden'), null)
  assert.equal(pondKeepsakeFor('crab', 'normal'), null)
})

test('the Masterpiece paintings hang in the room', () => {
  assert.equal(pondDecorFor('crab', 'moonlit'), 'prop:pond-venus')
  assert.equal(pondDecorFor('puffer', 'moonlit'), 'prop:pond-pearl-bear')
  assert.equal(pondDecorFor('blobfish', 'moonlit'), 'prop:pond-mona-lisa')
  assert.equal(pondDecorFor('star-snapper', 'moonlit'), null)
})

test('the server prices every bucket item, fish at a median normal catch', () => {
  for (const species of POND_SPECIES) {
    const price = pondFishTradeStamps(species.id)
    assert.equal(price, pondCatchStamps(species.id, species.medianCm, 'normal', 1).stamps)
    assert.equal(pondTradePrice(species.id), price)
  }
  assert.equal(pondTradePrice('boot'), 8)
  assert.equal(pondTradePrice('tin-can'), 5)
  assert.equal(pondTradePrice('old-tire'), 15)
  const prices = pondTradePrices()
  for (const species of POND_SPECIES) assert.equal(prices[species.id], pondFishTradeStamps(species.id))
  for (const junk of POND_JUNK) assert.equal(prices[junk], pondTradePrice(junk))
})

test('treasure loot is junk, stamps, bait or a charm', () => {
  assert.deepEqual(POND_JUNK, ['boot', 'tin-can', 'old-tire'])
  assert.deepEqual(POND_JUNK_STAMPS, { boot: 8, 'tin-can': 5 })
  assert.equal(POND_TIRE_STAMPS, 15)
  assert.equal(POND_TIRE_SWING_ITEM, 'prop:tire-swing')
  assert.equal(isPondJunk('boot'), true)
  assert.equal(isPondJunk('old-tire'), true)
  assert.equal(isPondJunk('pearl'), false)

  assert.deepEqual(pondTreasureLoot(0, 0.5), { kind: 'junk', junk: 'boot' })
  assert.deepEqual(pondTreasureLoot(0.099, 0.55), { kind: 'junk', junk: 'tin-can' })
  assert.deepEqual(pondTreasureLoot(0.05, 0.099), { kind: 'junk', junk: 'old-tire' })
  assert.equal(pondTreasureLoot(0.1, 0).kind, 'stamps')
  assert.equal(pondTreasureLoot(0.5, 0).kind, 'stamps')
  assert.equal(pondTreasureLoot(0.799, 0).kind, 'stamps')
  assert.equal(pondTreasureLoot(0.8, 0).kind, 'bait')
  assert.equal(pondTreasureLoot(0.9, 0).kind, 'bait')
  assert.equal(pondTreasureLoot(0.949, 0).kind, 'bait')
  assert.equal(pondTreasureLoot(0.95, 0).kind, 'charm')
  assert.equal(pondTreasureLoot(0.99, 0).kind, 'charm')

  // Over the whole roll: junk 10%, old tire 1%, so one junk in ten is an old tire.
  let junk = 0
  let tires = 0
  for (let index = 0; index < 10_000; index++) {
    const detail = ((index * 7_919) % 10_000) / 10_000
    const loot = pondTreasureLoot(index / 10_000, detail)
    if (loot.kind !== 'junk') continue
    junk++
    if (loot.junk === 'old-tire') tires++
  }
  assert.equal(junk, 1_000)
  assert.ok(tires >= 80 && tires <= 120, `old tires: ${tires}`)
})

test('the special fish is one reachable journal cell, the same all day and varied across days', () => {
  assert.deepEqual(pondSpecialFor('2026-11-27'), pondSpecialFor('2026-11-27'))
  const picks = new Set<string>()
  for (let day = 1; day <= 28; day++) {
    const special = pondSpecialFor(`2026-12-${String(day).padStart(2, '0')}`)
    assert.ok(special.variant === 'normal' || special.variant === 'shiny')
    if (special.variant === 'shiny') assert.ok(special.species === 'star-snapper' || special.species === 'crab')
    picks.add(`${special.species}:${special.variant}`)
  }
  assert.ok(picks.size >= 4)
})

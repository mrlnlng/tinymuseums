import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { after, test } from 'node:test'
import { deleteMember, signUp } from '../src/domain/members.ts'
import { personalRoomFor, publish, saveDraft } from '../src/domain/rooms.ts'
import {
  MAX_COPIES,
  buy,
  buyCopy,
  buyItems,
  buyBait,
  claim,
  claimBatch,
  exportWallet,
  getWallet,
  grantNote,
  grantRpsWin,
  grantSweep,
  grantWelcome,
  undoAdminUnlock,
  unlockEverything,
  type ClaimResult,
} from '../src/domain/wallet.ts'
import { closePool, query, queryOne } from '../src/infra/db.ts'
import { ITEMS, STARTER_PROPS } from '../src/economy/catalog.ts'
import { localDay } from '../src/economy/day.ts'
import { POND_BAIT_COST } from '../src/economy/pond.ts'
import { GAME_BURST, GAME_PER_MINUTE, GAME_RUN_CAP, SECRET_FEATURES } from '../src/economy/rules.ts'

after(() => closePool())

const PASSWORD = 'correct horse'
const now = new Date('2026-11-01T12:00:00Z')
const today = localDay(0, now)

function randomId(): string {
  return randomBytes(8).toString('hex')
}

async function member(): Promise<string> {
  const result = await signUp(`wallet-${randomId()}@example.test`, PASSWORD)
  assert.ok('member' in result, `sign-up failed: ${JSON.stringify(result)}`)
  return result.member.id
}


async function grantPearls(memberId: string, amount: number): Promise<void> {
  await query(`insert into wallets (member_id) values ($1) on conflict do nothing`, [memberId])
  await query(`update wallets set balance = balance + $2 where member_id = $1`, [memberId, amount])
}

function gameRequest(game: 'colorrecall' | 'sketch' | 'odyssey', score: number, runId = `run-${randomId()}`) {
  return { source: 'game', game, runId, score, tzOffsetMinutes: 0 }
}

async function assertInvariant(memberId: string): Promise<void> {
  const sums = await queryOne<{ claims: number; items: number }>(
    `select (select coalesce(sum(amount), 0)::int from coin_claims where member_id = $1) as claims,
            (select coalesce(sum(price), 0)::int from wallet_items where member_id = $1) as items`,
    [memberId],
  )
  const wallet = await queryOne<{ balance: number }>(
    `select balance from wallets where member_id = $1`,
    [memberId],
  )
  const balance = (sums?.claims ?? 0) - (sums?.items ?? 0)
  if (wallet) assert.equal(wallet.balance, balance)
  else assert.equal(balance, 0)
  assert.ok(balance >= 0)
}

function granted(results: ClaimResult[]): number {
  return results.reduce((sum, result) => sum + result.granted, 0)
}

async function piece(status: 'live' | 'draft'): Promise<string> {
  const name = `wallet-${randomId()}`
  const artist = await queryOne<{ id: string }>(
    `insert into artists (slug, display_name, email, password_hash, status)
     values ($1, $2, $3, $4, $5)
     returning id`,
    [name, 'Wallet Test', `${name}@example.test`, 'not-a-real-hash', status],
  )
  assert.ok(artist)
  const row = await queryOne<{ id: string }>(
    `insert into pieces (artist_id, title) values ($1, 'Test work') returning id`,
    [artist.id],
  )
  assert.ok(row)
  return row.id
}

test('a claim retry reports no new coins', async () => {
  const id = await member()
  assert.deepEqual(await claim(id, { source: 'secret', feature: 'statue' }, now), {
    granted: 10,
    balance: 10,
    capped: false,
  })
  assert.deepEqual(await claim(id, { source: 'secret', feature: 'statue' }, now), {
    granted: 0,
    balance: 10,
    capped: false,
    already: true,
  })
  const rows = await query(`select amount from coin_claims where member_id = $1`, [id])
  assert.equal(rows.length, 1)
  await assertInvariant(id)
})

test('the welcome purse is created lazily and granted once', async () => {
  const id = await member()
  assert.deepEqual(await getWallet(id, today), {
    balance: 0,
    items: [],
    bait: {},
    today: { coin: 0, games: 0, note: 0 },
  })
  assert.deepEqual(await grantWelcome(id), { granted: 1000, balance: 1000, capped: false })
  assert.deepEqual(await grantWelcome(id), { granted: 0, balance: 1000, capped: false, already: true })
  assert.equal((await getWallet(id, today)).balance, 1000)
  await assertInvariant(id)
})

test('the coin and note claims are once per local day, and retries are idempotent', async () => {
  const id = await member()
  assert.deepEqual(await claim(id, { source: 'coin', tzOffsetMinutes: 0 }, now), {
    granted: 10,
    balance: 10,
    capped: false,
  })
  assert.deepEqual(await claim(id, { source: 'coin', tzOffsetMinutes: 0 }, now), {
    granted: 0,
    balance: 10,
    capped: false,
    already: true,
  })
  assert.deepEqual(await claim(id, { source: 'note', tzOffsetMinutes: 0 }, now), {
    granted: 5,
    balance: 15,
    capped: false,
  })
  assert.deepEqual(await claim(id, { source: 'note', tzOffsetMinutes: 0 }, now), {
    granted: 0,
    balance: 15,
    capped: false,
    already: true,
  })
  assert.deepEqual((await getWallet(id, today)).today, { coin: 10, games: 0, note: 5 })
  await assertInvariant(id)
})

test('grantNote pays once per local day', async () => {
  const id = await member()
  assert.deepEqual(await grantNote(id, now, 0), { granted: 5, balance: 5, capped: false })
  assert.deepEqual(await grantNote(id, now, 0), {
    granted: 0,
    balance: 5,
    capped: false,
    already: true,
  })
  assert.deepEqual((await getWallet(id, today)).today, { coin: 0, games: 0, note: 5 })
  assert.equal((await grantNote(id, new Date('2026-11-02T12:00:00Z'), 0) as ClaimResult).granted, 5)
  await assertInvariant(id)
})

test('the broom pays five stamps once per local day', async () => {
  const id = await member()
  assert.deepEqual(await grantSweep(id, now, 0), { granted: 5, balance: 5, capped: false })
  assert.deepEqual(await grantSweep(id, now, 0), {
    granted: 0,
    balance: 5,
    capped: false,
    already: true,
  })
  // Sweeping again after midnight is a new day's reward, not another five today.
  assert.equal((await grantSweep(id, new Date('2026-11-02T12:00:00Z'), 0) as ClaimResult).granted, 5)
  await assertInvariant(id)
})

test('a rock, paper, scissors win pays three stamps once per round, with no daily limit', async () => {
  const id = await member()
  const other = await member()
  assert.deepEqual(await grantRpsWin(id, 'game12345678-1', now, 0), { granted: 3, balance: 3, capped: false })
  // The same round again, by its winner or by anyone else, pays nothing.
  assert.deepEqual(await grantRpsWin(id, 'game12345678-1', now, 0), { granted: 0, balance: 3, capped: false, already: true })
  assert.equal((await grantRpsWin(other, 'game12345678-1', now, 0) as ClaimResult).granted, 0)
  for (let round = 2; round <= 12; round++) assert.equal((await grantRpsWin(id, `game12345678-${round}`, now, 0) as ClaimResult).granted, 3)
  assert.deepEqual(await grantRpsWin(id, 'game12345678-13', now, 0), { granted: 3, balance: 39, capped: false })
  // A client cannot claim the game's stamps through the generic claim route.
  assert.deepEqual(await claim(id, { source: 'rps' }, now), { error: 'invalid' })
  await assertInvariant(id)
})

test('the account export includes the wallet ledger', async () => {
  const id = await member()
  await grantWelcome(id)
  await claim(id, { source: 'secret', feature: 'statue' }, now)
  assert.ok('balance' in (await buy(id, 'bow:kiki')))

  const exported = await exportWallet(id)
  assert.equal(exported.balance, 950)
  assert.deepEqual(
    exported.claims.map((claim) => [claim.claim_key, claim.amount]),
    [
      ['welcome', 1000],
      ['secret:statue', 10],
    ],
  )
  assert.deepEqual(
    exported.items.map((item) => [item.item_id, item.price]),
    [['bow:kiki', 60]],
  )
  assert.deepEqual(exported.bait, [])
  for (const entry of [...exported.claims, ...exported.items]) {
    assert.ok(!Number.isNaN(Date.parse(entry.at)))
  }
  await assertInvariant(id)
})

test('games have no daily cap: honest runs pay their full score', async () => {
  const id = await member()
  assert.deepEqual(await claim(id, gameRequest('colorrecall', 20), now), {
    granted: 20,
    balance: 20,
    capped: false,
  })
  assert.deepEqual(await claim(id, gameRequest('sketch', 20), now), {
    granted: 20,
    balance: 40,
    capped: false,
  })
  assert.deepEqual(await claim(id, gameRequest('odyssey', 240), now), {
    granted: 240,
    balance: 280,
    capped: false,
  })
  assert.equal((await getWallet(id, today)).today.games, 280)
  await assertInvariant(id)
})

test('game stamps are capped per run and per minute, and the allowance comes back with time', async () => {
  const id = await member()
  const paid = async (score: number) => (await claim(id, gameRequest('odyssey', score), now) as ClaimResult).granted
  const minutesPass = (n: number) => query(`update coin_claims set at = at - make_interval(mins => $2) where member_id = $1`, [id, n])
  assert.equal(await paid(100_000), GAME_RUN_CAP)
  assert.deepEqual(await claim(id, gameRequest('sketch', 9), now), { granted: 0, balance: GAME_RUN_CAP, capped: true })

  await minutesPass(1)
  assert.equal(await paid(9), 9)
  assert.equal(await paid(500), GAME_PER_MINUTE - 9)
  assert.equal(await paid(5), 0)

  await minutesPass(5)
  assert.equal(await paid(500), 5 * GAME_PER_MINUTE)
  // Other earnings are not held back.
  assert.equal((await claim(id, { source: 'coin', tzOffsetMinutes: 0 }, now) as ClaimResult).granted, 10)

  await minutesPass(61)
  assert.equal(await paid(GAME_RUN_CAP), GAME_RUN_CAP)
  await assertInvariant(id)
})

test('many made-up runs sent together or at once share one allowance', async () => {
  const batched = await member()
  const batch = await claimBatch(batched, Array.from({ length: 10 }, () => gameRequest('odyssey', 250)), now)
  assert.equal(batch.balance, GAME_BURST)
  const racing = await member()
  await Promise.all(Array.from({ length: 6 }, () => claim(racing, gameRequest('odyssey', 250), now)))
  assert.equal((await getWallet(racing, today)).balance, GAME_BURST)
  await assertInvariant(racing)
})

test("a guest's saved runs are all paid on joining", async () => {
  const id = await member()
  const { results } = await claimBatch(id, Array.from({ length: 30 }, () => gameRequest('sketch', 9)), now)
  assert.equal(results.reduce((sum, result) => sum + result.granted, 0), 270)
})

test('room sizes are bought in order', async () => {
  const id = await member()
  await query(`insert into wallet_items (member_id, item_id, price) values ($1, 'room:closet', 0)`, [id])
  await query(`insert into coin_claims (member_id, claim_key, source, amount) values ($1, 'test:stamps', 'admin', 2000)`, [id])
  await query(`insert into wallets (member_id, balance) values ($1, 2000) on conflict (member_id) do update set balance = 2000`, [id])
  assert.deepEqual(await buy(id, 'room:studio'), { error: 'room_order' })
  assert.deepEqual(await buy(id, 'room:backroom'), { error: 'room_order' })
  assert.deepEqual(await buyItems(id, ['room:storeroom', 'room:studio'], 2000), { error: 'room_order' })
  assert.equal((await getWallet(id, today)).balance, 2000)
  assert.ok('items' in await buy(id, 'room:storeroom'))
  const rest = await buyItems(id, ['room:studio', 'room:backroom'], 2000)
  assert.ok('items' in rest)
  assert.equal(rest.balance, 2000 - 120 - 250 - 450)
  await assertInvariant(id)
})

test('a repeated game run pays once, with no cap', async () => {
  const id = await member()
  const request = gameRequest('colorrecall', 30)
  assert.equal((await claim(id, request, now) as ClaimResult).granted, 30)
  assert.deepEqual(await claim(id, request, now), { granted: 0, balance: 30, capped: false, already: true })
  await assertInvariant(id)
})

test('a new local day resets the daily caps', async () => {
  const id = await member()
  const nextDay = new Date('2026-11-02T12:00:00Z')

  assert.equal((await claim(id, { source: 'coin', tzOffsetMinutes: 0 }, now) as ClaimResult).granted, 10)
  assert.equal((await claim(id, { source: 'coin', tzOffsetMinutes: 0 }, nextDay) as ClaimResult).granted, 10)
  assert.equal((await claim(id, { source: 'coin', tzOffsetMinutes: 0 }, nextDay) as ClaimResult).granted, 0)

  assert.equal((await claim(id, gameRequest('colorrecall', 25), now) as ClaimResult).granted, 25)
  assert.equal((await claim(id, gameRequest('sketch', 25), nextDay) as ClaimResult).granted, 25)

  assert.equal((await getWallet(id, today)).today.coin, 10)
  assert.equal((await getWallet(id, '2026-11-02')).today.coin, 10)
  assert.equal((await getWallet(id, today)).today.games, 25)
  assert.equal((await getWallet(id, '2026-11-02')).today.games, 25)
  await assertInvariant(id)
})

test('concurrent game claims each pay in full', async () => {
  const id = await member()
  const requests = Array.from({ length: 10 }, () => gameRequest('colorrecall', 5))
  const results = await Promise.all(requests.map((request) => claim(id, request, now)))
  const paid = results.reduce((sum, result) => sum + ('granted' in result ? result.granted : 0), 0)
  assert.equal(paid, 50)
  assert.equal((await getWallet(id, today)).balance, 50)
  await assertInvariant(id)
})

test('concurrent buys with funds for one let exactly one through', async () => {
  const id = await member()
  await claim(id, gameRequest('sketch', 60), now)
  const results = await Promise.all([buy(id, 'bow:kiki'), buy(id, 'bow:flower-crown')])
  assert.equal(results.filter((result) => 'balance' in result).length, 1)
  assert.deepEqual(
    results.filter((result) => 'error' in result),
    [{ error: 'insufficient' }],
  )
  const wallet = await getWallet(id, today)
  assert.equal(wallet.balance, 0)
  assert.equal(wallet.items.length, 1)
  await assertInvariant(id)
})

test('buying an owned item again does not charge twice', async () => {
  const id = await member()
  await claim(id, gameRequest('sketch', 60), now)
  const first = await buy(id, 'bow:kiki')
  assert.deepEqual(first, { balance: 0, items: ['bow:kiki'], bait: {} })
  assert.deepEqual(await buy(id, 'bow:kiki'), { balance: 0, items: ['bow:kiki'], bait: {} })
  await assertInvariant(id)
})

test('theme pieces debit and transfer together, with an agreed price and safe retries', async () => {
  const id = await member()
  const pieces = ['prop:coastal-lamp', 'prop:coastal-armchair'] as const
  const price = pieces.reduce((total, item) => total + ITEMS[item].price, 0)
  await grantPearls(id, price - 1)
  assert.deepEqual(await buyItems(id, pieces, price), { error: 'insufficient' })
  let wallet = await getWallet(id, today)
  assert.equal(wallet.balance, price - 1)
  assert.ok(pieces.every((item) => !wallet.items.includes(item)))

  await grantPearls(id, 1)
  assert.deepEqual(await buyItems(id, pieces, price - 1), { error: 'price_changed' })
  const results = await Promise.all([buyItems(id, pieces, price), buyItems(id, [...pieces, pieces[0]], price)])
  assert.ok(results.every((result) => 'balance' in result && result.balance === 0))
  wallet = await getWallet(id, today)
  assert.equal(wallet.balance, 0)
  assert.ok(pieces.every((item) => wallet.items.includes(item)))
})

test('a player can buy only one frame of an original, and another player can buy their own', async () => {
  const [first, second] = await Promise.all([member(), member()])
  const wood = 'prop:original-meadow-wood'
  const gold = 'prop:original-meadow-gold'
  await Promise.all([grantPearls(first, 1000), grantPearls(second, 1000)])

  assert.deepEqual(await buyItems(first, [wood, gold]), { error: 'already_owned' })
  assert.equal((await getWallet(first, today)).balance, 1000)

  const results = await Promise.all([buy(first, wood), buy(first, gold), buy(second, gold)])
  assert.equal(results.slice(0, 2).filter((result) => 'balance' in result).length, 1)
  assert.ok(results.some((result) => 'error' in result && result.error === 'already_owned'))
  assert.ok('items' in results[2] && results[2].items.includes(gold))
  const wallet = await getWallet(first, today)
  const owned = wallet.items.filter((item) => item === wood || item === gold)
  assert.equal(owned.length, 1)
  assert.equal(wallet.balance, 1000 - ITEMS[owned[0]].price)
  assert.deepEqual(await buy(first, owned[0]), { balance: wallet.balance, items: wallet.items, bait: wallet.bait })

  const room = await personalRoomFor(first)
  const placement = { id: 'my-original', kind: 'prop', ref: owned[0].slice(5), zone: 'wall', x: 9.5, y: 2.1 } as const
  const wrongFrame = { ...placement, ref: (owned[0] === wood ? gold : wood).slice(5) }
  const actor = { memberId: first }
  assert.deepEqual(await saveDraft(room.slug, [...room.draft, wrongFrame], actor), {
    ok: false, reason: 'not_owned', id: placement.id,
  })
  const saved = await saveDraft(room.slug, [...room.draft, placement], actor)
  assert.ok(saved.ok)
  assert.ok(await publish(room.slug, saved.version))
  assert.ok((await personalRoomFor(first)).published.some((item) => item.ref === placement.ref))
})

test('furniture can be bought again, each copy paid once and placed once', async () => {
  const id = await member()
  const price = ITEMS['prop:column'].price
  await grantPearls(id, price * 3)
  const count = (w: unknown) => (w as { items: string[] }).items.filter((item) => item === 'prop:column').length

  assert.equal(count(await buyCopy(id, 'prop:column', 0)), 1)
  const second = await buyCopy(id, 'prop:column', 1)
  assert.equal(count(second), 2)
  // The same request again (a retry) is not charged.
  assert.deepEqual(await buyCopy(id, 'prop:column', 1), second)
  // An older app, which does not say how many it has, keeps the one it owns uncharged.
  assert.deepEqual(await buy(id, 'prop:column'), second)
  assert.equal((await getWallet(id, today)).balance, price)
  assert.equal(count(await getWallet(id, today)), 2)
  const row = (await exportWallet(id)).items.find((item) => item.item_id === 'prop:column')
  assert.equal(row?.count, 2)
  assert.equal(row?.price, price * 2)

  // Two taps at once, both seeing two: one more, charged once.
  await Promise.all([buyCopy(id, 'prop:column', 2), buyCopy(id, 'prop:column', 2)])
  assert.equal((await getWallet(id, today)).balance, 0)
  assert.deepEqual(await buyCopy(id, 'prop:column', 3), { error: 'insufficient' })
  await query(`update wallet_items set count = $2 where member_id = $1 and item_id = 'prop:column'`, [id, MAX_COPIES])
  assert.deepEqual(await buyCopy(id, 'prop:column', MAX_COPIES), { error: 'too_many' })
  await query(`update wallet_items set count = 2 where member_id = $1 and item_id = 'prop:column'`, [id])

  // Originals, clothes, walls, floors and earned things are kept once.
  for (const item of Object.keys(ITEMS).filter((key) => ITEMS[key].exclusiveGroup || ITEMS[key].kind !== 'prop' || ITEMS[key].earnedBy)) {
    assert.deepEqual(await buyCopy(id, item, 0), { error: 'unknown_item' }, item)
  }

  await query(`insert into wallet_items (member_id, item_id, price) values ($1, 'room:studio', 0)`, [id])
  const room = await personalRoomFor(id)
  const at = (n: number, x: number) => ({ id: `col-${n}`, kind: 'prop', ref: 'column', zone: 'floor', x, d: 0.5 })
  const bare = room.draft.filter((p) => p.kind !== 'prop')
  const actor = { memberId: id }
  assert.ok((await saveDraft(room.slug, [...bare, at(1, 3), at(2, 6)], actor)).ok)
  assert.deepEqual(await saveDraft(room.slug, [...bare, at(1, 3), at(2, 6), at(3, 8)], actor), {
    ok: false, reason: 'duplicate_prop', id: 'col-3',
  })
})

test('admin unlock grants the general catalog free, once, and adds stamps', async () => {
  const id = await member()
  const first = await unlockEverything(id, 1000)
  assert.equal(first.balance, 1000)
  assert.deepEqual(first.items, Object.keys(ITEMS)
    .filter((itemId) => !itemId.startsWith('room:') && !itemId.startsWith('clean:') && !ITEMS[itemId].exclusiveGroup
      && ITEMS[itemId].earnedBy !== 'advent').sort())
  const second = await unlockEverything(id, 1000)
  assert.equal(second.balance, 2000)
  assert.equal(second.items.length, first.items.length)
  const paid = await query<{ price: number }>(`select price from wallet_items where member_id = $1 and price <> 0`, [id])
  assert.equal(paid.length, 0)
  await assertInvariant(id)
})

test('turning admin mode off takes back the unlocks, their stamps and what those stamps bought', async () => {
  const id = await member()
  await claim(id, gameRequest('sketch', 60), now)
  const mirror = await buy(id, 'prop:mirror')
  assert.ok('items' in mirror)
  const before = await getWallet(id, today)

  await unlockEverything(id, 1000)
  // Spends more than the member's own stamps: a column bought on admin stamps.
  await query(`delete from wallet_items where member_id = $1 and item_id = 'prop:column'`, [id])
  const column = await buy(id, 'prop:column')
  assert.ok('items' in column)
  const studio = await buy(id, 'room:storeroom')
  assert.ok('items' in studio)

  const after = await undoAdminUnlock(id)
  // Starter things stay: a room grants them anyway.
  assert.deepEqual(after.items.filter((item) => !(STARTER_PROPS as readonly string[]).includes(item)), before.items)
  assert.equal(after.balance, before.balance)
  await assertInvariant(id)

  // Nothing left to undo.
  assert.deepEqual(await undoAdminUnlock(id), after)
})

test('buying bait spends stamps and stacks the pack count', async () => {
  const id = await member()
  const baitCost = POND_BAIT_COST.shrimp.cost
  await grantPearls(id, 50)
  const first = await buyBait(id, 'shrimp')
  assert.ok('state' in first)
  assert.equal(first.state.stamps, 50 - baitCost)
  assert.deepEqual(first.state.bait, { shrimp: 5 })
  const second = await buyBait(id, 'shrimp')
  assert.ok('state' in second)
  assert.equal(second.state.stamps, 50 - 2 * baitCost)
  assert.deepEqual(second.state.bait, { shrimp: 10 })
  assert.deepEqual(await buyBait(id, 'worm'), { error: 'unknown_bait' })
  assert.deepEqual(await buyBait(id, 'nope'), { error: 'unknown_bait' })
  assert.equal((await getWallet(id, today)).balance, 50 - 2 * baitCost)
})

test('buying bait is refused when stamps are short', async () => {
  const id = await member()
  assert.deepEqual(await buyBait(id, 'cupcake'), { error: 'insufficient' })
  const wallet = await getWallet(id, today)
  assert.equal(wallet.balance, 0)
  assert.deepEqual(wallet.bait, {})
})

test('the account export includes bait stock', async () => {
  const id = await member()
  await grantPearls(id, POND_BAIT_COST.cupcake.cost)
  await buyBait(id, 'cupcake')
  assert.deepEqual((await exportWallet(id)).bait, [{ bait_id: 'cupcake', count: 3 }])
})

test('buy still refuses fish props', async () => {
  const id = await member()
  await grantWelcome(id)
  assert.deepEqual(await buy(id, 'prop:fish-minnow'), { error: 'unknown_item' })
  assert.equal((await getWallet(id, today)).balance, 1000)
  await assertInvariant(id)
})

test('an unknown or free item is rejected', async () => {
  const id = await member()
  await grantWelcome(id)
  assert.deepEqual(await buy(id, 'bow:nope'), { error: 'unknown_item' })
  assert.deepEqual(await buy(id, 'character:bunny'), { error: 'unknown_item' })
  assert.equal((await getWallet(id, today)).balance, 1000)
  await assertInvariant(id)
})

test('claimBatch skips invalid entries and handles duplicates', async () => {
  const id = await member()
  const result = await claimBatch(
    id,
    [
      { source: 'secret', feature: 'statue' },
      { source: 'secret', feature: 'statue' },
      gameRequest('colorrecall', 20, 'batch-game-1'),
      gameRequest('sketch', 20, 'batch-game-2'),
      { source: 'coin', tzOffsetMinutes: 0 },
      { source: 'bogus' },
    ],
    now,
  )
  assert.deepEqual(result, {
    results: [
      { granted: 10, balance: 10, capped: false },
      { granted: 0, balance: 10, capped: false, already: true },
      { granted: 20, balance: 30, capped: false },
      { granted: 20, balance: 50, capped: false },
      { granted: 10, balance: 60, capped: false },
    ],
    balance: 60,
  })
  assert.equal(granted(result.results), 60)
  assert.equal((await getWallet(id, today)).balance, 60)
  await assertInvariant(id)
})

test('an art claim needs an existing published piece', async () => {
  const id = await member()
  const live = await piece('live')
  const draft = await piece('draft')
  assert.deepEqual(await claim(id, { source: 'art', pieceId: live }, now), {
    granted: 5,
    balance: 5,
    capped: false,
  })
  assert.deepEqual(await claim(id, { source: 'art', pieceId: live }, now), {
    granted: 0,
    balance: 5,
    capped: false,
    already: true,
  })
  assert.deepEqual(
    await claim(id, { source: 'art', pieceId: '00000000-0000-0000-0000-000000000000' }, now),
    { error: 'invalid' },
  )
  assert.deepEqual(await claim(id, { source: 'art', pieceId: draft }, now), { error: 'invalid' })
  await assertInvariant(id)
})

test('the balance invariant holds after 200 random operations', async () => {
  const id = await member()
  const catalog = Object.keys(ITEMS).filter((itemId) => ITEMS[itemId].earnedBy === undefined)
  for (let i = 0; i < 200; i++) {
    if (Math.random() < 0.7) {
      const requests = [
        { source: 'welcome' },
        { source: 'coin', tzOffsetMinutes: 0 },
        { source: 'note', tzOffsetMinutes: 0 },
        {
          source: 'secret',
          feature: SECRET_FEATURES[Math.floor(Math.random() * SECRET_FEATURES.length)],
        },
        gameRequest(Math.random() < 0.5 ? 'colorrecall' : 'sketch', Math.floor(Math.random() * 11)),
        { source: 'bogus' },
      ]
      const request = requests[Math.floor(Math.random() * requests.length)]
      const result = await claim(id, request, now)
      assert.ok('granted' in result || result.error === 'invalid')
    } else {
      const itemId = catalog[Math.floor(Math.random() * catalog.length)]
      const result = await buy(id, itemId)
      assert.ok('balance' in result || ['insufficient', 'room_order', 'already_owned'].includes(result.error))
    }
    await assertInvariant(id)
  }
})

test('deleting a member cascades to the wallet, claims, items and bait', async () => {
  const id = await member()
  await grantWelcome(id)
  await claim(id, { source: 'coin', tzOffsetMinutes: 0 }, now)
  assert.ok('balance' in (await buy(id, 'bow:kiki')))
  await grantPearls(id, 20)
  assert.ok('state' in (await buyBait(id, 'shrimp')))

  assert.equal(await deleteMember(id, PASSWORD), true)
  for (const table of ['wallets', 'coin_claims', 'wallet_items', 'wallet_bait', 'pond_state']) {
    const rows = await query(`select 1 from ${table} where member_id = $1`, [id])
    assert.equal(rows.length, 0, `${table} still has rows`)
  }
})

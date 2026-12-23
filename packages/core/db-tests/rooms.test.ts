import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { after, test } from 'node:test'
import {
  canEdit,
  canView,
  getRoom,
  personalRoomFor,
  publish,
  roomPageView,
  restartInCloset,
  repairRoom,
  saveDraft,
  setOpen,
  sweepRoom,
} from '../src/domain/rooms.ts'
import { getPaintState } from '../src/domain/paint.ts'
import { mergeSlot, signUp } from '../src/domain/members.ts'
import { STARTER_PROPS } from '../src/economy/catalog.ts'
import { closePool, query, queryOne } from '../src/infra/db.ts'
import type { Placement } from '../src/rooms/placements.ts'
import { CLOSET_MESSES, STARTER_DUST, withoutFreeMesses } from '../src/rooms/work.ts'

after(() => closePool())

const PASSWORD = 'correct horse'

function randomId(): string {
  return randomBytes(8).toString('hex')
}

/** The closet's junk, kept in a save that is about something else. */
function junkOf(draft: readonly Placement[]): Placement[] {
  return draft.filter((placement) => placement.kind === 'mess')
}

async function legacyRoom(owner: string) {
  const room = await personalRoomFor(owner)
  const placements = [...withoutFreeMesses(room.draft), ...CLOSET_MESSES]
  await query(`update rooms set draft = $2::jsonb, published = $2::jsonb where slug = $1`, [room.slug, JSON.stringify(placements)])
  return { ...room, draft: placements, published: placements }
}

async function member(): Promise<string> {
  const result = await signUp(`rooms-${randomId()}@example.test`, PASSWORD)
  assert.ok('member' in result, `sign-up failed: ${JSON.stringify(result)}`)
  return result.member.id
}

async function artist(status: 'live' | 'draft' = 'live'): Promise<{ id: string; email: string }> {
  const name = `rooms-${randomId()}`
  const email = `${name}@example.test`
  const row = await queryOne<{ id: string }>(
    `insert into artists (slug, display_name, email, password_hash, status)
     values ($1, 'Rooms Test', $2, 'not-a-real-hash', $3)
     returning id`,
    [name, email, status],
  )
  assert.ok(row)
  return { id: row.id, email }
}

async function piece(artistId: string, title: string, orderIndex: number): Promise<string> {
  const row = await queryOne<{ id: string }>(
    `insert into pieces
       (artist_id, title, order_index, flattened_key, flattened_width, flattened_height)
     values ($1, $2, $3, $4, 800, 600)
     returning id`,
    [artistId, title, orderIndex, `rooms-test/${randomId()}.webp`],
  )
  assert.ok(row)
  return row.id
}

test('a personal room is created once, grants the starter props, and starts arranged', async () => {
  const memberId = await member()
  const first = await personalRoomFor(memberId)
  const second = await personalRoomFor(memberId)

  assert.equal(first.slug, second.slug)
  assert.match(first.slug, /^r-[a-z0-9]{8}$/)
  assert.equal(first.theme, 'cozy')
  assert.equal(first.kind, 'personal')
  assert.equal(first.ownerMemberId, memberId)
  assert.equal(first.visibility, 'private')
  assert.equal(first.draft.length, 6 + STARTER_DUST.length)
  assert.deepEqual(junkOf(first.draft), STARTER_DUST)
  assert.deepEqual(second.draft, first.draft)
  assert.deepEqual(first.published, first.draft)
  assert.ok(first.publishedAt)
  assert.ok(first.lastSweptAt)

  const items = await query<{ item_id: string; price: number }>(
    `select item_id, price from wallet_items where member_id = $1 order by item_id`,
    [memberId],
  )
  assert.deepEqual(items.map((item) => item.item_id), [...STARTER_PROPS, 'room:closet'].sort())
  assert.ok(items.every((item) => item.price === 0))
})

test('a new room is the closet, refuses things past its wall, and grows when knocked through', async () => {
  const owner = await member()
  const room = await personalRoomFor(owner)
  const actor = { memberId: owner, isOwnerArtist: false }
  const cubby = (x: number) => [...junkOf(room.draft), { id: 'draft-cubby', kind: 'prop', ref: 'cubby', zone: 'floor', x }]

  assert.equal((await roomPageView(room.slug, { memberId: owner }))?.width, 12)
  assert.deepEqual(await saveDraft(room.slug, cubby(14), actor), { ok: false, reason: 'out_of_bounds', id: 'draft-cubby' })

  await query(`insert into wallet_items (member_id, item_id, price) values ($1, 'room:storeroom', 120)`, [owner])
  assert.equal((await roomPageView(room.slug, { memberId: owner }))?.width, 15)
  assert.equal((await saveDraft(room.slug, cubby(14), actor)).ok, true)
})

test('a room from before closets is full size', async () => {
  const owner = await member()
  const room = await personalRoomFor(owner)
  await query(`delete from wallet_items where member_id = $1 and item_id like 'room:%'`, [owner])
  await personalRoomFor(owner)
  const sizes = await query<{ item_id: string }>(
    `select item_id from wallet_items where member_id = $1 and item_id like 'room:%'`,
    [owner],
  )
  assert.deepEqual(sizes.map((row) => row.item_id), ['room:studio'])
  assert.equal((await roomPageView(room.slug, { memberId: owner }))?.width, 20)
})

test('starting over puts a full-size room back to a new closet and keeps what the member owns', async () => {
  const owner = await member()
  const room = await personalRoomFor(owner)
  await query(`insert into wallet_items (member_id, item_id, price) values ($1, 'room:studio', 450), ($1, 'prop:mirror', 45)`, [owner])
  await saveDraft(room.slug, [{ id: 'draft-mirror', kind: 'prop', ref: 'mirror', zone: 'wall', x: 12 }], { memberId: owner })

  const reset = await restartInCloset(owner)
  assert.equal(reset.slug, room.slug)
  assert.deepEqual(junkOf(reset.draft), STARTER_DUST)
  assert.deepEqual(reset.published, reset.draft)
  assert.equal((await roomPageView(room.slug, { memberId: owner }))?.width, 12)
  const owned = await query<{ item_id: string }>(`select item_id from wallet_items where member_id = $1`, [owner])
  assert.ok(owned.some((row) => row.item_id === 'prop:mirror'))
  assert.deepEqual(owned.filter((row) => row.item_id.startsWith('room:')).map((row) => row.item_id), ['room:closet'])
})

test('saving a visible arrangement keeps the starter dust until it is swept', async () => {
  const owner = await member()
  const room = await personalRoomFor(owner)
  const actor = { memberId: owner, isOwnerArtist: false }
  const decorated = withoutFreeMesses(room.draft)
  const saved = await saveDraft(room.slug, decorated, actor)
  assert.ok(saved.ok)
  assert.ok(await publish(room.slug, saved.version))
  assert.deepEqual(junkOf((await getRoom(room.slug))!.draft), STARTER_DUST)

  const firstSpot = `legacy-${STARTER_DUST[0].id}`
  assert.ok((await sweepRoom(room.slug, [firstSpot], actor)).ok)
  const remaining = STARTER_DUST.slice(1)
  assert.deepEqual(junkOf((await getRoom(room.slug))!.draft), remaining)
  // A stale client cannot reintroduce a starter spot it has already swept.
  assert.ok((await saveDraft(room.slug, room.draft, actor)).ok)
  assert.deepEqual(junkOf((await getRoom(room.slug))!.draft), remaining)
})

test('one tap repairs only the requested damage, without spending or publishing other edits', async () => {
  const owner = await member()
  const room = await legacyRoom(owner)
  const actor = { memberId: owner }
  const draft = [...room.draft, { id: 'draft-only', kind: 'prop', zone: 'wall', ref: 'shelf', x: 2.6, y: 2.8 }] as const
  const save = await saveDraft(room.slug, draft, actor, room.draftVersion)
  assert.ok(save.ok)
  const before = await queryOne(`select balance from wallets where member_id = $1`, [owner])
  assert.deepEqual(await repairRoom(room.slug, 'mess-stain', { memberId: await member() }), { ok: false, reason: 'forbidden' })

  // A sweep and a repair can finish in either order.
  const [fixed, swept] = await Promise.all([
    repairRoom(room.slug, 'mess-stain', actor),
    sweepRoom(room.slug, ['legacy-mess-paint'], actor),
  ])
  assert.ok(fixed.ok && swept.ok)
  const after = await getRoom(room.slug)
  assert.ok(after)
  for (const placements of [after.draft, after.published]) {
    assert.ok(!placements.some((p) => p.id === 'mess-stain' || p.id === 'mess-paint'))
    assert.ok(placements.some((p) => p.id === 'mess-peeling'))
  }
  assert.ok(after.draft.some((p) => p.id === 'draft-only'))
  assert.ok(!after.published.some((p) => p.id === 'draft-only'))
  assert.deepEqual(await queryOne(`select balance from wallets where member_id = $1`, [owner]), before)
  assert.deepEqual(await repairRoom(room.slug, 'mess-stain', actor), { ok: true, version: after.draftVersion })
  assert.deepEqual(await repairRoom(room.slug, 'starter-window', actor), { ok: true, version: after.draftVersion })

  const stale = after.draft.concat(room.draft.filter((p) => p.id === 'mess-stain'))
  assert.ok((await saveDraft(room.slug, stale, actor)).ok)
  assert.ok(!(await getRoom(room.slug))?.draft.some((p) => p.id === 'mess-stain'))
})

test('an old room shows its free junk as dust; the broom sweeps it and records the sweep', async () => {
  const owner = await member()
  const room = await legacyRoom(owner)
  const actor = { memberId: owner, isOwnerArtist: false }

  const before = await roomPageView(room.slug, { memberId: owner })
  assert.ok(before)
  assert.deepEqual(before.dust.map((spot) => spot.id), ['legacy-mess-canvases', 'legacy-mess-paint'])
  assert.ok(!before.published.some((placement) => placement.id === 'mess-canvases'))
  assert.ok(before.published.some((placement) => placement.id === 'mess-stain'))

  const swept = await sweepRoom(room.slug, ['legacy-mess-canvases', 'legacy-mess-paint'], actor)
  assert.deepEqual(swept.ok && swept.swept, ['legacy-mess-canvases', 'legacy-mess-paint'])
  const after = await getRoom(room.slug)
  assert.ok(after)
  assert.ok(!after.draft.some((placement) => placement.id === 'mess-canvases'))
  assert.ok(!after.published.some((placement) => placement.id === 'mess-paint'))
  assert.ok(after.draft.some((placement) => placement.id === 'mess-stain'))
  assert.ok(after.lastSweptAt)

  const clean = await roomPageView(room.slug, { memberId: owner })
  assert.deepEqual(clean?.dust, [])
  // A grown spot has an id the route accepts; a paid repair id does not sweep anything.
  assert.equal((await sweepRoom(room.slug, ['dust-1'], actor)).ok, true)
  assert.equal((await sweepRoom(room.slug, ['mess-stain'], actor)).ok, false)
})

test('only the owner may sweep a room', async () => {
  const owner = await member()
  const stranger = await member()
  const room = await legacyRoom(owner)
  assert.deepEqual(await sweepRoom(room.slug, ['legacy-mess-canvases'], { memberId: stranger }), {
    ok: false,
    reason: 'forbidden',
  })
})

test('starting over refunds paid cleaning and knocked-through walls', async () => {
  const owner = await member()
  await personalRoomFor(owner)
  const balance = async () => Number((await queryOne<{ balance: number }>(`select balance from wallets where member_id = $1`, [owner]))?.balance ?? 0)
  await query(
    `insert into wallet_items (member_id, item_id, price) values ($1, 'clean:mess-stain', 15), ($1, 'room:storeroom', 120)`,
    [owner],
  )
  const before = await balance()
  await restartInCloset(owner)
  assert.equal(await balance(), before + 135)
  const owned = await query<{ item_id: string }>(`select item_id from wallet_items where member_id = $1 and item_id like 'clean:%'`, [owner])
  assert.equal(owned.length, 0)
})

test('view and edit permissions follow the shared/personal and sharing rules', async () => {
  const owner = await member()
  const stranger = await member()
  const room = await personalRoomFor(owner)
  const hall = await getRoom('hall')
  assert.ok(hall)

  assert.equal(canView(hall, { memberId: null, isOwnerArtist: false }), true)
  assert.equal(canEdit(hall, { memberId: owner, isOwnerArtist: false }), false)
  assert.equal(canEdit(hall, { memberId: null, isOwnerArtist: true }), true)

  assert.equal(canView(room, { memberId: owner, isOwnerArtist: false }), true)
  assert.equal(canEdit(room, { memberId: owner, isOwnerArtist: false }), true)
  assert.equal(canView(room, { memberId: stranger, isOwnerArtist: false }), false)
  assert.equal(canEdit(room, { memberId: stranger, isOwnerArtist: false }), false)
  assert.equal(canView(room, { memberId: null, isOwnerArtist: true }), false)

  const opened = await setOpen(room.slug, true)
  assert.ok(opened)
  assert.equal(opened.visibility, 'open')
  assert.equal(canView(opened, { memberId: stranger }), true)
  assert.equal(canView(opened, { memberId: null }), true)
  assert.equal(canEdit(opened, { memberId: stranger, isOwnerArtist: false }), false)

  const closed = await setOpen(room.slug, false)
  assert.ok(closed)
  assert.equal(closed.visibility, 'private')
  assert.equal(canView(closed, { memberId: stranger }), false)
  // An owner's "Let them in" pass opens their closed room, and only that room.
  assert.equal(canView(closed, { memberId: stranger, passRoom: room.slug }), true)
  assert.equal(canView(closed, { memberId: stranger, passRoom: 'r-00000000' }), false)
  assert.equal((await roomPageView(room.slug, { memberId: stranger }))?.canView, false)
  assert.equal((await roomPageView(room.slug, { memberId: stranger, passRoom: room.slug }))?.canView, true)
  assert.equal(await setOpen('hall', true), null)
})

test('saving a draft rejects unowned props and accepts owned ones', async () => {
  const owner = await member()
  const room = await personalRoomFor(owner)
  const actor = { memberId: owner, isOwnerArtist: false }

  const junk = junkOf(room.draft)
  const unowned = await saveDraft(
    room.slug,
    [...junk, { id: 'draft-cabinet', kind: 'prop', ref: 'cabinet', zone: 'floor', x: 3 }],
    actor,
  )
  assert.deepEqual(unowned, { ok: false, reason: 'not_owned', id: 'draft-cabinet' })
  assert.deepEqual((await getRoom(room.slug))?.draft, room.draft)

  const starter = await saveDraft(
    room.slug,
    [...junk, { id: 'draft-carpet', kind: 'prop', ref: 'carpet', zone: 'floor', x: 3.2 }],
    actor,
  )
  assert.deepEqual(starter, { ok: true, version: room.draftVersion + 1 })
  assert.deepEqual((await getRoom(room.slug))?.draft, [
    { id: 'draft-carpet', kind: 'prop', ref: 'carpet', zone: 'floor', x: 3.2 },
    ...junk,
  ])

  await query(
    `insert into wallet_items (member_id, item_id, price) values ($1, 'prop:mirror', 45)`,
    [owner],
  )
  const bought = await saveDraft(
    room.slug,
    [...junk, { id: 'draft-mirror', kind: 'prop', ref: 'mirror', zone: 'wall', x: 3 }],
    actor,
  )
  assert.deepEqual(bought, { ok: true, version: room.draftVersion + 2 })

  const stranger = await member()
  const forbidden = await saveDraft(
    room.slug,
    [{ id: 'draft-mirror', kind: 'prop', ref: 'mirror', zone: 'wall', x: 2 }],
    { memberId: stranger, isOwnerArtist: false },
  )
  assert.deepEqual(forbidden, { ok: false, reason: 'forbidden' })
})

test('starting the Advent Hunt gives the member their tree, and visitors see its treats', async () => {
  const owner = await member()
  const stranger = await member()
  const room = await personalRoomFor(owner)
  const actor = { memberId: owner, isOwnerArtist: false }
  const placed: Placement[] = [...junkOf(room.draft), { id: 'my-tree', kind: 'prop', ref: 'advent-tree', zone: 'floor', x: 5 }]
  const refused = { ok: false, reason: 'not_owned', id: 'my-tree' }

  assert.deepEqual(await saveDraft(room.slug, placed, actor), refused)
  assert.ok((await mergeSlot(owner, 'advent', 1, { started: 0, found: [], hung: {} })).ok)
  assert.deepEqual(await saveDraft(room.slug, placed, actor), refused)

  const hung = { '4': { v: { x: 400, y: 300 }, at: 20 }, '2': { v: { x: 600, y: 500 }, at: 10 }, '9': { v: null, at: 30 } }
  assert.ok((await mergeSlot(owner, 'advent', 1, { started: 5, found: [2, 4, 9], hung })).ok)
  assert.equal((await roomPageView(room.slug, actor))?.tree, undefined)
  assert.equal((await saveDraft(room.slug, placed, actor)).ok, true)
  assert.ok(await publish(room.slug))

  const tree = [{ day: 2, x: 600, y: 500 }, { day: 4, x: 400, y: 300 }]
  assert.deepEqual((await roomPageView(room.slug, actor))?.tree, tree)
  assert.equal((await roomPageView(room.slug, { memberId: stranger }))?.tree, undefined)
  await setOpen(room.slug, true)
  assert.deepEqual((await roomPageView(room.slug, { memberId: stranger }))?.tree, tree)
})

test('a save or publish from a stale draft version is a conflict', async () => {
  const owner = await member()
  const room = await personalRoomFor(owner)
  const actor = { memberId: owner, isOwnerArtist: false }
  const carpet = (x: number) => [{ id: 'draft-carpet', kind: 'prop', ref: 'carpet', zone: 'floor', x }, ...junkOf(room.draft)]

  const first = await saveDraft(room.slug, carpet(3), actor, room.draftVersion)
  assert.deepEqual(first, { ok: true, version: room.draftVersion + 1 })

  const stale = await saveDraft(room.slug, carpet(4), actor, room.draftVersion)
  assert.deepEqual(stale, {
    ok: false,
    reason: 'conflict',
    version: room.draftVersion + 1,
    draft: carpet(3),
  })
  assert.deepEqual((await getRoom(room.slug))?.draft, carpet(3))

  assert.equal(await publish(room.slug, room.draftVersion), null)
  const published = await publish(room.slug, room.draftVersion + 1)
  assert.deepEqual(published?.published, carpet(3))
})

test('a room page view decides access by the Open sign without handing out the owner', async () => {
  const owner = await member()
  const stranger = await member()
  const room = await personalRoomFor(owner)

  const closed = await roomPageView(room.slug, { memberId: null })
  assert.deepEqual(closed && { canView: closed.canView, open: closed.open, published: closed.published, ownerName: closed.ownerName }, {
    canView: false,
    open: false,
    published: [],
    ownerName: null,
  })
  assert.ok(await setOpen(room.slug, true))

  const mine = await roomPageView(room.slug, { memberId: owner })
  assert.ok(mine)
  assert.equal(mine.canView, true)
  assert.equal(mine.canEdit, true)
  assert.deepEqual(mine.published, withoutFreeMesses(room.published))
  assert.deepEqual(mine.dust.map((spot) => spot.id), STARTER_DUST.map((spot) => `legacy-${spot.id}`))
  assert.equal(mine.open, true)
  assert.ok(!('ownerMemberId' in mine))

  const visitor = await roomPageView(room.slug, { memberId: stranger })
  assert.equal(visitor?.canView, true)
  assert.equal(visitor?.canEdit, false)
  const signedOut = await roomPageView(room.slug, { memberId: null })
  assert.equal(signedOut?.canView, true)
  assert.equal(await roomPageView('r-missing0', { memberId: owner }), null)
})

test('publishing the hall seals an epoch in the published painting order', async () => {
  const hallOwner = await artist('live')
  const first = await piece(hallOwner.id, 'First', 1)
  const second = await piece(hallOwner.id, 'Second', 2)
  const third = await piece(hallOwner.id, 'Third', 3)

  const previous = process.env.HALL_OWNER_EMAIL
  process.env.HALL_OWNER_EMAIL = hallOwner.email
  try {
    const placements = [
      { id: 'hall-first', kind: 'painting' as const, ref: first, zone: 'wall', x: 30 },
      { id: 'hall-second', kind: 'painting' as const, ref: second, zone: 'wall', x: 10 },
      { id: 'hall-third', kind: 'painting' as const, ref: third, zone: 'wall', x: 20 },
    ]
    const saved = await saveDraft('hall', placements, { memberId: null, isOwnerArtist: true })
    assert.equal(saved.ok, true)
    assert.ok(await publish('hall'))

    const epoch = await queryOne<{ id: number }>(
      `select id from museum_epochs order by id desc limit 1`,
    )
    assert.ok(epoch)
    const slots = await query<{ piece_id: string }>(
      `select piece_id from epoch_slots where epoch_id = $1 order by index`,
      [epoch.id],
    )
    assert.deepEqual(
      slots.map((slot) => slot.piece_id),
      [second, third, first],
    )
  } finally {
    if (previous === undefined) delete process.env.HALL_OWNER_EMAIL
    else process.env.HALL_OWNER_EMAIL = previous
  }
})

async function painting(painter: string, status: string, owner: string | null = painter, hidden = false): Promise<string> {
  const row = await queryOne<{ id: string }>(
    `insert into paintings (painter_id, owner_id, canvas_id, status, hidden_at)
     values ($1, $2, 'test', $3, ${hidden ? 'now()' : 'null'}) returning id`,
    [painter, owner, status],
  )
  assert.ok(row)
  return row.id
}

const art = (id: string, ref: string, x = 5): Placement => ({ id, kind: 'painting', ref: `art:${ref}`, zone: 'wall', x, y: 2 })

test('a member hangs their own signed painting; others, unsigned and hidden ones are refused', async () => {
  const owner = await member()
  const other = await member()
  const room = await personalRoomFor(owner)
  const actor = { memberId: owner, isOwnerArtist: false }
  const mine = await painting(owner, 'signed')
  const theirs = await painting(other, 'signed')
  const active = await painting(owner, 'active')
  const listed = await painting(owner, 'listed')
  const hiddenOne = await painting(owner, 'signed', owner, true)
  const draft = (ref: string) => [...junkOf(room.draft), art('hang-1', ref)]

  for (const ref of [theirs, active, listed, hiddenOne]) {
    assert.deepEqual(await saveDraft(room.slug, draft(ref), actor), { ok: false, reason: 'unknown_painting', id: 'hang-1' })
  }
  assert.equal((await saveDraft(room.slug, draft(mine), actor)).ok, true)
})

test('one painting hangs in one place only', async () => {
  const owner = await member()
  const room = await personalRoomFor(owner)
  const mine = await painting(owner, 'signed')
  const result = await saveDraft(room.slug, [...junkOf(room.draft), art('hang-1', mine), art('hang-2', mine, 7)], { memberId: owner, isOwnerArtist: false })
  assert.deepEqual(result, { ok: false, reason: 'duplicate_painting', id: 'hang-2' })
})

test('hung paintings hold easel slots; overflow is easels_full', async () => {
  const owner = await member()
  const room = await personalRoomFor(owner)
  const actor = { memberId: owner, isOwnerArtist: false }
  const slots = (await getPaintState(owner)).easelSlots
  const ids: string[] = []
  for (let i = 0; i < slots + 1; i++) ids.push(await painting(owner, 'signed'))
  const hang = (n: number) => [...junkOf(room.draft), ...ids.slice(0, n).map((id, i) => art(`hang-${i}`, id, 3 + i))]

  assert.equal((await saveDraft(room.slug, hang(slots), actor)).ok, true)
  assert.deepEqual(await saveDraft(room.slug, hang(slots + 1), actor), { ok: false, reason: 'easels_full' })

  // An active canvas takes a slot too.
  await painting(owner, 'active')
  const other = await member()
  const room2 = await personalRoomFor(other)
  await painting(other, 'active')
  const full: string[] = []
  for (let i = 0; i < slots; i++) full.push(await painting(other, 'signed'))
  assert.deepEqual(
    await saveDraft(room2.slug, [...junkOf(room2.draft), ...full.map((id, i) => art(`hang-${i}`, id, 3 + i))], { memberId: other, isOwnerArtist: false }),
    { ok: false, reason: 'easels_full' },
  )
})

test('visitors see art placements in an open room (switch on); the owner does too', async () => {
  const owner = await member()
  const visitor = await member()
  const room = await personalRoomFor(owner)
  await query(`update members set display_name = 'Moss' where id = $1`, [owner])
  const mine = await painting(owner, 'signed')
  assert.equal((await saveDraft(room.slug, [...junkOf(room.draft), art('hang-1', mine)], { memberId: owner, isOwnerArtist: false })).ok, true)
  await publish(room.slug)
  await setOpen(room.slug, true)

  const isArt = (p: Placement) => p.kind === 'painting' && p.ref.startsWith('art:')
  assert.equal((await roomPageView(room.slug, { memberId: owner }))?.published.some(isArt), true)
  const seen = await roomPageView(room.slug, { memberId: visitor })
  assert.equal(seen?.canView, true)
  assert.equal(seen?.published.some(isArt), true)
  const hung = seen?.published.find(isArt)
  assert.equal(hung?.painterName, 'Moss')
  assert.equal('title' in (hung ?? {}), false) // untitled painting: no title key
})

test('a partially swept room keeps the remaining dust across visits', async () => {
  const owner = await member()
  const room = await personalRoomFor(owner)
  const actor = { memberId: owner }
  const now = new Date()
  const last = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000)
  await query('update rooms set last_swept_at = $2 where slug = $1', [room.slug, last])

  await sweepRoom(room.slug, STARTER_DUST.map((spot) => `legacy-${spot.id}`), actor, now, false)
  const before = await roomPageView(room.slug, actor)
  assert.deepEqual(before?.dust.map((spot) => spot.id), ['dust-1', 'dust-2'])

  await sweepRoom(room.slug, ['dust-1'], actor, now, false)
  const after = await roomPageView(room.slug, actor)
  assert.deepEqual(after?.dust.map((spot) => spot.id), ['dust-2'])
  assert.equal((await getRoom(room.slug))?.lastSweptAt?.getTime(), last.getTime())

  await sweepRoom(room.slug, ['dust-2'], actor, now)
  assert.deepEqual((await roomPageView(room.slug, actor))?.dust, [])
})

test('a purchased easel authorizes its own room placement', async () => {
  const owner = await member()
  const room = await personalRoomFor(owner)
  const actor = { memberId: owner }
  const easel = { id: 'studio-easel', kind: 'prop', ref: 'easel-3', zone: 'floor', x: 8.5 } as const
  const draft = [...withoutFreeMesses(room.draft), easel]
  const unowned = await saveDraft(room.slug, draft, actor)
  assert.equal(!unowned.ok && unowned.reason, 'not_owned')

  await query('insert into wallet_items (member_id, item_id, price) values ($1, $2, $3)', [owner, 'easel:3', 150])
  const saved = await saveDraft(room.slug, draft, actor)
  assert.ok(saved.ok)
  assert.ok(await publish(room.slug, saved.version))
  assert.ok((await roomPageView(room.slug, actor))?.published.some((p) => p.ref === 'easel-3'))
  assert.equal((await getPaintState(owner)).easelSlots, 3)
})

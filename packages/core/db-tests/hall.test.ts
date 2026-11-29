import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { after, test } from 'node:test'
import { closePool, query } from '../src/infra/db.ts'
import { getHallSlice, getStableHallSlice, hallRevision, type EpochRow } from '../src/domain/epoch.ts'

after(() => closePool())

test('a takedown mid-visit renumbers the old slice but leaves stable indices, with the slot withdrawn in place', async () => {
  const tag = randomBytes(6).toString('hex')
  const [artist] = await query<{ id: string }>(
    `insert into artists (slug, display_name, email, password_hash, status) values ($1, 'Test', $2, 'x', 'live') returning id`,
    [`hall-${tag}`, `hall-${tag}@example.test`],
  )
  const pieces: string[] = []
  for (let i = 0; i < 3; i++) {
    const [piece] = await query<{ id: string }>(
      `insert into pieces (artist_id, title, flattened_key, flattened_width, flattened_height, flattened_version)
       values ($1, $2, $3, 821, 1160, 6) returning id`,
      [artist.id, `Piece ${i}`, `pieces/${tag}-${i}/frame/v6.webp`],
    )
    pieces.push(piece.id)
  }
  const [epochRow] = await query<EpochRow>(`insert into museum_epochs (seed, display_count) values (1, 3) returning id, seed, display_count, sealed_at`)
  for (let i = 0; i < 3; i++) await query(`insert into epoch_slots (epoch_id, index, piece_id) values ($1, $2, $3)`, [epochRow.id, i, pieces[i]])

  const before = await getStableHallSlice(epochRow, 0, 12)
  assert.deepEqual(before.slots.map((s) => s.display?.title), ['Piece 0', 'Piece 1', 'Piece 2'])

  await query(`insert into suppressions (subject_type, subject_id) values ('piece', $1)`, [pieces[1]])

  // The visible-only slice renumbers: a client that already holds indices 0 and 1 (Pieces 0 and 1) asks
  // for "after 2" and gets nothing, so Piece 2, now index 1, is never shown.
  const old = await getHallSlice(epochRow, 1, 12)
  assert.deepEqual(old.slots.map((s) => [s.index, s.display.title]), [[1, 'Piece 2']])
  assert.equal(old.totalSlots, 2)
  assert.deepEqual((await getHallSlice(epochRow, 2, 12)).slots, [])

  const stable = await getStableHallSlice(epochRow, 0, 12)
  assert.equal(stable.totalSlots, 3)
  assert.deepEqual(stable.slots.map((s) => s.index), [0, 1, 2])
  const gone = stable.slots[1]
  assert.ok('withdrawn' in gone && gone.withdrawn && gone.display === null)
  assert.ok(gone.canvas && Math.abs(gone.canvas.h - stable.slots[0].display!.canvas.h) < 1e-9, 'the withdrawn slot keeps its size')
  assert.equal(stable.slots[2].display?.title, 'Piece 2')
  const page2 = await getStableHallSlice(epochRow, 2, 12)
  assert.deepEqual(page2.slots.map((s) => [s.index, s.display?.title]), [[2, 'Piece 2']])
  assert.equal(page2.nextIndex, null)
})

test('the hall revision holds while nothing changes and moves on a takedown or a re-rendered frame', async () => {
  const tag = randomBytes(6).toString('hex')
  const [artist] = await query<{ id: string }>(
    `insert into artists (slug, display_name, email, password_hash, status) values ($1, 'Test', $2, 'x', 'live') returning id`,
    [`rev-${tag}`, `rev-${tag}@example.test`],
  )
  const pieces: string[] = []
  for (let i = 0; i < 2; i++) {
    const [piece] = await query<{ id: string }>(
      `insert into pieces (artist_id, title, flattened_key, flattened_width, flattened_height, flattened_version)
       values ($1, $2, $3, 821, 1160, 6) returning id`,
      [artist.id, `Piece ${i}`, `pieces/${tag}-${i}/frame/v6.webp`],
    )
    pieces.push(piece.id)
  }
  const [epochRow] = await query<EpochRow>(`insert into museum_epochs (seed, display_count) values (1, 2) returning id, seed, display_count, sealed_at`)
  for (let i = 0; i < 2; i++) await query(`insert into epoch_slots (epoch_id, index, piece_id) values ($1, $2, $3)`, [epochRow.id, i, pieces[i]])

  const first = await hallRevision(epochRow.id)
  assert.equal(await hallRevision(epochRow.id), first)
  assert.equal((await getStableHallSlice(epochRow, 1, 1)).revision, first, 'every page carries the epoch-wide revision')
  assert.equal((await getHallSlice(epochRow, 0, 12)).revision, first)

  await query(`insert into suppressions (subject_type, subject_id) values ('piece', $1)`, [pieces[0]])
  const takenDown = await hallRevision(epochRow.id)
  assert.notEqual(takenDown, first)
  assert.equal(await hallRevision(epochRow.id), takenDown)

  await query(`update pieces set flattened_key = $2, flattened_version = 7 where id = $1`, [pieces[1], `pieces/${tag}-1/frame/v7.webp`])
  assert.notEqual(await hallRevision(epochRow.id), takenDown)
})

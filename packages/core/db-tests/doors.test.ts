import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { closePool, query, queryOne } from '../src/infra/db.ts'
import { discardDoors, doorsState, publishDoors, saveDoorsDraft } from '../src/domain/doors.ts'
import { addPassage, anchorDoors, DEFAULT_DOORS, type MuseumDoor } from '../src/rooms/doors.ts'

after(() => closePool())

const added = addPassage(DEFAULT_DOORS, 'hall', 'pond', 17.3)
assert.ok(added.ok)
const PLAIN = added.doors
const ANCHORED = anchorDoors(PLAIN)
const move = (doors: MuseumDoor[], id: string, anchorId: string) => doors.map((d) => (d.id === id ? { ...d, anchorId } : d))
const anchor = (doors: MuseumDoor[], id: string) => doors.find((d) => d.id === id)!.anchorId
const row = () => queryOne(`select draft::text, published::text, updated_at::text from museum_doors where id = 1`)

beforeEach(async () => {
  await query(`delete from museum_doors`)
  await query(`insert into museum_doors (id, draft, published) values (1, $1::jsonb, $1::jsonb)`, [JSON.stringify(PLAIN)])
})

test('anchors survive publish, a later edit and discard', async () => {
  const saved = await saveDoorsDraft(move(ANCHORED, 'atelier', 'door-3'), { doorFormat: 2, draftRevision: (await doorsState()).draftRevision })
  assert.ok(saved.ok)
  assert.equal(saved.draftRevision, (await doorsState()).draftRevision)
  assert.equal(await publishDoors(), (await doorsState()).draftRevision)
  assert.equal(anchor((await doorsState()).published, 'atelier'), 'door-3')
  assert.ok((await saveDoorsDraft(move(ANCHORED, 'atelier', 'door-7'), { doorFormat: 2, draftRevision: (await doorsState()).draftRevision })).ok)
  assert.equal(await discardDoors(), (await doorsState()).draftRevision)
  const state = await doorsState()
  assert.equal(anchor(state.draft, 'atelier'), 'door-3')
  assert.equal(state.unpublished, false)
})

test('two new editors saving at once from one draft: one is kept, the other is told it is stale', async () => {
  const { draftRevision } = await doorsState()
  const results = await Promise.all(['door-1', 'door-2'].map((to) => saveDoorsDraft(move(ANCHORED, 'atelier', to), { doorFormat: 2, draftRevision })))
  assert.deepEqual(results.map((r) => (r.ok ? 'ok' : r.reason)).sort(), ['ok', 'stale'])
  assert.equal(anchor((await doorsState()).draft, 'atelier'), results[0].ok ? 'door-1' : 'door-2')
})

test('an old and a new editor saving at once lose no anchor the new one was told is saved', async () => {
  for (let round = 0; round < 20; round++) {
    const { draftRevision } = await doorsState()
    const place = `door-${round % 5}`
    const [fresh, old] = await Promise.all([
      saveDoorsDraft(move(ANCHORED, 'atelier', place), { doorFormat: 2, draftRevision }),
      saveDoorsDraft(PLAIN.map((d) => (d.id === 'atelier' ? { ...d, label: `Sign ${round}` } : d))),
    ])
    assert.ok(old.ok)
    const { draft } = await doorsState()
    if (fresh.ok) assert.equal(anchor(draft, 'atelier'), place)
    else assert.equal(fresh.reason, 'stale')
  }
})

test('reading, and a refused save, never change the stored row', async () => {
  await query(`update museum_doors set draft = $1::jsonb`, [JSON.stringify(move(PLAIN, 'atelier', 'odyssey'))])
  const before = await row()
  const state = await doorsState()
  assert.equal(state.draft.length, PLAIN.length)
  assert.deepEqual(await saveDoorsDraft(move(ANCHORED, 'atelier', 'pond'), { doorFormat: 2, draftRevision: state.draftRevision }), { ok: false, reason: 'wrong_anchor' })
  assert.deepEqual(await saveDoorsDraft(ANCHORED, { doorFormat: 9 }), { ok: false, reason: 'unknown_format' })
  assert.deepEqual(await row(), before)
})

test('a database with no doors row still saves', async () => {
  await query(`delete from museum_doors`)
  assert.ok((await saveDoorsDraft(PLAIN)).ok)
  assert.deepEqual(anchorDoors((await doorsState()).draft), ANCHORED)
})

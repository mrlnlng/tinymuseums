import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addPassage, anchorDoors, DEFAULT_DOORS, removeDoor, type MuseumDoor } from '../rooms/doors.ts'
import { nextDraft, readDoorsRow } from './doors.ts'

const withPond = addPassage(DEFAULT_DOORS, 'hall', 'pond', 17.3)
assert.ok(withPond.ok)
const PLAIN = withPond.doors
const at = (doors: readonly MuseumDoor[], anchors: Record<string, unknown>) =>
  doors.map((door) => (door.id in anchors ? { ...door, anchorId: anchors[door.id] } : door)) as MuseumDoor[]
const anchorsOf = (doors: readonly MuseumDoor[]) => Object.fromEntries(doors.filter((d) => d.anchorId).map((d) => [d.id, d.anchorId]))
const saved = (result: ReturnType<typeof nextDraft>) => {
  assert.ok(result.ok, JSON.stringify(result))
  return result.doors
}

const ANCHORED = at(PLAIN, { atelier: 'door-2', 'hall-pond-1': 'pond' })
const ROW = { draft: ANCHORED, published: ANCHORED }

test('an old editor keeps the stored anchors, whatever it sends for them', () => {
  const moved = PLAIN.map((d) => (d.id === 'atelier' ? { ...d, x: 2, label: 'New sign' } : d))
  const next = saved(nextDraft(ROW, moved, {}))
  assert.deepEqual(anchorsOf(next), { atelier: 'door-2', 'hall-pond-1': 'pond' })
  assert.equal(next.find((d) => d.id === 'atelier')!.x, 2)
  assert.deepEqual(anchorsOf(saved(nextDraft(ROW, at(PLAIN, { atelier: 'nonsense' }), {}))), { atelier: 'door-2', 'hall-pond-1': 'pond' })
})

test('an old editor adding or removing a door moves no other door, even before any anchor was saved', () => {
  const two = addPassage(PLAIN, 'hall', 'pond', 30)
  assert.ok(two.ok)
  const row = { draft: two.doors, published: two.doors }
  const was = anchorsOf(anchorDoors(two.doors))
  const next = anchorDoors(saved(nextDraft(row, removeDoor(two.doors, 'hall-pond-1'), {})))
  for (const [id, anchor] of Object.entries(anchorsOf(next))) assert.equal(anchor, was[id], id)
})

test('an old editor sending a door somewhere else drops that anchor only', () => {
  const elsewhere = removeDoor(PLAIN, 'gallery')
  const first = { ...PLAIN.find((d) => d.id === 'hall-pond-1')!, id: 'atelier', x: -9.1 }
  const next = saved(nextDraft(ROW, [...elsewhere, first], {}))
  assert.deepEqual(anchorsOf(next), { 'hall-pond-1': 'pond' })
})

test('a new editor saves anchors from the draft it read, and a second one from the same draft is refused', () => {
  const edit = { doorFormat: 2, draftRevision: readDoorsRow(ROW).draftRevision }
  const next = saved(nextDraft(ROW, at(PLAIN, { atelier: 'door-5', 'hall-pond-1': 'door-0' }), edit))
  assert.deepEqual(anchorsOf(next), { atelier: 'door-5', 'hall-pond-1': 'door-0' })
  const after = { draft: next, published: ANCHORED }
  assert.deepEqual(nextDraft(after, ANCHORED, edit), { ok: false, reason: 'stale' })
  assert.deepEqual(nextDraft(after, ANCHORED, { doorFormat: 2 }), { ok: false, reason: 'stale' })
})

test('a new editor may not save a bad anchor, and an unknown format is refused', () => {
  const edit = { doorFormat: 2, draftRevision: readDoorsRow(ROW).draftRevision }
  for (const [anchors, reason] of [
    [{ atelier: 'odyssey' }, 'bad_anchor'],
    [{ atelier: null }, 'bad_anchor'],
    [{ hall: 'door-0' }, 'bad_anchor'],
    [{ atelier: 'pond' }, 'wrong_anchor'],
    [{ atelier: 'door-0', 'hall-pond-1': 'door-0' }, 'anchor_taken'],
  ] as const) {
    assert.deepEqual(nextDraft(ROW, at(PLAIN, anchors), edit), { ok: false, reason })
  }
  for (const doorFormat of [1, 3, '2', null]) {
    assert.deepEqual(nextDraft(ROW, PLAIN, { ...edit, doorFormat }), { ok: false, reason: 'unknown_format' })
  }
})

test('stored bad anchors cost no door, in the draft or the published copy, and the row is not touched', () => {
  const bad = at(PLAIN, { atelier: 'pond', 'hall-pond-1': 'odyssey', hall: 'door-0' })
  const row = { draft: bad, published: at(PLAIN, { atelier: 'door-1', 'hall-pond-1': 'door-1' }) }
  const before = JSON.stringify(row)
  const state = readDoorsRow(row)
  assert.deepEqual(state.draft, PLAIN)
  assert.deepEqual(state.published, at(PLAIN, { atelier: 'door-1' }))
  assert.equal(JSON.stringify(row), before)
})

test("a stored list today's checks reject still falls back as today", () => {
  const broken = ANCHORED.filter((d) => d.id !== 'gallery')
  assert.deepEqual(readDoorsRow({ draft: broken, published: ANCHORED }).draft, ANCHORED)
  assert.deepEqual(readDoorsRow({ draft: null, published: broken }).published, DEFAULT_DOORS)
  assert.deepEqual(readDoorsRow(null).published, DEFAULT_DOORS)
})

test('writing down where a door already stands is nothing to publish; moving it is', () => {
  assert.equal(readDoorsRow({ draft: at(PLAIN, { atelier: 'atelier', 'hall-pond-1': 'pond' }), published: PLAIN }).unpublished, false)
  assert.equal(readDoorsRow({ draft: ANCHORED, published: PLAIN }).unpublished, true)
})

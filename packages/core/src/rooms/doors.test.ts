import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  addPassage, anchorDoors, annexColumns, checkDoors, DEFAULT_DOORS, doorName, editDoor, HALL_PLAN, hallPlace, placeHallDoors, planAnchors, readDoors, removeDoor,
  type HallDoorRecord, type MuseumDoor,
} from './doors.ts'

test('the museum as built is a valid set of doors', () => {
  const checked = checkDoors(DEFAULT_DOORS)
  assert.ok(checked.ok)
  assert.partialDeepStrictEqual(checked.doors.find((door) => door.id === 'atelier'), {
    room: 'hall', to: 'atelier', toDoor: 'gallery',
  })
  assert.partialDeepStrictEqual(checked.doors.find((door) => door.id === 'hall'), {
    room: 'pond', to: 'hall', toDoor: null,
  })
})

test('a new door comes with its way back, and both go together', () => {
  const added = addPassage(DEFAULT_DOORS, 'atelier', 'pond', 3)
  assert.ok(added.ok)
  const there = added.doors.find((d) => d.room === 'atelier' && d.to === 'pond')!
  const back = added.doors.find((d) => d.id === there.toDoor)!
  assert.equal(back.room, 'pond')
  assert.equal(back.toDoor, there.id)
  // The pond's own gate already stands at its left end, so the way back is placed clear of it.
  assert.ok(Math.abs(back.x - -5.6) >= 1.2)
  assert.deepEqual(removeDoor(added.doors, back.id), [...DEFAULT_DOORS])
})

test('a hall door to the pond uses the pond gate as its way back, adding no door in the pond', () => {
  const added = addPassage(DEFAULT_DOORS, 'hall', 'pond', 3)
  assert.ok(added.ok)
  assert.equal(added.doors.length, DEFAULT_DOORS.length + 1)
  const there = added.doors.find((d) => d.room === 'hall' && d.to === 'pond')!
  assert.equal(there.toDoor, null)
  assert.deepEqual(removeDoor(added.doors, there.id), [...DEFAULT_DOORS])
})

test('doors cannot stand on top of each other, leave their room, or lose their partner', () => {
  assert.equal(editDoor(DEFAULT_DOORS, 'atelier', { x: 2 }).ok, true)
  assert.equal(editDoor(DEFAULT_DOORS, 'atelier', { x: 5000 }).ok, false)
  assert.equal(editDoor(DEFAULT_DOORS, 'gallery', { x: 40 }).ok, false)
  const two = addPassage(DEFAULT_DOORS, 'hall', 'pond', 2)
  assert.ok(two.ok)
  assert.equal(editDoor(two.doors, 'atelier', { x: two.doors.find((d) => d.room === 'hall' && d.to === 'pond')!.x + 0.5 }).ok, false)
  assert.equal(checkDoors(DEFAULT_DOORS.filter((d) => d.id !== 'gallery')).ok, false)
  assert.equal(editDoor(DEFAULT_DOORS, 'atelier', { label: 'x'.repeat(41) }).ok, false)
})

test('a door can have no sign, and only a hall door can stand under a painting', () => {
  const bare = editDoor(DEFAULT_DOORS, 'atelier', { label: '', scale: 0.3, under: true })
  assert.ok(bare.ok)
  const door = bare.doors.find((d) => d.id === 'atelier')!
  assert.equal(door.label, '')
  assert.equal(doorName(door), 'To the fashion area')
  assert.equal(door.under, true)
  const inAtelier = editDoor(DEFAULT_DOORS, 'gallery', { under: true })
  assert.ok(inAtelier.ok && inAtelier.doors.find((d) => d.id === 'gallery')!.under === false)
  assert.equal(editDoor(DEFAULT_DOORS, 'atelier', { scale: 0.2 }).ok, false)
})

test('a door can be made bigger or smaller, and a bigger door needs more room', () => {
  assert.equal(editDoor(DEFAULT_DOORS, 'atelier', { scale: 1.5 }).ok, true)
  assert.equal(editDoor(DEFAULT_DOORS, 'atelier', { scale: 3 }).ok, false)
  const two = addPassage(DEFAULT_DOORS, 'hall', 'pond', -1)
  assert.ok(two.ok)
  const pond = two.doors.find((d) => d.room === 'hall' && d.to === 'pond')!
  // Side by side at size 1, they no longer fit once the first is made much bigger.
  const near = editDoor(two.doors, pond.id, { x: -9.1 + 2.2 })
  assert.ok(near.ok)
  assert.equal(editDoor(near.doors, 'atelier', { scale: 1.6 }).ok, false)
  // Doors saved before sizes existed read as size 1.
  const old = DEFAULT_DOORS.map(({ scale: _scale, ...rest }) => rest)
  const read = checkDoors(old)
  assert.ok(read.ok && read.doors.every((d) => d.scale === 1))
})

test("the pond's gate is part of its scenery and stays put", () => {
  assert.equal(editDoor(DEFAULT_DOORS, 'hall', { x: 0 }).ok, false)
  assert.equal(editDoor(DEFAULT_DOORS, 'hall', { label: 'Home' }).ok, true)
  assert.deepEqual(removeDoor(DEFAULT_DOORS, 'hall'), [...DEFAULT_DOORS])
})

test('a hall door can have a guide, who needs something to say', () => {
  const lines = ['Oh, hello!', 'This little door leads to the pond.']
  const kept = editDoor(DEFAULT_DOORS, 'atelier', { guide: { npc: 'moss', lines } })
  assert.ok(kept.ok)
  assert.deepEqual(kept.doors.find((d) => d.id === 'atelier')!.guide, { npc: 'moss', lines })
  assert.equal(editDoor(DEFAULT_DOORS, 'atelier', { guide: { npc: 'moss', lines: [] } }).ok, false)
  assert.equal(editDoor(DEFAULT_DOORS, 'atelier', { guide: { npc: 'Moss!', lines } }).ok, false)
  assert.equal(editDoor(DEFAULT_DOORS, 'gallery', { guide: { npc: 'moss', lines } }).ok, false)
  // Doors saved before guides existed have none.
  const old = DEFAULT_DOORS.map(({ guide: _guide, ...rest }) => rest)
  const read = checkDoors(old)
  assert.ok(read.ok && read.doors.every((d) => d.guide === null))
})

// The same cases run in Lua: apps/visitor-defold/test/hall_doors_test.lua.
const { plan, annexX, cases } = JSON.parse(
  readFileSync(new URL('../../../../apps/visitor-defold/test/hall-doors-cases.json', import.meta.url), 'utf8'),
) as {
  plan: number[][]
  annexX: number[]
  cases: {
    name: string
    doors: HallDoorRecord[]
    anchors: string[]
    columns: number
    at?: [number, number, number, number][]
    refused?: Record<string, string>
    save?: string
  }[]
}

/** A case's bare hall records as whole stored doors, each partnerless and clear of the others. */
const stored = (doors: HallDoorRecord[]): MuseumDoor[] => [
  DEFAULT_DOORS.find((d) => d.id === 'hall')!,
  ...doors.map((d, i): MuseumDoor => ({ room: 'hall', label: '', style: 'gallery', scale: 1, toDoor: null, under: false, guide: null, ...d, x: i * 5 })),
]

for (const c of cases) {
  test(`hall anchors: ${c.name}`, () => {
    const placed = placeHallDoors(c.doors)
    assert.deepEqual(placed.map((p) => p.door), c.doors)
    assert.deepEqual(placed.map((p) => p.anchor), c.anchors)
    assert.equal(annexColumns(placed), c.columns)
    if (c.at) assert.deepEqual(placed.map((p) => [p.x, p.wall, p.stand.x, p.stand.y]), c.at)

    const raw = stored(c.doors)
    const before = JSON.stringify(raw)
    const read = readDoors(raw)
    assert.ok(read.ok)
    assert.equal(JSON.stringify(raw), before)
    assert.deepEqual(read.doors.map((d) => d.id), raw.map((d) => d.id))
    assert.deepEqual(Object.fromEntries(read.refused.map((r) => [r.id, r.reason])), c.refused ?? {})
    // Setting a bad anchor aside does not move any door.
    assert.deepEqual(anchorDoors(read.doors).filter((d) => d.room === 'hall').map((d) => d.anchorId), c.anchors)

    const check = checkDoors(raw)
    assert.equal(check.ok ? undefined : check.reason, c.save)
    assert.equal(checkDoors(anchorDoors(read.doors)).ok, true)
  })
}

test("the Studio's floor plan is the hall's rooms", () => {
  assert.deepEqual(HALL_PLAN, plan)
  assert.equal(annexX.length, 24)
  annexX.forEach((x, n) => {
    assert.deepEqual(hallPlace(`door-${n}`), { x, wall: 0, stand: { x, y: 0 } })
  })
})

test('only a hall door can name an anchor, and reading sets it aside', () => {
  const raw = DEFAULT_DOORS.map((d) => (d.id === 'gallery' ? { ...d, anchorId: 'door-0' } : d))
  assert.deepEqual(checkDoors(raw), { ok: false, reason: 'bad_anchor' })
  const read = readDoors(raw)
  assert.ok(read.ok)
  assert.deepEqual(read.doors, DEFAULT_DOORS)
  assert.deepEqual(read.refused, [{ id: 'gallery', anchorId: 'door-0', reason: 'bad_anchor' }])
})

test("a stored set today's checks reject is still refused whole", () => {
  assert.deepEqual(readDoors(DEFAULT_DOORS.filter((d) => d.id !== 'gallery')), { ok: false, reason: 'unpaired' })
  assert.deepEqual(readDoors([null]), { ok: false, reason: 'bad_door' })
  assert.deepEqual(readDoors('no'), { ok: false, reason: 'not_a_list' })
})

test('moving a door to an anchor leaves its x alone', () => {
  const moved = editDoor(DEFAULT_DOORS, 'atelier', { anchorId: 'door-4' })
  assert.ok(moved.ok)
  const door = moved.doors.find((d) => d.id === 'atelier')!
  assert.equal(door.anchorId, 'door-4')
  assert.equal(door.x, -9.1)
  assert.deepEqual(editDoor(DEFAULT_DOORS, 'atelier', { anchorId: 'pond' }), { ok: false, reason: 'wrong_anchor' })
})

test('the floor plan always offers a free annex place, up to the most doors there can be', () => {
  const spots = (...anchors: string[]) => planAnchors(anchors.map((anchor) => ({ anchor })))
  assert.deepEqual(spots(), ['atelier', 'pond', 'door-0', 'door-1', 'door-2'])
  assert.equal(spots('door-4').length, 8)
  assert.equal(spots('door-0', 'door-1', 'door-2').length, 8)
  assert.equal(spots(...Array.from({ length: 24 }, (_, n) => `door-${n}`)).length, 26)
})

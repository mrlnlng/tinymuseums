import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULT_DOORS, DOOR_HEIGHT, addPassage } from '@tiny/core/rooms'
import { bootstrapDoors } from './bootstrap-doors.ts'

test('bootstrapDoors keeps one room\'s doors with their size in world units', () => {
  const added = addPassage(DEFAULT_DOORS, 'atelier', 'pond', 3)
  assert.equal(added.ok, true)
  if (!added.ok) return
  const pond = bootstrapDoors(added.doors, 'pond')
  assert.deepEqual(pond.map((d) => d.to).sort(), ['atelier', 'hall'])
  const back = pond.find((d) => d.to === 'atelier')!
  assert.equal(back.style, 'gallery')
  assert.equal(back.height, DOOR_HEIGHT * back.scale)
  assert.ok(back.width > 0)
  assert.deepEqual(bootstrapDoors(DEFAULT_DOORS, 'hall').map((d) => d.id), ['atelier'])
})

test('bootstrapDoors carries each door\'s sign and guide, so the player needs no /museum page for them', () => {
  const guided = DEFAULT_DOORS.map((door, i) => (i === 0 ? { ...door, label: 'The Atelier', guide: { npc: 'moss', lines: ['Hello'] } } : door))
  const [atelier] = bootstrapDoors(guided, 'hall')
  assert.equal(atelier.label, 'The Atelier')
  assert.deepEqual(atelier.guide, { npc: 'moss', lines: ['Hello'] })
  // A door with no sign still says so (an empty label), and a door with no guide carries none.
  const plain = bootstrapDoors(DEFAULT_DOORS.map((door) => ({ ...door, label: '', guide: null })), 'hall')
  assert.equal(plain[0].label, '')
  assert.equal('guide' in plain[0], false)
})

test('bootstrapDoors carries the wall place chosen in the Studio, and leaves it off an old door', () => {
  const [placed, ...rest] = bootstrapDoors(DEFAULT_DOORS.map((door) => ({ ...door, anchorId: 'door-0' })), 'hall')
  assert.equal(placed.anchorId, 'door-0')
  assert.equal(rest.length, 0)
  assert.equal('anchorId' in bootstrapDoors(DEFAULT_DOORS, 'hall')[0], false)
})

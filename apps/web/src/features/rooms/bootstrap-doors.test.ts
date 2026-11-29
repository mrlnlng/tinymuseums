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

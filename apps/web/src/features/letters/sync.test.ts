import assert from 'node:assert/strict'
import { test } from 'node:test'
import { letters } from '@tiny/core/slots'
import { fromSlot, toSlot } from './sync.ts'

test('a member\'s local letters become a slot doc the server accepts, and come back the same', () => {
  const local = {
    version: 1 as const,
    delivered: [1, 0],
    opened: [0],
    completed: [0],
    counters: { 'room-clean': 1, 'view-artwork': 2 },
    seen: { 'view-artwork': ['b2', 'a1', 'a1'] },
  }
  const doc = toSlot(local)
  assert.notEqual(letters.parse(doc), null)
  assert.deepEqual(doc.delivered, [0, 1])
  assert.deepEqual(doc.seen['view-artwork'], ['b2', 'a1'])
  const back = fromSlot(letters.merge(letters.empty(), doc))
  assert.deepEqual(back.delivered, [0, 1])
  assert.deepEqual(back.counters, { 'room-clean': 1, 'view-artwork': 2 })
  assert.deepEqual(back.seen, { 'view-artwork': ['a1', 'b2'] })
})

test('the upload is idempotent: merging the same local progress twice changes nothing', () => {
  const local = { version: 1 as const, delivered: [0, 1], opened: [0, 1], completed: [0], counters: { 'room-clean': 1 }, seen: {} }
  const once = letters.merge(letters.empty(), toSlot(local))
  assert.deepEqual(letters.merge(once, toSlot(local)), once)
})

test('letters this build does not know stay in the slot but are not shown', () => {
  const doc = { ...letters.empty(), delivered: [0, 200] }
  assert.deepEqual(fromSlot(doc).delivered, [0])
})

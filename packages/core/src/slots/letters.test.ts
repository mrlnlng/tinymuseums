import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SEEN_CAP, letters } from './letters.ts'
import { docBytes } from './define.ts'

const doc = (d: Partial<ReturnType<typeof letters.empty>>) => ({ ...letters.empty(), ...d })

test('a letter opened or completed on any device stays so, and counters keep the higher value', () => {
  const phone = doc({ delivered: [0, 1], opened: [0, 1], completed: [0], counters: { 'room-clean': 1, 'view-artwork': 3 } })
  const laptop = doc({ delivered: [0, 2, 1], opened: [0], completed: [0, 1], counters: { 'view-artwork': 1, 'change-outfit': 1 } })
  assert.deepEqual(letters.merge(phone, laptop), {
    delivered: [0, 1, 2], opened: [0, 1], completed: [0, 1],
    counters: { 'change-outfit': 1, 'room-clean': 1, 'view-artwork': 3 }, seen: {},
  })
})

test('repeating an upload changes nothing', () => {
  for (const sample of letters.samples) {
    const once = letters.merge(letters.empty(), sample)
    assert.deepEqual(letters.merge(once, sample), once)
  }
})

test('seen details are a sorted union, capped so the slot stays small', () => {
  const many = (prefix: string) => Array.from({ length: SEEN_CAP }, (_, i) => `${prefix}${String(i).padStart(2, '0')}`)
  const merged = letters.merge(doc({ seen: { 'view-artwork': many('a') } }), doc({ seen: { 'view-artwork': many('b') } }))
  assert.equal(merged.seen['view-artwork'].length, SEEN_CAP)
  assert.deepEqual(merged.seen['view-artwork'], many('a'))
  assert.notEqual(letters.parse(merged), null)
})

test('parse refuses what the slot cannot hold', () => {
  assert.notEqual(letters.parse(letters.empty()), null)
  assert.equal(letters.parse({ ...letters.empty(), extra: 1 }), null)
  assert.equal(letters.parse(doc({ delivered: [0, 0] })), null)
  assert.equal(letters.parse(doc({ delivered: [-1] })), null)
  assert.equal(letters.parse(doc({ opened: [1.5] })), null)
  assert.equal(letters.parse(doc({ counters: { 'Bad Kind': 1 } })), null)
  assert.equal(letters.parse(doc({ counters: { 'room-clean': -1 } })), null)
  assert.equal(letters.parse(doc({ seen: { 'view-artwork': ['a', 'a'] } })), null)
  assert.equal(letters.parse(doc({ seen: { 'view-artwork': ['x'.repeat(49)] } })), null)
})

test('the largest doc parse accepts fits the slot after merging', () => {
  const big = doc({
    delivered: Array.from({ length: 64 }, (_, i) => i * 3),
    opened: Array.from({ length: 64 }, (_, i) => i * 3 + 1),
    completed: Array.from({ length: 64 }, (_, i) => i * 3 + 2),
    counters: Object.fromEntries(Array.from({ length: 16 }, (_, i) => [`kind-${'abcdefghijklmnop'[i]}`, 1_000_000])),
    seen: Object.fromEntries(Array.from({ length: 4 }, (_, i) => [`kind-${'abcd'[i]}`, Array.from({ length: SEEN_CAP }, (_, j) => `${'x'.repeat(46)}${String(j).padStart(2, '0')}`)])),
  })
  assert.notEqual(letters.parse(big), null)
  assert.ok(docBytes(letters.merge(big, big)) <= letters.maxBytes, `${docBytes(big)} bytes`)
})

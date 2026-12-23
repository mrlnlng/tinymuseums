import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ADVENT_COUNT, advent, hungTreats, type AdventSlot } from './advent.ts'
import { docBytes } from './define.ts'

const doc = (over: Partial<AdventSlot> = {}): AdventSlot => ({ started: 5, found: [1], hung: {}, ...over })

test('two devices keep the first start, every find and the latest place', () => {
  const a = doc({ started: 9, found: [2], hung: { '2': { v: { x: 1, y: 2 }, at: 10 } } })
  const b = doc({ started: 7, found: [1, 2], hung: { '2': { v: { x: 3, y: 4 }, at: 11 } } })
  assert.deepEqual(advent.merge(a, b), { started: 7, found: [1, 2], hung: { '2': { v: { x: 3, y: 4 }, at: 11 } } })
  assert.equal(advent.merge(advent.empty(), a).started, 9)
})

test('a treat taken down stays down against an older place', () => {
  const up = doc({ hung: { '1': { v: { x: 1, y: 2 }, at: 10 } } })
  const down = doc({ hung: { '1': { v: null, at: 11 } } })
  assert.equal(advent.merge(up, down).hung['1'].v, null)
  assert.equal(advent.merge(down, up).hung['1'].v, null)
})

test('parse refuses anything out of shape', () => {
  const at = (v: unknown, key = '1') => ({ started: 1, found: [1], hung: { [key]: v } })
  const bad: unknown[] = [
    null, [], {}, { started: 1, found: [] }, { ...doc(), extra: 1 }, { ...doc(), started: -1 }, { ...doc(), started: 1.5 },
    { ...doc(), found: [0] }, { ...doc(), found: [ADVENT_COUNT + 1] }, { ...doc(), found: [1, 1] }, { ...doc(), hung: [] },
    at({ v: null, at: 1 }, '01'), at({ v: null, at: 1 }, '23'), at({ v: null, at: 1 }, 'x'), at({ v: null }), at({ v: { x: 1 }, at: 1 }),
    at({ v: { x: 1, y: 1001 }, at: 1 }), at({ v: { x: 1, y: 0.5 }, at: 1 }), at({ v: { x: 1, y: 1, z: 1 }, at: 1 }),
    JSON.parse('{"started":1,"found":[1],"hung":{"__proto__":{"v":null,"at":1}}}'),
  ]
  for (const raw of bad) assert.equal(advent.parse(raw), null, JSON.stringify(raw))
})

test('parse puts keys and finds in one order', () => {
  const parsed = advent.parse({ hung: { '1': { at: 1, v: { y: 2, x: 1 } } }, found: [3, 1], started: 4 })
  assert.equal(JSON.stringify(parsed), '{"started":4,"found":[1,3],"hung":{"1":{"v":{"x":1,"y":2},"at":1}}}')
})

test('a full tree fits', () => {
  const hung: AdventSlot['hung'] = {}
  const found: number[] = []
  for (let n = 1; n <= ADVENT_COUNT; n++) {
    found.push(n)
    hung[n] = { v: { x: 1000, y: 1000 }, at: Number.MAX_SAFE_INTEGER }
  }
  const full = { started: Number.MAX_SAFE_INTEGER, found, hung }
  assert.notEqual(advent.parse(full), null)
  assert.ok(docBytes(full) <= advent.maxBytes)
})

test('hungTreats lists what hangs, oldest first, without treats taken down', () => {
  const doc = advent.parse({ started: 1, found: [1, 2, 3], hung: {
    '1': { v: { x: 5, y: 6 }, at: 30 }, '2': { v: null, at: 40 }, '3': { v: { x: 7, y: 8 }, at: 20 },
  } })
  assert.deepEqual(hungTreats(doc!), [{ day: 3, x: 7, y: 8 }, { day: 1, x: 5, y: 6 }])
})

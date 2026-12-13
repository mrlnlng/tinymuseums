import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MAX_SEEN_IDS, parseSeenIds } from './body.ts'

const ID = '3f1c2b9e-8a4d-4c1e-9b7a-0d2e5f6a7b8c'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

test('parseSeenIds takes up to the cap of uuids, without repeats', () => {
  assert.deepEqual(parseSeenIds({ ids: [] }), { ids: [] })
  assert.deepEqual(parseSeenIds({ ids: [ID, ID] }), { ids: [ID] })
  const full = Array.from({ length: MAX_SEEN_IDS }, (_, n) => id(n))
  assert.deepEqual(parseSeenIds({ ids: full }), { ids: full })
})

test('parseSeenIds refuses a long list, a non-uuid or a bad body', () => {
  const over = Array.from({ length: MAX_SEEN_IDS + 1 }, (_, n) => id(n))
  for (const body of [null, [], 'x', {}, { ids: ID }, { ids: over }, { ids: [ID, 'junk'] }, { ids: [ID, 7] }, { ids: [null] }]) {
    assert.deepEqual(parseSeenIds(body), { error: 'invalid' }, JSON.stringify(body))
  }
})

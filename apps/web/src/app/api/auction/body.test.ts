import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isUuid, parseListLot } from './body.ts'

const ID = '3f1c2b9e-8a4d-4c1e-9b7a-0d2e5f6a7b8c'

test('parseListLot takes a painting uuid and a reserve preset', () => {
  for (const reserve of ['none', 'fair', 'firm', 'proud'] as const) {
    assert.deepEqual(parseListLot({ paintingId: ID, reserve }), { paintingId: ID, reserve })
  }
  assert.deepEqual(parseListLot({ paintingId: ID, reserve: 'fair', extra: 1 }), { paintingId: ID, reserve: 'fair' })
})

test('parseListLot refuses anything else', () => {
  for (const body of [
    null,
    [],
    'x',
    {},
    { paintingId: ID },
    { reserve: 'none' },
    { paintingId: 'not-a-uuid', reserve: 'none' },
    { paintingId: ID, reserve: 'greedy' },
    { paintingId: ID, reserve: 'toString' },
    { paintingId: ID, reserve: 0 },
    { paintingId: 42, reserve: 'none' },
  ]) {
    assert.deepEqual(parseListLot(body), { error: 'invalid' }, JSON.stringify(body))
  }
})

test('isUuid accepts only canonical uuids', () => {
  assert.equal(isUuid(ID), true)
  assert.equal(isUuid(ID.toUpperCase()), true)
  for (const value of ['', `${ID}x`, ID.replaceAll('-', ''), null, 1, undefined]) assert.equal(isUuid(value), false)
})

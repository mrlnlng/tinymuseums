import assert from 'node:assert/strict'
import { test } from 'node:test'
import { odysseyRunOf } from './odyssey-board.ts'

test('odysseyRunOf takes runs the game can produce and nothing else', () => {
  assert.deepEqual(odysseyRunOf({ points: 1240, seconds: 64 }), { points: 1240, seconds: 64 })
  assert.deepEqual(odysseyRunOf({ points: 150, seconds: 1, extra: true }), { points: 150, seconds: 1 })
  for (const bad of [null, 'x', {}, { points: 10 }, { points: '10', seconds: 5 }, { points: 1.5, seconds: 5 },
    { points: 0, seconds: 5 }, { points: 10, seconds: 0 }, { points: 10, seconds: 7201 }, { points: 999999, seconds: 30 }]) {
    assert.equal(odysseyRunOf(bad), null)
  }
})

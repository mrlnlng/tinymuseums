import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isBoardGame, isScoredGame, minigameRunOf } from './minigame-boards.ts'

test('minigameRunOf takes streaks the games can produce and nothing else', () => {
  assert.equal(minigameRunOf('colorrecall', { points: 12, seconds: 31 }), 12)
  assert.equal(minigameRunOf('colorrecall', { points: 1, seconds: 1, extra: true }), 1)
  assert.equal(minigameRunOf('sketch', { points: 6, seconds: 40 }), 6)
  for (const bad of [null, 'x', {}, { points: 3 }, { points: '3', seconds: 9 }, { points: 1.5, seconds: 9 }, { points: 0, seconds: 9 },
    { points: 3, seconds: -1 }, { points: 1001, seconds: 80_000 }, { points: 3, seconds: 90_000 }]) {
    assert.equal(minigameRunOf('colorrecall', bad), null)
    assert.equal(minigameRunOf('sketch', bad), null)
  }
  assert.equal(minigameRunOf('colorrecall', { points: 40, seconds: 30 }), null)
  assert.equal(minigameRunOf('sketch', { points: 100, seconds: 30 }), null)
})

test('only the computer’s games take a score from the page', () => {
  assert.ok(isBoardGame('rps') && isBoardGame('sketch') && !isBoardGame('pond') && !isBoardGame(undefined))
  assert.ok(isScoredGame('colorrecall') && !isScoredGame('rps') && !isScoredGame('odyssey'))
})

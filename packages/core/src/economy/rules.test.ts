import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  GAME_RUN_CAP,
  GAME_SCORE_SANITY,
  GAMES,
  SECRET_FEATURES,
  stampCostForPearls,
  stampsForPearls,
  validateClaim,
} from './rules.ts'

const now = new Date('2026-11-01T12:00:00Z')
const at = (request: unknown) => validateClaim(request, now)

test('the welcome purse is a fixed once-ever claim', () => {
  assert.deepEqual(at({ source: 'welcome' }), {
    source: 'welcome',
    claimKey: 'welcome',
    day: null,
    requested: 1000,
    dailyCap: null,
  })
})

test('the hidden coin is one 10-coin claim per local day', () => {
  assert.deepEqual(at({ source: 'coin', tzOffsetMinutes: 0 }), {
    source: 'coin',
    claimKey: 'coin:2026-11-01',
    day: '2026-11-01',
    requested: 10,
    dailyCap: 10,
  })
  assert.equal(at({ source: 'coin', tzOffsetMinutes: 840 })?.day, '2026-11-02')
  assert.equal(at({ source: 'coin', tzOffset: 840 })?.day, '2026-11-02')
})

test('every allowed secret pays 10 once, keyed by its feature', () => {
  for (const feature of SECRET_FEATURES) {
    assert.deepEqual(at({ source: 'secret', feature }), {
      source: 'secret',
      claimKey: `secret:${feature}`,
      day: null,
      requested: 10,
      dailyCap: null,
    })
  }
})

test('secrets outside the allow-list are invalid', () => {
  for (const feature of ['', 'unknown', 'statue ', 'STATUE', null, 7]) {
    assert.equal(at({ source: 'secret', feature }), null)
  }
})

test('a painting pays 5 once per piece id', () => {
  assert.deepEqual(at({ source: 'art', pieceId: 'piece-123' }), {
    source: 'art',
    claimKey: 'art:piece-123',
    day: null,
    requested: 5,
    dailyCap: null,
  })
  for (const pieceId of ['', null, 7, 'x'.repeat(101)]) {
    assert.equal(at({ source: 'art', pieceId }), null)
  }
})

test('games pay one per score point, keyed by day and run, with no daily cap', () => {
  for (const game of GAMES) {
    assert.deepEqual(at({ source: 'game', game, runId: 'run-12345678', score: 17, tzOffsetMinutes: 0 }), {
      source: 'game',
      claimKey: 'game:2026-11-01:run-12345678',
      day: '2026-11-01',
      requested: 17,
      dailyCap: null,
    })
  }
  assert.equal(at({ source: 'game', game: 'colorrecall', runId: 'run-12345678', score: 0 })?.requested, 0)
})

test('a run pays its score up to the cap for one run, with no cap for the day', () => {
  const run = (score: number) => at({ source: 'game', game: 'odyssey', runId: 'run-12345678', score })
  assert.equal(run(GAME_RUN_CAP)?.requested, GAME_RUN_CAP)
  assert.equal(run(GAME_RUN_CAP + 40)?.requested, GAME_RUN_CAP)
  assert.equal(run(GAME_SCORE_SANITY)?.requested, GAME_RUN_CAP)
  assert.equal(run(340)?.dailyCap, null)
})

test('games reject unknown games, bad run ids and impossible scores', () => {
  const base = { source: 'game', game: 'colorrecall', runId: 'run-12345678', score: 5 }
  for (const game of ['colorgame', 'sketchguess', '', null]) {
    assert.equal(at({ ...base, game }), null)
  }
  for (const runId of ['short', 'x'.repeat(41), 'has space', 'has$dollar', '', null]) {
    assert.equal(at({ ...base, runId }), null)
  }
  for (const score of [-1, GAME_SCORE_SANITY + 1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '5', null]) {
    assert.equal(at({ ...base, score }), null)
  }
})

test('a guest note pays 5 once per local day', () => {
  assert.deepEqual(at({ source: 'note', tzOffsetMinutes: -480 }), {
    source: 'note',
    claimKey: 'note:2026-11-01',
    day: '2026-11-01',
    requested: 5,
    dailyCap: 5,
  })
})

test('sweeping pays 5 once per local day, from the server only', () => {
  assert.deepEqual(at({ source: 'sweep', tzOffsetMinutes: 0 }), {
    source: 'sweep',
    claimKey: 'sweep:2026-11-01',
    day: '2026-11-01',
    requested: 5,
    dailyCap: 5,
  })
  assert.equal(at({ source: 'sweep', tzOffsetMinutes: 840 })?.day, '2026-11-02')
})

test('malformed requests and unknown sources are invalid', () => {
  for (const request of [null, undefined, [], 'welcome', 7, {}, { source: 'bogus' }, { source: 7 }]) {
    assert.equal(at(request), null)
  }
})

test('ten pond pearls become one stamp: rewards floor with a minimum of one, prices ceil', () => {
  assert.equal(stampsForPearls(0), 1)
  assert.equal(stampsForPearls(9), 1)
  assert.equal(stampsForPearls(10), 1)
  assert.equal(stampsForPearls(19), 1)
  assert.equal(stampsForPearls(20), 2)
  assert.equal(stampsForPearls(100), 10)
  assert.equal(stampCostForPearls(0), 0)
  assert.equal(stampCostForPearls(1), 1)
  assert.equal(stampCostForPearls(10), 1)
  assert.equal(stampCostForPearls(11), 2)
  assert.equal(stampCostForPearls(100), 10)
})

test('pond sources are server-internal and cannot be claimed by a client', () => {
  for (const source of ['pondCatch', 'pondTreasure', 'pondBounty', 'pondSpecial', 'pondJunk']) {
    assert.equal(at({ source }), null, source)
    assert.equal(at({ source, amount: 10, claimKey: 'x', day: '2026-11-01' }), null, source)
  }
})

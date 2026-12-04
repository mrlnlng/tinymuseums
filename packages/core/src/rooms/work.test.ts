import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ITEMS } from '../economy/catalog.ts'
import type { Placement } from './placements.ts'
import { THEMES } from './themes.ts'
import {
  CLEANABLE_MESSES,
  CLOSET_MESSES,
  DUST_INTERVAL_MS,
  DUST_MAX,
  buildSecondsFor,
  cleanItemId,
  cleanupFor,
  dustSpotsFor,
  grownDustCount,
  isFreeMess,
  isRepair,
  isSweepId,
  legacyDust,
  sweptPlacements,
  withoutFreeMesses,
} from './work.ts'

test('only the big starting damage is paid for; everyday junk is free', () => {
  let total = 0
  for (const mess of CLEANABLE_MESSES) {
    const item = ITEMS[cleanItemId(mess.id)]
    assert.equal(item?.kind, 'clean')
    assert.equal(item?.price, cleanupFor(mess.ref).price)
    total += item.price
  }
  assert.equal(total, 130)
  for (const ref of ['cobweb', 'dust', 'old-canvases', 'old-paint']) {
    assert.equal(isFreeMess(ref), true, ref)
    assert.equal(cleanupFor(ref).price, 0, ref)
    assert.equal(ITEMS[`clean:${ref}`], undefined, ref)
  }
  assert.equal(CLEANABLE_MESSES.length, 5)
  assert.equal(CLOSET_MESSES.length, 7)
})

test('damage is repaired; dust, cobwebs and loose junk are swept', () => {
  assert.ok(isRepair('stain') && isRepair('boards') && isRepair('floor-wear'))
  assert.ok(!isRepair('cobweb') && !isRepair('dust') && !isRepair('old-canvases'))
  for (const ref of Object.keys(THEMES.cozy.messes ?? {})) {
    assert.ok(cleanupFor(ref).seconds >= 3, ref)
    assert.equal(isFreeMess(ref), !isRepair(ref), ref)
  }
  assert.ok(cleanupFor('wall-wear').seconds >= cleanupFor('dust').seconds)
})

test('building takes 2 to 8 seconds, longer for bigger things', () => {
  for (const ref of Object.keys(THEMES.cozy.props)) {
    const seconds = buildSecondsFor(ref)
    assert.ok(seconds >= 2 && seconds <= 8, ref)
  }
  assert.ok(buildSecondsFor('armchair') > buildSecondsFor('mug'))
})

const HOUR = 60 * 60 * 1000
const now = new Date('2026-12-04T12:00:00Z')

test('nothing grows in the first hour away; one spot grows each hour, capped at six', () => {
  assert.equal(grownDustCount(now, now), 0)
  assert.equal(grownDustCount(new Date(now.getTime() - HOUR + 1000), now), 0)
  assert.equal(grownDustCount(new Date(now.getTime() - HOUR), now), 1)
  assert.equal(grownDustCount(new Date(now.getTime() - 3 * HOUR), now), 3)
  assert.equal(grownDustCount(new Date(now.getTime() - 30 * HOUR), now), DUST_MAX)
  assert.equal(DUST_INTERVAL_MS, HOUR)
})

test('the same room and sweep make the same spots, in bounds and never a placement', () => {
  const last = new Date(now.getTime() - 4 * HOUR)
  const first = dustSpotsFor('r-broom01', [], last, now, 12)
  const again = dustSpotsFor('r-broom01', [], last, now, 12)
  assert.deepEqual(first, again)
  assert.equal(first.length, 4)
  for (const spot of first) {
    assert.ok(['dust', 'cobweb'].includes(spot.ref))
    assert.ok(spot.x > 0 && spot.x < 12, spot.id)
    assert.ok(spot.zone === 'floor' || (spot.y !== undefined && spot.y > 0))
    assert.match(spot.id, /^dust-\d+$/)
  }
  const later = dustSpotsFor('r-broom01', [], last, new Date(now.getTime() + HOUR), 12)
  assert.deepEqual(later.slice(0, 4), first)
})

test('an old saved room shows its everyday junk as free dust until it is swept', () => {
  const saved: Placement[] = [
    { id: 'mess-stain', kind: 'mess', ref: 'stain', zone: 'wall', x: 4, y: 2 },
    { id: 'mess-cobweb-door', kind: 'mess', ref: 'cobweb', zone: 'wall', x: 0.6, y: 2.85 },
    { id: 'mess-dust', kind: 'mess', ref: 'dust', zone: 'floor', x: 6.4 },
    { id: 'mess-canvases', kind: 'mess', ref: 'old-canvases', zone: 'floor', x: 9.6 },
  ]
  const legacy = legacyDust(saved, 12)
  assert.deepEqual(legacy.map((spot) => spot.id), ['legacy-mess-cobweb-door', 'legacy-mess-dust', 'legacy-mess-canvases'])
  assert.equal(legacy[0].y, 2.85)

  const spots = dustSpotsFor('r-old', saved, now, new Date(now.getTime() + 10 * HOUR), 12)
  assert.equal(spots.length, DUST_MAX)
  assert.equal(spots.filter((spot) => spot.id.startsWith('legacy-')).length, 3)
  assert.deepEqual(withoutFreeMesses(saved), [saved[0]])

  const swept = new Set(['legacy-mess-cobweb-door', 'legacy-mess-dust', 'legacy-mess-canvases'])
  assert.deepEqual(sweptPlacements(saved, swept), [saved[0]])
  assert.equal(sweptPlacements(saved, new Set(['dust-1'])).length, 4)
  assert.equal(isSweepId('dust-1') && isSweepId('legacy-mess-dust') && !isSweepId('mess-stain'), true)
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { orderedPaintings, parsePlacements, validatePlacements, type Placement } from './placements.ts'
import { THEMES } from './themes.ts'

function placement(overrides: Partial<Placement> = {}): Placement {
  return { id: 'pl-1', kind: 'prop', ref: 'carpet', zone: 'floor', x: 7, ...overrides }
}

const ownsAll = { ownsProp: () => true, hasPainting: () => true, ownsFinish: () => true }
const ownsNone = { ownsProp: () => false, hasPainting: () => false, ownsFinish: () => false }

test('parsePlacements accepts valid entries and drops unknown fields', () => {
  const parsed = parsePlacements([
    { id: 'pl-1', kind: 'prop', ref: 'carpet', zone: 'floor', x: 2.5, extra: true },
    { id: 'pl-2', kind: 'game', ref: 'pond', zone: 'floor', x: 4 },
  ])
  assert.deepEqual(parsed, [
    { id: 'pl-1', kind: 'prop', ref: 'carpet', zone: 'floor', x: 2.5 },
    { id: 'pl-2', kind: 'game', ref: 'pond', zone: 'floor', x: 4 },
  ])
})

test('parsePlacements rejects bad containers, entries, ids, refs and coordinates', () => {
  const good = placement()
  const bad: unknown[] = [
    null,
    {},
    'nope',
    [null],
    [{ ...good, id: 'abc' }],
    [{ ...good, id: 'x'.repeat(41) }],
    [{ ...good, id: 'bad id' }],
    [{ ...good, kind: 'statue' }],
    [{ ...good, ref: 7 }],
    [{ ...good, ref: 'x'.repeat(81) }],
    [{ ...good, zone: '' }],
    [{ ...good, x: Number.NaN }],
    [{ ...good, x: Number.POSITIVE_INFINITY }],
    [{ ...good, x: '7' }],
    [good, { ...good, id: good.id }],
  ]
  for (const raw of bad) assert.equal(parsePlacements(raw), null, JSON.stringify(raw))
})

test('parsePlacements accepts empty arrays', () => {
  assert.deepEqual(parsePlacements([]), [])
})

test('a placement count above the theme limit is rejected', () => {
  const theme = { ...THEMES.hall, maxPlacements: 1 }
  const placements = [
    placement({ id: 'pl-1', kind: 'painting', ref: 'piece-1', zone: 'wall', x: 10 }),
    placement({ id: 'pl-2', kind: 'painting', ref: 'piece-2', zone: 'wall', x: 20 }),
  ]
  assert.deepEqual(validatePlacements(theme, placements, ownsAll), { ok: false, reason: 'too_many' })
})

test('the zone must exist and accept the placement kind', () => {
  assert.deepEqual(validatePlacements(THEMES.cozy, [placement({ zone: 'sky' })], ownsAll), {
    ok: false,
    reason: 'unknown_zone',
    id: 'pl-1',
  })
  assert.deepEqual(
    validatePlacements(
      THEMES.cozy,
      [placement({ kind: 'painting', ref: 'piece-1', zone: 'wall', x: 7 })],
      ownsAll,
    ),
    { ok: false, reason: 'zone_rejects_kind', id: 'pl-1' },
  )
})

test('a prop must be known, in one of its zones, and fully inside the zone', () => {
  const theme = THEMES.cozy
  assert.deepEqual(validatePlacements(theme, [placement({ ref: 'throne' })], ownsAll), {
    ok: false,
    reason: 'unknown_prop',
    id: 'pl-1',
  })
  assert.deepEqual(validatePlacements(theme, [placement({ ref: 'shelf' })], ownsAll), {
    ok: false,
    reason: 'wrong_zone',
    id: 'pl-1',
  })
  assert.deepEqual(validatePlacements(theme, [placement({ x: 1.49 })], ownsAll), {
    ok: false,
    reason: 'out_of_bounds',
    id: 'pl-1',
  })
  assert.deepEqual(validatePlacements(theme, [placement({ x: 19.5 })], ownsAll), {
    ok: false,
    reason: 'out_of_bounds',
    id: 'pl-1',
  })
  assert.deepEqual(validatePlacements(theme, [placement({ x: 1.5 })], ownsAll), { ok: true })
  assert.deepEqual(validatePlacements(theme, [placement({ x: 3.1 })], ownsAll), { ok: true })
  assert.deepEqual(validatePlacements(theme, [placement({ x: 18.4 })], ownsAll), { ok: true })
})

test('a prop flush against a zone edge passes despite floating-point noise', () => {
  const theme = THEMES.cozy
  assert.deepEqual(validatePlacements(theme, [placement({ x: 1.4999999999999998 })], ownsAll), { ok: true })
  assert.deepEqual(validatePlacements(theme, [placement({ x: 1.49 })], ownsAll), {
    ok: false,
    reason: 'out_of_bounds',
    id: 'pl-1',
  })
})

test('one owned prop can stand in only one spot', () => {
  const pillow = placement({ ref: 'pillow-red', x: 5 })
  assert.deepEqual(validatePlacements(THEMES.cozy, [pillow, { ...pillow, id: 'pl-2', x: 7 }], ownsAll), {
    ok: false,
    reason: 'duplicate_prop',
    id: 'pl-2',
  })
})

test('two copies of a prop can stand in two spots, not three', () => {
  const two = { ...ownsAll, propCopies: () => 2 }
  const pillow = placement({ ref: 'pillow-red', x: 5 })
  const pair = [pillow, { ...pillow, id: 'pl-2', x: 7 }]
  assert.deepEqual(validatePlacements(THEMES.cozy, pair, two), { ok: true })
  assert.deepEqual(validatePlacements(THEMES.cozy, [...pair, { ...pillow, id: 'pl-3', x: 9 }], two), {
    ok: false, reason: 'duplicate_prop', id: 'pl-3',
  })
})

test('a prop must be owned', () => {
  assert.deepEqual(validatePlacements(THEMES.cozy, [placement()], ownsNone), {
    ok: false,
    reason: 'not_owned',
    id: 'pl-1',
  })
})

test('a painting must be owned and placed only once', () => {
  const theme = THEMES.hall
  const painting = placement({ kind: 'painting', ref: 'piece-1', zone: 'wall', x: 10 })
  assert.deepEqual(validatePlacements(theme, [painting], ownsNone), {
    ok: false,
    reason: 'unknown_painting',
    id: 'pl-1',
  })
  assert.deepEqual(
    validatePlacements(theme, [painting, { ...painting, id: 'pl-2', x: 20 }], ownsAll),
    { ok: false, reason: 'duplicate_painting', id: 'pl-2' },
  )
})

test('games must be one of the known ids', () => {
  const theme = {
    ...THEMES.hall,
    zones: {
      wall: { ...THEMES.hall.zones.wall, accepts: ['game' as const] },
    },
  }
  const game = (ref: string) => placement({ kind: 'game', ref, zone: 'wall', x: 10 })
  for (const ref of ['sketch', 'color', 'pond']) {
    assert.deepEqual(validatePlacements(theme, [game(ref)], ownsAll), { ok: true })
  }
  assert.deepEqual(validatePlacements(theme, [game('chess')], ownsAll), {
    ok: false,
    reason: 'unknown_game',
    id: 'pl-1',
  })
})

test('a mixed valid arrangement passes', () => {
  const cozy = THEMES.cozy
  const placements = [
    placement({ id: 'pl-shelf', ref: 'shelf', zone: 'wall', x: 4 }),
    placement({ id: 'pl-carpet', ref: 'carpet', zone: 'floor', x: 6.5 }),
    placement({ id: 'pl-cat', ref: 'cat', zone: 'floor', x: 9 }),
  ]
  assert.deepEqual(validatePlacements(cozy, placements, ownsAll), { ok: true })
})

test('orderedPaintings sorts by x then id and leaves other kinds out', () => {
  const paintings = [
    placement({ id: 'pl-b', kind: 'painting', ref: 'piece-b', zone: 'wall', x: 20 }),
    placement({ id: 'pl-a', kind: 'painting', ref: 'piece-a', zone: 'wall', x: 10 }),
    placement({ id: 'pl-c', kind: 'painting', ref: 'piece-c', zone: 'wall', x: 20 }),
    placement({ id: 'pl-d', kind: 'prop', ref: 'carpet', zone: 'floor', x: 0 }),
  ]
  assert.deepEqual(orderedPaintings(paintings), ['piece-a', 'piece-b', 'piece-c'])
})

test('a placement may be flipped, and only by a boolean', () => {
  const base = { id: 'flip-1', kind: 'prop', ref: 'mirror', zone: 'wall', x: 4 }
  assert.deepEqual(parsePlacements([{ ...base, flip: true }]), [{ ...base, flip: true }])
  assert.deepEqual(parsePlacements([{ ...base, flip: false }]), [base])
  assert.equal(parsePlacements([{ ...base, flip: 'yes' }]), null)
})

test('parsePlacements keeps d, size, s and o without changing old entries', () => {
  const old = { id: 'old-1', kind: 'prop', ref: 'carpet', zone: 'floor', x: 3.5, flip: true }
  assert.deepEqual(parsePlacements([old]), [old])

  const base = { id: 'v2-1', kind: 'prop', ref: 'cat', zone: 'floor', x: 5 }
  assert.deepEqual(parsePlacements([{ ...base, d: 0.3, size: 1.25, extra: true }]), [
    { ...base, d: 0.3, size: 1.25 },
  ])
  // 1 is the default step and is left out; d = 0 is a real value.
  assert.deepEqual(parsePlacements([{ ...base, size: 1, d: 0 }]), [{ ...base, d: 0 }])

  const rider = { id: 'v2-rider', kind: 'prop', ref: 'mug', zone: 'top', x: 4, on: 'table-1', s: 0, o: 0.25 }
  assert.deepEqual(parsePlacements([rider]), [rider])
})

test('parsePlacements rejects malformed d, size, s and o', () => {
  const base = { id: 'v2-1', kind: 'prop', ref: 'cat', zone: 'floor', x: 5 }
  const bad: unknown[] = [
    [{ ...base, d: Number.NaN }],
    [{ ...base, d: Number.POSITIVE_INFINITY }],
    [{ ...base, d: '0.3' }],
    [{ ...base, size: 2 }],
    [{ ...base, size: 0.5 }],
    [{ ...base, size: '1.25' }],
    [{ ...base, s: -1 }],
    [{ ...base, s: 1.5 }],
    [{ ...base, s: '0' }],
    [{ ...base, o: -0.1 }],
    [{ ...base, o: 1.1 }],
    [{ ...base, o: Number.NaN }],
    [{ ...base, o: '0.5' }],
  ]
  for (const raw of bad) assert.equal(parsePlacements(raw), null, JSON.stringify(raw))
})

test('v2 field ranges are validated', () => {
  const cat = placement({ id: 'pl-cat', ref: 'cat', x: 5, d: 0.3 })
  assert.deepEqual(validatePlacements(THEMES.cozy, [{ ...cat, d: 1.1 }], ownsAll), { ok: true })
  assert.deepEqual(validatePlacements(THEMES.cozy, [{ ...cat, d: 1.11 }], ownsAll), {
    ok: false,
    reason: 'out_of_bounds',
    id: 'pl-cat',
  })
  assert.deepEqual(validatePlacements(THEMES.cozy, [{ ...cat, d: -0.01 }], ownsAll), {
    ok: false,
    reason: 'out_of_bounds',
    id: 'pl-cat',
  })
  assert.deepEqual(validatePlacements(THEMES.cozy, [{ ...cat, d: Number.NaN }], ownsAll), {
    ok: false,
    reason: 'out_of_bounds',
    id: 'pl-cat',
  })
  for (const size of [0.5, 2]) {
    assert.deepEqual(validatePlacements(THEMES.cozy, [{ ...cat, size }], ownsAll), {
      ok: false,
      reason: 'bad_size',
      id: 'pl-cat',
    })
  }
  assert.deepEqual(validatePlacements(THEMES.cozy, [{ ...cat, size: 0.75 }], ownsAll), { ok: true })
  assert.deepEqual(validatePlacements(THEMES.cozy, [{ ...cat, size: 1.25 }], ownsAll), { ok: true })
})

test('a rider surface index and position are validated, including clearance', () => {
  const table: Placement = { id: 'pl-table', kind: 'prop', ref: 'round-table', zone: 'floor', x: 4.96 }
  const rider = (overrides: Partial<Placement> = {}): Placement => ({
    id: 'pl-vase',
    kind: 'prop',
    ref: 'tulip-vase',
    zone: 'top',
    x: 4.96,
    y: 0.75,
    on: 'pl-table',
    s: 0,
    o: 0.5,
    ...overrides,
  })
  assert.deepEqual(validatePlacements(THEMES.cozy, [table, rider()], ownsAll), { ok: true })
  assert.deepEqual(validatePlacements(THEMES.cozy, [table, rider({ o: undefined })], ownsAll), { ok: true })
  for (const bad of [
    rider({ s: 1 }),
    rider({ s: -1 }),
    rider({ s: 0.5 }),
    rider({ o: -0.1 }),
    rider({ o: 1.1 }),
    rider({ o: Number.NaN }),
    rider({ s: undefined }),
    rider({ on: 'pl-missing' }),
    rider({ on: 'pl-vase' }),
  ]) {
    assert.deepEqual(validatePlacements(THEMES.cozy, [table, bad], ownsAll), {
      ok: false,
      reason: 'invalid_rest',
      id: 'pl-vase',
    }, JSON.stringify(bad))
  }

  const cubby: Placement = { id: 'pl-cubby', kind: 'prop', ref: 'cubby', zone: 'floor', x: 6 }
  const tooTall: Placement = {
    id: 'pl-pillow',
    kind: 'prop',
    ref: 'pillow-red',
    zone: 'top',
    x: 6,
    on: 'pl-cubby',
    s: 2,
    o: 0.5,
  }
  assert.deepEqual(validatePlacements(THEMES.cozy, [cubby, tooTall], ownsAll), {
    ok: false,
    reason: 'invalid_rest',
    id: 'pl-pillow',
  })
  const mug: Placement = {
    id: 'pl-mug', kind: 'prop', ref: 'mug', zone: 'top', x: 6, on: 'pl-cubby', s: 2, o: 0.5,
  }
  assert.deepEqual(validatePlacements(THEMES.cozy, [cubby, mug], ownsAll), { ok: true })
})

test('an old room that already overlaps still saves unchanged', () => {
  const cat = placement({ id: 'pl-cat', ref: 'cat', zone: 'floor', x: 5, d: 0.3 })
  const broom = placement({ id: 'pl-broom', ref: 'broom', zone: 'floor', x: 5, d: 0.3 })
  // With no previous draft, both are checked.
  assert.deepEqual(validatePlacements(THEMES.cozy, [cat, broom], ownsAll), {
    ok: false,
    reason: 'overlap',
    id: 'pl-cat',
  })
  // Unchanged, the old overlap is left alone.
  assert.deepEqual(validatePlacements(THEMES.cozy, [cat, broom], ownsAll, [cat, broom]), { ok: true })
})

test('moving a thing into an overlap is rejected, naming the moved thing', () => {
  const cat = placement({ id: 'pl-cat', ref: 'cat', zone: 'floor', x: 5, d: 0.3 })
  const before = placement({ id: 'pl-broom', ref: 'broom', zone: 'floor', x: 8, d: 0.3 })
  const after = { ...before, x: 5.2 }
  assert.deepEqual(validatePlacements(THEMES.cozy, [cat, after], ownsAll, [cat, before]), {
    ok: false,
    reason: 'overlap',
    id: 'pl-broom',
  })
})

test('collisions follow the placement classes', () => {
  const cat = placement({ id: 'pl-cat', ref: 'cat', zone: 'floor', x: 6, d: 0.3 })
  const carpet = placement({ id: 'pl-carpet', ref: 'carpet', zone: 'floor', x: 6, d: 0.8 })
  const rug = placement({ id: 'pl-rug', ref: 'rug', zone: 'floor', x: 6, d: 0.8 })
  // A rug lies under furniture.
  assert.deepEqual(validatePlacements(THEMES.cozy, [carpet, cat], ownsAll), { ok: true })
  // Two rugs bump.
  assert.deepEqual(validatePlacements(THEMES.cozy, [carpet, rug], ownsAll), {
    ok: false,
    reason: 'overlap',
    id: 'pl-carpet',
  })
  // Wall things hang behind floor things, but share the wall layer with each other.
  const shelf = placement({ id: 'pl-shelf', ref: 'shelf', zone: 'wall', x: 5, y: 1.5 })
  const mirror = placement({ id: 'pl-mirror', ref: 'mirror', zone: 'wall', x: 5, y: 1.5 })
  assert.deepEqual(validatePlacements(THEMES.cozy, [shelf, cat], ownsAll), { ok: true })
  assert.deepEqual(validatePlacements(THEMES.cozy, [shelf, mirror], ownsAll), {
    ok: false,
    reason: 'overlap',
    id: 'pl-shelf',
  })
})

test('ceiling things collide along x, and riders along their surface edge', () => {
  const ceiling = {
    ...THEMES.cozy,
    props: {
      ...THEMES.cozy.props,
      'bulb-a': { ...THEMES.cozy.props['bare-bulb']!, zones: ['ceiling'] },
      'bulb-b': { ...THEMES.cozy.props['bare-bulb']!, zones: ['ceiling'] },
    },
  }
  const first = placement({ id: 'pl-bulb-1', ref: 'bulb-a', zone: 'ceiling', x: 6 })
  const second = placement({ id: 'pl-bulb-2', ref: 'bulb-b', zone: 'ceiling', x: 6.2 })
  const far = placement({ id: 'pl-bulb-3', ref: 'bulb-b', zone: 'ceiling', x: 9 })
  assert.deepEqual(validatePlacements(ceiling, [first, second], ownsAll), {
    ok: false,
    reason: 'overlap',
    id: 'pl-bulb-1',
  })
  assert.deepEqual(validatePlacements(ceiling, [first, far], ownsAll), { ok: true })

  const table: Placement = { id: 'pl-table', kind: 'prop', ref: 'round-table', zone: 'floor', x: 4.96 }
  const vase: Placement = {
    id: 'pl-vase', kind: 'prop', ref: 'tulip-vase', zone: 'top', x: 4.96, on: 'pl-table', s: 0, o: 0.5,
  }
  const mug: Placement = {
    id: 'pl-mug', kind: 'prop', ref: 'mug', zone: 'top', x: 4.96, on: 'pl-table', s: 0, o: 0.5,
  }
  assert.deepEqual(validatePlacements(THEMES.cozy, [table, vase, mug], ownsAll), {
    ok: false,
    reason: 'overlap',
    id: 'pl-vase',
  })
})

test('words cannot be flipped, but only a changed placement is rejected', () => {
  const invite: Placement = {
    id: 'pl-invite', kind: 'prop', ref: 'opening-night-invite', zone: 'floor', x: 5,
  }
  const flipped = { ...invite, flip: true }
  assert.deepEqual(validatePlacements(THEMES.cozy, [flipped], ownsAll), {
    ok: false,
    reason: 'no_flip',
    id: 'pl-invite',
  })
  assert.deepEqual(validatePlacements(THEMES.cozy, [flipped], ownsAll, [invite]), {
    ok: false,
    reason: 'no_flip',
    id: 'pl-invite',
  })
  // Already saved flipped before this rule existed: unchanged, it still saves.
  assert.deepEqual(validatePlacements(THEMES.cozy, [flipped], ownsAll, [flipped]), { ok: true })
  // Things without words may flip.
  const cat = placement({ id: 'pl-cat', ref: 'cat', x: 8, flip: true })
  assert.deepEqual(validatePlacements(THEMES.cozy, [cat], ownsAll), { ok: true })
})

test('the flooring default needs no ownership', () => {
  const finish = (ref: string): Placement => ({
    id: 'pl-floor-finish', kind: 'finish', ref, zone: 'flooring', x: 0,
  })
  assert.deepEqual(validatePlacements(THEMES.cozy, [finish('floor-oak')], ownsNone), { ok: true })
  assert.deepEqual(validatePlacements(THEMES.cozy, [finish('floor-oak')], ownsAll), { ok: true })
  assert.deepEqual(validatePlacements(THEMES.cozy, [finish('floor-honey')], ownsNone), {
    ok: false,
    reason: 'not_owned',
    id: 'pl-floor-finish',
  })
  assert.deepEqual(validatePlacements(THEMES.cozy, [finish('floor-honey')], ownsAll), { ok: true })
})

test('personal rooms accept wall props against the ceiling and just above the trim', () => {
  const window = THEMES.cozy.props['arch-window']
  const high = { id: 'high', kind: 'prop', ref: 'arch-window', zone: 'wall', x: 4, y: 4.55 - window.height } satisfies Placement
  const low: Placement = { id: 'low', kind: 'prop', ref: 'pressed-fern', zone: 'wall', x: 7, y: 0.18 }
  assert.deepEqual(validatePlacements(THEMES.cozy, [high, low], ownsAll), { ok: true })
  assert.deepEqual(validatePlacements(THEMES.cozy, [{ ...high, y: high.y + 0.01 }], ownsAll), {
    ok: false, reason: 'out_of_bounds', id: 'high',
  })
})

test('fish trophies all hang on the wall or lean on the floor', () => {
  const refs = [
    'fish-minnow',
    'fish-perch',
    'fish-carp',
    'fish-koi',
    'fish-golden-koi',
    'fish-star-snapper',
    'fish-crab',
    'fish-puffer',
    'fish-blobfish',
  ]
  for (const ref of refs) assert.deepEqual(THEMES.cozy.props[ref]?.zones, ['wall', 'floor'])
})

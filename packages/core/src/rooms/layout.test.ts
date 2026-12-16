import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  canGrow,
  classOf,
  collides,
  depthOf,
  depthScale,
  footprintOf,
  rectOf,
  surfacesOf,
} from './layout.ts'
import type { Placement } from './placements.ts'
import { THEMES, type ThemeSpec } from './themes.ts'

const cozy = THEMES.cozy
const LAYOUT = cozy.layout!

function close(actual: number, expected: number, message?: string): void {
  assert.ok(Math.abs(actual - expected) < 1e-9, message ?? `${actual} != ${expected}`)
}

function prop(overrides: Partial<Placement> = {}): Placement {
  return { id: 'pl-1', kind: 'prop', ref: 'cat', zone: 'floor', x: 5, ...overrides }
}

test('depthScale runs from the back wall to the front of the floor', () => {
  close(depthScale(cozy, 0), 1)
  close(depthScale(cozy, LAYOUT.depthMax), 1.15)
  close(depthScale(cozy, LAYOUT.depthMax / 2), 1.075)
  assert.equal(depthScale(THEMES.hall, 0.5), 1)
})

test('a floor rect and footprint scale with size and depth', () => {
  const cat = prop({ id: 'pl-cat', ref: 'cat', x: 5, d: 0.3, size: 1.25 })
  const ds = depthScale(cozy, 0.3)
  const rect = rectOf(cozy, [cat], cat)!
  close(rect.maxX - rect.minX, 1.25 * ds)
  close(rect.minY, cozy.floorY - 0.3)
  close(rect.maxY - rect.minY, 1.37 * 1.25 * ds)

  const footprint = footprintOf(cozy, [cat], cat)!
  close(footprint.minX, 5 - (1.25 * ds) / 2)
  close(footprint.maxX, 5 + (1.25 * ds) / 2)
  close(footprint.minD!, 0.3 - 0.3 * 1.25)
  close(footprint.maxD!, 0.3)
})

test('a legacy rug gets its collision depth from the walker and its own height', () => {
  const carpet = prop({ id: 'pl-carpet', ref: 'carpet', x: 6 })
  close(depthOf(cozy, carpet), LAYOUT.playerD + 0.7 * 0.49)
  const footprint = footprintOf(cozy, [carpet], carpet)!
  close(footprint.minD!, LAYOUT.playerD + 0.7 * 0.49 - 0.49)
  close(footprint.maxD!, LAYOUT.playerD + 0.7 * 0.49)
  // A legacy rug keeps its old draw scale, whatever its collision depth.
  const rect = rectOf(cozy, [carpet], carpet)!
  close(rect.maxX - rect.minX, 2.4)
  close(rect.minY, cozy.floorY - LAYOUT.playerD - 0.7 * 0.49)
})

test('placements are classed by zone, covering and surface', () => {
  const table = prop({ id: 'pl-table', ref: 'round-table', x: 4.96 })
  const vase = prop({ id: 'pl-vase', ref: 'tulip-vase', zone: 'top', x: 4.92, y: 0.75, on: 'pl-table' })
  assert.equal(classOf(cozy, prop({ ref: 'cat' })), 'floor')
  assert.equal(classOf(cozy, prop({ ref: 'carpet' })), 'rug')
  assert.equal(classOf(cozy, prop({ ref: 'shelf', zone: 'wall', y: 2 })), 'wall')
  assert.equal(classOf(cozy, prop({ ref: 'bare-bulb', zone: 'ceiling' })), 'ceiling')
  assert.equal(classOf(cozy, table), 'floor')
  assert.equal(classOf(cozy, vase), null)
  assert.equal(classOf(cozy, vase, [table, vase]), 'surface:pl-table:0')
  assert.equal(classOf(cozy, { ...vase, s: 0, o: 0.5 }), 'surface:pl-table:0')
  assert.equal(classOf(cozy, { id: 'pl-mess', kind: 'mess', ref: 'dust', zone: 'floor', x: 5 }), null)
  assert.equal(
    classOf(cozy, { id: 'pl-finish', kind: 'finish', ref: 'floor-oak', zone: 'flooring', x: 0 }),
    null,
  )
})

test('floor things collide only with floor things, over x and depth', () => {
  const first = prop({ id: 'pl-cat', ref: 'cat', x: 5, d: 0.3 })
  const near = prop({ id: 'pl-broom', ref: 'broom', x: 5, d: 0.3 })
  const far = prop({ id: 'pl-broom', ref: 'broom', x: 8, d: 0.3 })
  assert.equal(collides(cozy, [first, near], first, near), true)
  assert.equal(collides(cozy, [first, far], first, far), false)
  // Footprints that merely touch do not overlap.
  const touching = prop({ id: 'pl-broom', ref: 'broom', x: 5 + (1.37 + 0.6) / 2, d: 0.3 })
  assert.equal(collides(cozy, [first, touching], first, touching), false)
})

test('rugs slide under furniture and bump only other rugs', () => {
  const carpet = prop({ id: 'pl-carpet', ref: 'carpet', x: 6, d: 0.8 })
  const rug = prop({ id: 'pl-rug', ref: 'rug', x: 6, d: 0.8 })
  const cat = prop({ id: 'pl-cat', ref: 'cat', x: 6, d: 0.3 })
  assert.equal(collides(cozy, [carpet, cat], carpet, cat), false)
  assert.equal(collides(cozy, [carpet, rug], carpet, rug), true)
  assert.equal(collides(cozy, [cat, rug], cat, rug), false)
})

test('wall things never collide with floor things, but share a wall layer', () => {
  const shelf = prop({ id: 'pl-shelf', ref: 'shelf', zone: 'wall', x: 5, y: 1.5 })
  const mirror = prop({ id: 'pl-mirror', ref: 'mirror', zone: 'wall', x: 5, y: 1.5 })
  const cat = prop({ id: 'pl-cat', ref: 'cat', x: 5, d: 0.3 })
  const high = prop({ id: 'pl-high', ref: 'shelf', zone: 'wall', x: 5, y: 3.5 })
  assert.equal(collides(cozy, [shelf, cat], shelf, cat), false)
  assert.equal(collides(cozy, [shelf, mirror], shelf, mirror), true)
  assert.equal(collides(cozy, [shelf, high], shelf, high), false)
})

test('ceiling things collide along x only', () => {
  const bulb = prop({ id: 'pl-bulb', ref: 'bare-bulb', zone: 'ceiling', x: 5 })
  const other = prop({ id: 'pl-other', ref: 'bare-bulb', zone: 'ceiling', x: 5.2 })
  const far = prop({ id: 'pl-far', ref: 'bare-bulb', zone: 'ceiling', x: 8 })
  assert.equal(collides(cozy, [bulb, other], bulb, other), true)
  assert.equal(collides(cozy, [bulb, far], bulb, far), false)
  const rect = rectOf(cozy, [bulb], bulb)!
  close(rect.maxY, LAYOUT.ceilingY - 0.4)
  close(rect.minY, LAYOUT.ceilingY - 0.4 - 1.5)
})

test('surfaces scale with their parent, and riders derive x and y from s and o', () => {
  const table = prop({ id: 'pl-table', ref: 'round-table', x: 4.96, size: 1.25 })
  const surfaces = surfacesOf(cozy, [table])
  assert.equal(surfaces.length, 1)
  const edge = surfaces[0]
  close(edge.y, cozy.floorY + 0.86 * 0.93 * 1.25)
  close(edge.minX, 4.96 - (1.38 * 1.25) / 2 + 0.14 * 1.38 * 1.25)
  close(edge.maxX, 4.96 - (1.38 * 1.25) / 2 + 0.86 * 1.38 * 1.25)

  const vase = (id: string, o: number): Placement => ({
    id,
    kind: 'prop',
    ref: 'tulip-vase',
    zone: 'top',
    x: 0,
    on: 'pl-table',
    s: 0,
    o,
  })
  const left = vase('pl-left', 0)
  const right = vase('pl-right', 1)
  const hw = 0.34 / 2
  close(rectOf(cozy, [table, left], left)!.minX, edge.minX)
  close(rectOf(cozy, [table, right], right)!.maxX, edge.maxX)
  assert.equal(collides(cozy, [table, left, right], left, right), false)

  const same = vase('pl-same', 0)
  assert.equal(collides(cozy, [table, left, same], left, same), true)
  // A wider rider than the edge is centred on it.
  const chair = prop({ id: 'pl-chair', ref: 'chair', x: 5 })
  const chairEdge = surfacesOf(cozy, [chair])[0]
  const pillow: Placement = {
    id: 'pl-pillow', kind: 'prop', ref: 'pillow-red', zone: 'top', x: 0, on: 'pl-chair', s: 0, o: 0,
  }
  const centred = rectOf(cozy, [chair, pillow], pillow)!
  close((centred.minX + centred.maxX) / 2, (chairEdge.minX + chairEdge.maxX) / 2)
  close(hw, 0.17)
})

test('a surface index is part of the collision class', () => {
  const cubby = prop({ id: 'pl-cubby', ref: 'cubby', x: 6 })
  const onTop: Placement = {
    id: 'pl-mug', kind: 'prop', ref: 'mug', zone: 'top', x: 6, on: 'pl-cubby', s: 0, o: 0.5,
  }
  const inside: Placement = {
    id: 'pl-book', kind: 'prop', ref: 'sketchbooks', zone: 'top', x: 6, on: 'pl-cubby', s: 1, o: 0.5,
  }
  assert.notEqual(classOf(cozy, onTop), classOf(cozy, inside))
  assert.equal(collides(cozy, [cubby, onTop, inside], onTop, inside), false)
})

test('surface clearance scales with the parent and can rule out a rider', () => {
  const cubby = prop({ id: 'pl-cubby', ref: 'cubby', x: 6 })
  const surfaces = surfacesOf(cozy, [cubby])
  const shelf = surfaces.find((surface) => surface.s === 2)!
  close(shelf.clearance!, 0.36)
  const mug: Placement = {
    id: 'pl-mug', kind: 'prop', ref: 'mug', zone: 'top', x: 6, on: 'pl-cubby', s: 2, o: 0.5,
  }
  const mugRect = rectOf(cozy, [cubby, mug], mug)!
  assert.ok(mugRect.maxY - mugRect.minY <= shelf.clearance! + 1e-9)
})

test('canGrow checks the next size step against the ceiling, wall and surface', () => {
  const cat = prop({ id: 'pl-cat', ref: 'cat', x: 8, d: 0.3 })
  assert.equal(canGrow(cozy, [cat], cat), true)
  // Growth is about the next rect, not the x slide; a thing at the wall edge may grow and then slide.
  const atEdge = prop({ id: 'pl-edge', ref: 'cat', x: 0.8 })
  assert.equal(canGrow(cozy, [atEdge], atEdge), true)
  const low = { ...cozy, layout: { ...LAYOUT, ceilingY: 1 } }
  assert.equal(canGrow(low, [cat], cat), false)

  const shelf = prop({ id: 'pl-shelf', ref: 'shelf', zone: 'wall', x: 8, y: 3.5 })
  assert.equal(canGrow(cozy, [shelf], shelf), true)
  const highShelf = prop({ id: 'pl-high', ref: 'shelf', zone: 'wall', x: 8, y: 4.35 })
  assert.equal(canGrow(cozy, [highShelf], highShelf), false)
  const shortWall: ThemeSpec = {
    ...cozy,
    props: { ...cozy.props, huge: { zones: ['wall'], width: 1, height: 4 } },
  }
  const huge = prop({ id: 'pl-huge', ref: 'huge', zone: 'wall', x: 8, y: 0.25 })
  assert.equal(canGrow(shortWall, [huge], huge), false)

  const bulb = prop({ id: 'pl-bulb', ref: 'bare-bulb', zone: 'ceiling', x: 8 })
  assert.equal(canGrow(cozy, [bulb], bulb), true)
  assert.equal(canGrow(low, [bulb], bulb), false)

  const table = prop({ id: 'pl-table', ref: 'round-table', x: 4.96 })
  const mug: Placement = {
    id: 'pl-mug', kind: 'prop', ref: 'mug', zone: 'top', x: 4.96, on: 'pl-table', s: 0, o: 0.5,
  }
  assert.equal(canGrow(cozy, [table, mug], mug), true)

  const tight: ThemeSpec = {
    ...cozy,
    props: { ...cozy.props, tab: { zones: ['floor'], width: 1, height: 1, surfaces: [{ y: 0.9, from: 0, to: 1, clearance: 0.2 }] } },
  }
  const tab: Placement = { id: 'pl-tab', kind: 'prop', ref: 'tab', zone: 'floor', x: 8 }
  assert.equal(canGrow(tight, [tab, mug], { ...mug, on: 'pl-tab' }), false)
})

test('a flipped parent mirrors its edge; o is measured along the edge as drawn', () => {
  const plain = prop({ id: 'pl-chair', ref: 'armchair', x: 5 })
  const flipped = { ...plain, flip: true }
  const rider = (o: number): Placement => ({
    id: 'pl-mug', kind: 'prop', ref: 'mug', zone: 'top', x: 5, on: 'pl-chair', s: 0, o,
  })
  const before = rectOf(cozy, [plain, rider(0.2)], rider(0.2))!
  const mirrored = rectOf(cozy, [flipped, rider(0.8)], rider(0.8))!
  close((mirrored.minX + mirrored.maxX) / 2, 10 - (before.minX + before.maxX) / 2)
})

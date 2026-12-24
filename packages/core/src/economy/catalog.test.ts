import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  FREE_CHARACTERS,
  ITEMS,
  STARTER_PROPS,
  isBuyable,
  isCatalogItem,
  itemIdFor,
  priceOf,
  type ItemSlot,
} from './catalog.ts'
import { THEMES } from '../rooms/themes.ts'

const expected: Record<string, number> = {
  'bow:kiki': 60,
  'bow:flower-crown': 60,
  'bow:hibiscus-blue': 60,
  'bow:hibiscus-yellow': 60,
  'bow:hibiscus-pink': 60,
  'bow:blue-cap': 60,
  'bow:daisy-clip': 60,
  'bow:bow-purple': 60,
  'bow:lure-hat': 60,
  'bow:fish-cap': 60,
  'costume:cardigan-red': 80,
  'costume:cardigan-forest-green': 80,
  'costume:cardigan-navy-blue': 80,
  'costume:cardigan-butter-yellow': 80,
  'costume:sweater-carrot': 80,
  'costume:sweater-bear': 80,
  'costume:shirt-yellow': 80,
  'costume:scarf-purple': 60,
  'costume:cowboy-boots': 60,
  'costume:kiki': 120,
  'costume:blue-floral': 120,
  'costume:floral-cardigan': 120,
  'costume:gold-sequin': 120,
  'costume:gold-cape': 180,
  'costume:tutu': 120,
  'costume:cheese-outfit': 120,
  'character:otter': 250,
  'character:bruce': 250,
  'character:cheese': 250,
  'prop:mirror': 45,
  'prop:painting': 55,
  'prop:portrait-bunny': 40,
  'prop:portrait-jiji': 40,
  'prop:portrait-otter': 40,
  'prop:portrait-wink': 40,
  'prop:shelf': 0,
  'prop:window': 0,
  'prop:wall-hooks': 0,
  'prop:wall-shelf': 0,
  'prop:gold-frame': 50,
  'prop:pressed-fern': 40,
  'prop:midnight-study': 50,
  'prop:original-meadow-wood': 260,
  'prop:original-meadow-swirl': 300,
  'prop:original-meadow-gold': 340,
  'prop:original-pond-wood': 220,
  'prop:original-pond-swirl': 260,
  'prop:original-pond-gold': 300,
  'prop:original-house-wood': 180,
  'prop:original-house-swirl': 220,
  'prop:original-house-gold': 260,
  'prop:original-sparkler-wood': 240,
  'prop:original-sparkler-swirl': 280,
  'prop:original-sparkler-gold': 320,
  'prop:hanger': 25,
  'prop:attic-window': 0,
  'prop:arch-window': 0,
  'prop:starter-window': 0,
  'prop:cabinet': 110,
  'prop:carpet': 0,
  'prop:pillow-blue': 35,
  'prop:pillow-red': 0,
  'prop:column': 75,
  'prop:jewelry-box': 40,
  'prop:perfume': 30,
  'prop:broom': 35,
  'prop:starter-cupboard': 0,
  'prop:starter-succulent': 0,
  'prop:cubby': 0,
  'prop:round-table': 0,
  'prop:side-table': 70,
  'prop:chair': 60,
  'prop:armchair': 120,
  'prop:rug': 70,
  'prop:patchwork-mat': 20,
  'prop:gallery-runner': 40,
  'prop:moonwake-rug': 50,
  'prop:lily-stitch-rug': 30,
  'prop:lily-pond-rug': 30,
  'prop:lily-patch-rug': 30,
  'prop:lily-pad-rug': 30,
  'prop:apple-rug': 30,
  'prop:studio-stripe-carpet': 45,
  'prop:faded-floral-carpet': 55,
  'prop:plant': 55,
  'prop:mug': 20,
  'prop:tulip-vase': 0,
  'prop:cottage-tulips': 25,
  'prop:cottage-stump': 45,
  'prop:cottage-stump-low': 40,
  'prop:cottage-mushroom-table': 95,
  'prop:cottage-vine-shelf': 55,
  'prop:space-moon': 45,
  'prop:space-window': 80,
  'prop:space-beanbag': 120,
  'prop:space-constellation': 40,
  'prop:space-lamp': 40,
  'prop:space-books': 40,
  'prop:space-mat': 40,
  'prop:reading-lamp': 35,
  'prop:reading-table': 105,
  'prop:reading-armchair': 120,
  'prop:reading-wall-books': 40,
  'prop:reading-book-stack': 25,
  'prop:reading-cabinet': 90,
  'prop:reading-nook-lamp': 35,
  'prop:coastal-armchair': 120,
  'prop:coastal-hanging-plant': 45,
  'prop:coastal-window': 75,
  'prop:coastal-tiered-table': 95,
  'prop:coastal-wicker-table': 75,
  'prop:coastal-sand-mat': 35,
  'prop:coastal-lamp': 35,
  'prop:coastal-potted-plant': 30,
  'prop:coastal-shell': 35,
  'prop:sketchbooks': 25,
  'prop:ammonite-display': 45,
  'prop:opening-night-invite': 15,
  'prop:paint-stained-palette': 25,
  'prop:storeroom-letter': 15,
  'prop:tire-swing': 0,
  'prop:disco-ball': 0,
  'prop:pond-venus': 0,
  'prop:pond-pearl-bear': 0,
  'prop:pond-mona-lisa': 0,
  'prop:advent-tree': 0,
  'prop:fish-minnow': 0,
  'prop:fish-perch': 0,
  'prop:fish-carp': 0,
  'prop:fish-koi': 0,
  'prop:fish-golden-koi': 0,
  'prop:fish-star-snapper': 0,
  'prop:fish-crab': 0,
  'prop:fish-puffer': 0,
  'prop:fish-blobfish': 0,
  'keepsake:mp3-player': 0,
  'keepsake:camera': 0,
  'finish:wallpaper-starter-cream': 0,
  'finish:wallpaper-cream': 0,
  'finish:wallpaper-plaster': 0,
  'finish:wallpaper-peach-stripes': 0,
  'finish:wallpaper-pink-stripes': 90,
  'finish:wallpaper-blue-floral': 120,
  'finish:wallpaper-ornate': 120,
  'finish:wallpaper-reading-floral': 90,
  'finish:baseboard-tall': 0,
  'finish:baseboard-short': 0,
  'finish:floor-oak': 0,
  'finish:floor-honey': 60,
  'finish:floor-walnut': 80,
  'finish:floor-slate': 90,
  'finish:wallpaper-coastal': 90,
  'finish:baseboard-coastal': 25,
  'finish:floor-coastal': 60,
  'finish:wallpaper-cottage': 90,
  'finish:wallpaper-space': 90,
  'finish:baseboard-cottage': 25,
  'finish:floor-cottage': 60,
  'finish:floor-space': 60,
  'finish:carpet-rose': 100,
  'finish:carpet-sage': 100,
  'room:closet': 0,
  'room:storeroom': 120,
  'room:backroom': 250,
  'room:studio': 450,
  'clean:mess-peeling': 15,
  'clean:mess-stain': 15,
  'clean:mess-wall-wear': 30,
  'clean:mess-floor-wear': 30,
}

const slots: readonly string[] = ['bow', 'costume', 'character', 'prop', 'finish', 'room', 'clean', 'keepsake']

test('the catalog is exactly the wardrobe and prop list, keyed by slot:id', () => {
  assert.deepEqual(Object.keys(ITEMS).sort(), Object.keys(expected).sort())
  for (const [itemId, price] of Object.entries(expected)) {
    const [slot, id, ...extra] = itemId.split(':')
    assert.equal(extra.length, 0, itemId)
    assert.ok(slots.includes(slot), itemId)
    assert.ok(id.length > 0, itemId)
    if (slot !== 'prop' && slot !== 'finish' && slot !== 'room' && slot !== 'clean' && slot !== 'keepsake') assert.equal(itemIdFor(slot as ItemSlot, id), itemId)
    assert.equal(priceOf(itemId), price)
    assert.ok(isCatalogItem(itemId))
  }
})

test('every catalog price is a non-negative integer', () => {
  for (const [itemId, item] of Object.entries(ITEMS)) {
    assert.ok(Number.isSafeInteger(item.price), itemId)
    assert.ok(item.price >= 0, itemId)
  }
})

test('the starter props are free and flagged', () => {
  assert.deepEqual([...STARTER_PROPS].sort(), [
    'finish:baseboard-short',
    'finish:baseboard-tall',
    'finish:floor-oak',
    'finish:wallpaper-cream',
    'finish:wallpaper-peach-stripes',
    'finish:wallpaper-plaster',
    'finish:wallpaper-starter-cream',
    'prop:attic-window',
    'prop:carpet',
    'prop:cubby',
    'prop:pillow-red',
    'prop:round-table',
    'prop:shelf',
    'prop:starter-cupboard',
    'prop:starter-succulent',
    'prop:starter-window',
    'prop:tulip-vase',
    'prop:wall-hooks',
    'prop:wall-shelf',
    'prop:window',
  ])
  for (const itemId of STARTER_PROPS) {
    assert.equal(ITEMS[itemId].price, 0)
    assert.equal(ITEMS[itemId].starter, true)
    assert.ok(ITEMS[itemId].kind === 'prop' || ITEMS[itemId].kind === 'finish', itemId)
  }
})

test('every cozy prop except the fish and the retired cat has a catalog item', () => {
  for (const propId of Object.keys(THEMES.cozy.props)) {
    if (propId.startsWith('fish-')) continue
    // Extra easels left the shop on 2026-12-24 (schema/zz_easel_refund.sql); their theme entries stay so saved rooms still parse.
    if (/^easel-[3-6]$/.test(propId)) {
      assert.ok(!isCatalogItem(propId.replace('-', ':')))
      continue
    }
    // The owner's own easel comes with letter 9 and is never bought.
    if (propId === 'easel') {
      assert.ok(!isCatalogItem('prop:easel'))
      continue
    }
    // The standing cat left the shop on 2026-12-08; its theme entry stays so saved rooms still parse.
    if (propId === 'cat') {
      assert.ok(!isCatalogItem('prop:cat'))
      continue
    }
    // The old bare bulb is gone from the catalog too; its theme entry stays so saved rooms still parse.
    if (propId === 'bare-bulb') {
      assert.ok(!isCatalogItem('prop:bare-bulb'))
      continue
    }
    assert.ok(isCatalogItem(`prop:${propId}`), propId)
  }
})

test('every cozy finish has a finish catalog item', () => {
  for (const slot of Object.values(THEMES.cozy.finishes ?? {})) {
    if (!slot) continue
    for (const finishId of slot.ids) {
      const itemId = `finish:${finishId}`
      assert.ok(isCatalogItem(itemId), itemId)
      assert.equal(ITEMS[itemId].kind, 'finish')
      assert.equal(isBuyable(itemId), true)
    }
  }
})

test('pond keepsakes, the tire swing and the pond paintings are earned at the pond and cannot be bought', () => {
  for (const itemId of ['keepsake:mp3-player', 'keepsake:camera', 'prop:tire-swing', 'prop:disco-ball', 'prop:pond-venus', 'prop:pond-pearl-bear', 'prop:pond-mona-lisa']) {
    assert.equal(ITEMS[itemId].earnedBy, 'pond')
    assert.equal(ITEMS[itemId].price, 0)
    assert.equal(isBuyable(itemId), false)
  }
})

test('the Advent Hunt tree is earned by starting the hunt and cannot be bought', () => {
  assert.equal(ITEMS['prop:advent-tree'].earnedBy, 'advent')
  assert.equal(isBuyable('prop:advent-tree'), false)
})

test('fish are collectible props that cannot be bought', () => {
  for (const [itemId, item] of Object.entries(ITEMS)) {
    if (!itemId.startsWith('prop:fish-')) continue
    assert.equal(item.kind, 'prop')
    assert.equal(item.collection, 'fish')
    assert.equal(item.price, 0)
    assert.equal(item.earnedBy, 'pond')
    assert.equal(isBuyable(itemId), false)
  }
  for (const [itemId, item] of Object.entries(ITEMS)) {
    if (item.earnedBy === undefined) assert.equal(isBuyable(itemId), true, itemId)
  }
})

test('unknown items have no price and are not catalog items or buyable', () => {
  for (const itemId of ['', 'bow:unknown', 'costume:unknown', 'character:bunny', 'kiki']) {
    assert.equal(priceOf(itemId), null)
    assert.equal(isCatalogItem(itemId), false)
    assert.equal(isBuyable(itemId), false)
  }
})

test('bunny and cat are the free characters', () => {
  assert.deepEqual([...FREE_CHARACTERS].sort(), ['bunny', 'cat'])
  for (const id of FREE_CHARACTERS) assert.equal(isCatalogItem(itemIdFor('character', id)), false)
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { designerId } from '../paint/pigments.ts'
import { priceBasket } from './paint.ts'

test('priceBasket totals tubes, canvases and easels', () => {
  const designer = designerId(200, 60, 40)
  const r = priceBasket([
    { item: 'tube:0', qty: 2 }, // 10 each
    { item: 'tube:17', qty: 1 }, // iridescent 80
    { item: `tube:${designer}`, qty: 3 }, // designer 40 each
    { item: 'easel:3', qty: 1 }, // 150
  ])
  assert.ok('total' in r)
  assert.equal(r.total, 20 + 80 + 120 + 150)
  assert.equal(r.lines.length, 4)
})

test('priceBasket refuses unknown items, bad quantities and oversized baskets', () => {
  assert.deepEqual(priceBasket([{ item: 'tube:999', qty: 1 }]), { error: 'unknown_item' })
  assert.deepEqual(priceBasket([{ item: 'easel:2', qty: 1 }]), { error: 'unknown_item' })
  assert.deepEqual(priceBasket([{ item: 'wallet:1', qty: 1 }]), { error: 'unknown_item' })
  assert.deepEqual(priceBasket([{ item: 'tube:0', qty: 0 }]), { error: 'bad_qty' })
  assert.deepEqual(priceBasket([{ item: 'tube:0', qty: 21 }]), { error: 'bad_qty' })
  assert.deepEqual(priceBasket([{ item: 'easel:3', qty: 2 }]), { error: 'bad_qty' })
  assert.deepEqual(priceBasket([]), { error: 'bad_qty' })
  assert.deepEqual(priceBasket(Array.from({ length: 41 }, () => ({ item: 'tube:0', qty: 1 }))), { error: 'bad_qty' })
  assert.ok('total' in priceBasket(Array.from({ length: 40 }, () => ({ item: 'tube:0', qty: 20 }))))
})

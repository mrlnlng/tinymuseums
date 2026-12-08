import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isPondPhotoPlace, resolvePondPhotoPlace } from './pond-photos.ts'

test('pond photos: only the four rooms are places', () => {
  for (const place of ['hall', 'atelier', 'pond', 'personal']) {
    assert.equal(isPondPhotoPlace(place), true)
    assert.equal(resolvePondPhotoPlace(place), place)
  }
  for (const place of ['beach', 'Hall', ' personal', 42, {}, null]) {
    assert.equal(isPondPhotoPlace(place), false)
  }
})

test('pond photos: an absent place is the pond, anything else is invalid', () => {
  assert.equal(resolvePondPhotoPlace(undefined), 'pond')
  assert.equal(resolvePondPhotoPlace(null), 'pond')
  assert.equal(resolvePondPhotoPlace(''), null)
  assert.equal(resolvePondPhotoPlace('beach'), null)
})

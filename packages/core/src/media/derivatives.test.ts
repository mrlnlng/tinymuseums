import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Derivative } from '../types.ts'
import { hallVariants, imageVariants, pickDerivative, previewDerivative } from './derivatives.ts'

const jpg = (width: number, bytes = width * 100): Derivative => ({
  variant: `w${width}`,
  key: `artists/a/derivatives/b/w${width}.jpg`,
  width,
  height: Math.round(width * 1.25),
  format: 'jpg',
  bytes,
})

const webp = (width: number): Derivative => ({ ...jpg(width), variant: `w${width}`, key: `artists/a/derivatives/b/w${width}.webp`, format: 'webp' })

test('the width metadata offers every JPEG tier, smallest first, and no WebP', () => {
  const listed = imageVariants([jpg(1600), webp(1600), jpg(320), jpg(1080), jpg(640), jpg(2400)])
  assert.deepEqual(listed.map((d) => d.width), [320, 640, 1080, 1600, 2400])
  assert.deepEqual(listed.map((d) => d.bytes), [32000, 64000, 108000, 160000, 240000])
  assert.ok(listed.every((d) => d.format === 'jpg'))
})

test('imageUrl keeps its old choice: the smallest tier at least 1600 wide, else the largest', () => {
  assert.equal(pickDerivative([jpg(320), jpg(640), jpg(1080), jpg(1600), jpg(2400)], 1600)?.width, 1600)
  assert.equal(pickDerivative([jpg(320), jpg(640), jpg(1080)], 1600)?.width, 1080)
  // The variants are the same JPEG set imageUrl chose from, so a viewer never needs a width it was not told about.
  const all = imageVariants([jpg(320), webp(320), jpg(640), jpg(1080)])
  const chosen = pickDerivative(all, 1600)
  assert.ok(chosen && all.some((d) => d.key === chosen.key))
})

test('a piece with no derivatives offers no widths', () => {
  assert.deepEqual(imageVariants([]), [])
  assert.deepEqual(imageVariants([webp(640)]), [])
})

test('a hall slot previews the smallest JPEG at least 320 wide, and nothing without one', () => {
  assert.equal(previewDerivative([jpg(1080), webp(320), jpg(640), jpg(320), jpg(2400)])?.width, 320)
  assert.equal(previewDerivative([jpg(1080), jpg(640)])?.width, 640)
  assert.equal(previewDerivative([webp(320)]), null)
  assert.equal(previewDerivative([]), null)
  assert.equal(previewDerivative(null), null)
  assert.equal(previewDerivative([{ ...jpg(320), height: 0 }]), null)
})

test('the hall lists the JPEG variants that exist, smallest first, one per width, with their sizes', () => {
  const listed = hallVariants([jpg(1080), webp(640), jpg(320), jpg(640), { ...jpg(640), key: 'dup' }, { ...jpg(0), width: 0 }])
  assert.deepEqual(listed.map((d) => d.width), [320, 640, 1080])
  assert.ok(listed.every((d) => d.format === 'jpg' && d.height > 0 && d.bytes > 0))
  // Some paintings have nothing above 640: the list just stops there.
  assert.deepEqual(hallVariants([jpg(320), jpg(640)]).map((d) => d.width), [320, 640])
  assert.deepEqual(hallVariants(null), [])
  assert.deepEqual(hallVariants([webp(640)]), [])
})

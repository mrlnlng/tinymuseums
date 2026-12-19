import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mediaRedirect } from './media-redirect.ts'

test('an absolute https origin redirects to the key on that host', () => {
  assert.equal(
    mediaRedirect('https://cdn.example.net/', 'artists/a/derivatives/x.jpg'),
    'https://cdn.example.net/artists/a/derivatives/x.jpg',
  )
  assert.equal(mediaRedirect('https://cdn.example.net/media', 'k.png'), 'https://cdn.example.net/media/k.png')
})

test('a relative or empty origin streams instead of redirecting back into this route', () => {
  assert.equal(mediaRedirect('api/media', 'artists/a/x.jpg'), null)
  assert.equal(mediaRedirect('/api/media', 'artists/a/x.jpg'), null)
  assert.equal(mediaRedirect('', 'artists/a/x.jpg'), null)
  assert.equal(mediaRedirect(undefined, 'artists/a/x.jpg'), null)
  assert.equal(mediaRedirect('javascript:alert(1)', 'x.jpg'), null)
})

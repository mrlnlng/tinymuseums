import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createCodesService } from './codes-service.ts'

function service(rows: Array<{ token: string; placement: string; scans: number; revoked: boolean }>, baseUrl = 'https://museum.example') {
  let asked: string | null = null
  const codes = createCodesService({
    baseUrl: () => baseUrl,
    list: async (artistId) => {
      asked = artistId
      return rows
    },
  })
  return { codes, asked: () => asked }
}

test('codes: live rows keep their placement and scans and get the public link', async () => {
  const { codes, asked } = service([
    { token: 'abc123', placement: 'café poster', scans: 7, revoked: false },
    { token: 'xyz789', placement: 'business card', scans: 0, revoked: false },
  ])

  assert.deepEqual(await codes.codes('artist-1'), {
    baseUrl: 'https://museum.example',
    codes: [
      { token: 'abc123', placement: 'café poster', scans: 7, link: 'https://museum.example/q/abc123' },
      { token: 'xyz789', placement: 'business card', scans: 0, link: 'https://museum.example/q/xyz789' },
    ],
  })
  assert.equal(asked(), 'artist-1')
})

test('codes: a revoked code is not offered, and an artist with none gets an empty table', async () => {
  const { codes } = service([
    { token: 'live', placement: 'café poster', scans: 2, revoked: false },
    { token: 'old', placement: 'old poster', scans: 9, revoked: true },
  ])
  assert.deepEqual((await codes.codes('artist-1')).codes.map((row) => row.token), ['live'])

  const none = service([])
  assert.deepEqual(await none.codes.codes('artist-2'), { baseUrl: 'https://museum.example', codes: [] })
})

test('codes: the base URL is used exactly as the web page has always written it', async () => {
  const { codes } = service([{ token: 't1', placement: 'card', scans: 1, revoked: false }], 'http://localhost:3000')
  assert.equal((await codes.codes('artist-1')).codes[0].link, 'http://localhost:3000/q/t1')
})

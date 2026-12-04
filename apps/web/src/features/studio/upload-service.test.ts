import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AuthedArtist } from '@tiny/core'
import { createUploadHttp } from './upload-http.ts'
import {
  createUploadService,
  UPLOAD_LIMIT,
  type PresignedUpload,
  type UploadCore,
  type UploadService,
} from './upload-service.ts'

const OWNER: AuthedArtist = {
  id: 'artist-1',
  slug: 'owner',
  displayName: 'The Owner',
  email: 'owner@example.com',
  status: 'live',
}

const PRESIGNED: PresignedUpload = {
  url: 'http://local/api/uploads/local?key=artists%2Fartist-1%2Foriginals%2Fabc.png&sig=x',
  key: 'artists/artist-1/originals/abc.png',
  headers: { 'content-type': 'image/png' },
  expiresAt: '2026-12-04T01:00:00.000Z',
}

class FakeRejected extends Error {}

interface Calls {
  presign: unknown[][]
  register: unknown[][]
  hit: unknown[][]
  query: unknown[][]
}

function fakeCore(over: Partial<UploadCore> = {}): { core: UploadCore; calls: Calls } {
  const calls: Calls = { presign: [], register: [], hit: [], query: [] }
  const core: UploadCore = {
    presignUpload: async (...args) => {
      calls.presign.push(args)
      return PRESIGNED
    },
    registerUpload: async (...args) => {
      calls.register.push(args)
      return 'asset-1'
    },
    UploadRejected: FakeRejected,
    hit: async (...args) => {
      calls.hit.push(args)
      return { allowed: true, retryAfterSeconds: 0 }
    },
    queryOne: async <T,>(sql: string, params: unknown[]): Promise<T | null> => {
      calls.query.push([sql, params])
      if (sql.includes('insert into pieces')) return { id: 'piece-1' } as T
      return { next: 4 } as T
    },
    ...over,
  }
  return { core, calls }
}

function service(over: Partial<UploadCore> = {}): { service: UploadService; calls: Calls } {
  const fake = fakeCore(over)
  return { service: createUploadService({ core: fake.core, isHttpUrl: (value) => /^https?:\/\//.test(value) }), calls: fake.calls }
}

test('presign sends the artist, type, digest and byte count, and returns the presigned object', async () => {
  const { service: uploads, calls } = service()
  const result = await uploads.presign(OWNER, { contentType: 'image/png', digest: 'a'.repeat(64), bytes: 2048 })
  assert.deepEqual(result, { ok: true, ...PRESIGNED })
  assert.deepEqual(calls.presign, [['artist-1', 'image/png', 'a'.repeat(64), 2048]])
  assert.equal(calls.hit.length, 1)
  assert.equal(calls.hit[0][0], 'presign:artist:artist-1')
  assert.deepEqual(calls.hit[0][1], UPLOAD_LIMIT)
})

test('a rejected presign is a 400 with the core message', async () => {
  const { service: uploads } = service({
    presignUpload: async () => {
      throw new FakeRejected('Unsupported image type: text/plain')
    },
  })
  assert.deepEqual(await uploads.presign(OWNER, { contentType: 'text/plain', digest: 'a'.repeat(64), bytes: 1 }), {
    ok: false,
    status: 400,
    error: 'Unsupported image type: text/plain',
  })
})

test('the presign and piece limits are 60/hour and a 429 carries the retry window', async () => {
  const { service: uploads, calls } = service({
    hit: async () => ({ allowed: false, retryAfterSeconds: 42 }),
  })
  const presign = await uploads.presign(OWNER, { contentType: 'image/png', digest: 'a'.repeat(64), bytes: 10 })
  assert.deepEqual(presign, {
    ok: false,
    status: 429,
    error: 'Too many uploads for now. Try again a little later.',
    retryAfterSeconds: 42,
  })
  const piece = await uploads.createPiece(OWNER, { contentType: 'image/png', digest: 'a'.repeat(64), title: 'Work' })
  assert.equal(piece.ok, false)
  assert.deepEqual(calls.presign, [])
  assert.deepEqual(calls.register, [])
})

test('createPiece validates the title and both links before touching the upload', async () => {
  const { service: uploads, calls } = service()
  assert.deepEqual(await uploads.createPiece(OWNER, { contentType: 'image/png', digest: 'a'.repeat(64), title: '   ' }), {
    ok: false,
    status: 400,
    error: 'Give the work a title',
  })
  assert.deepEqual(await uploads.createPiece(OWNER, {
    contentType: 'image/png', digest: 'a'.repeat(64), title: 'Work', shopUrl: 'shop.example',
  }), {
    ok: false,
    status: 400,
    error: 'The shop link must start with http:// or https://',
  })
  assert.deepEqual(await uploads.createPiece(OWNER, {
    contentType: 'image/png', digest: 'a'.repeat(64), title: 'Work', wallpaperUrl: 'javascript:alert(1)',
  }), {
    ok: false,
    status: 400,
    error: 'The wallpaper link must start with http:// or https://',
  })
  assert.deepEqual(calls.register, [])
  assert.deepEqual(calls.query, [])
})

test('createPiece trims, registers, uses the next order index and returns the new id', async () => {
  const { service: uploads, calls } = service()
  const result = await uploads.createPiece(OWNER, {
    contentType: 'image/png',
    digest: 'b'.repeat(64),
    title: '  A new work  ',
    description: '  The story behind it.  ',
    shopUrl: '  https://shop.example/work  ',
    wallpaperUrl: '',
  })
  assert.deepEqual(result, { ok: true, pieceId: 'piece-1' })
  assert.deepEqual(calls.register, [['artist-1', 'image/png', 'b'.repeat(64)]])
  assert.equal(calls.query.length, 2)
  assert.match(String(calls.query[0][0]), /select case/)
  assert.deepEqual(calls.query[0][1], ['artist-1'])
  assert.match(String(calls.query[1][0]), /insert into pieces/)
  assert.deepEqual(calls.query[1][1], [
    'artist-1',
    'asset-1',
    'A new work',
    'The story behind it.',
    4,
    'https://shop.example/work',
    null,
  ])
})

test('createPiece passes a rejected registration through as a 400', async () => {
  const { service: uploads } = service({
    registerUpload: async () => {
      throw new FakeRejected('The upload did not arrive; try again')
    },
  })
  assert.deepEqual(await uploads.createPiece(OWNER, {
    contentType: 'image/png', digest: 'c'.repeat(64), title: 'Work',
  }), {
    ok: false,
    status: 400,
    error: 'The upload did not arrive; try again',
  })
})

function request(path: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`http://local${path}`, {
    method: 'POST',
    headers: { origin: 'http://local', 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

function http(over: {
  artist?: AuthedArtist | null
  owner?: boolean
  service?: UploadService
  sameOrigin?: (request: Request, requireJson: boolean) => boolean
} = {}) {
  const defaultService = over.service ?? service().service
  return createUploadHttp({
    service: defaultService,
    currentArtist: async () => over.artist === undefined ? OWNER : over.artist,
    mayUseStudio: () => over.owner ?? true,
    isSameOriginMutation: over.sameOrigin ?? ((req, requireJson) => {
      if (req.headers.get('origin') !== 'http://local') return false
      return !requireJson || (req.headers.get('content-type') ?? '').startsWith('application/json')
    }),
  })
}

const BODY = { contentType: 'image/png', digest: 'a'.repeat(64), bytes: 2048 }

test('both upload routes answer 401 without a session and 403 for an artist who is not the owner', async () => {
  const anon = http({ artist: null })
  const denied = http({ artist: { ...OWNER, email: 'other@example.com' }, owner: false })
  for (const call of [
    () => anon.presign(request('/api/studio/uploads/presign', BODY)),
    () => anon.createPiece(request('/api/studio/pieces', { ...BODY, title: 'Work' })),
  ]) {
    const response = await call()
    assert.equal(response.status, 401)
    assert.deepEqual(await response.json(), { error: 'unauthorized' })
  }
  for (const call of [
    () => denied.presign(request('/api/studio/uploads/presign', BODY)),
    () => denied.createPiece(request('/api/studio/pieces', { ...BODY, title: 'Work' })),
  ]) {
    const response = await call()
    assert.equal(response.status, 403)
    assert.deepEqual(await response.json(), { error: 'forbidden' })
  }
})

test('the same-origin JSON guard protects both upload routes', async () => {
  const api = http()
  const noOrigin = await api.presign(new Request('http://local/api/studio/uploads/presign', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(BODY),
  }))
  assert.equal(noOrigin.status, 403)
  const wrongType = await api.presign(request('/api/studio/uploads/presign', BODY, { 'content-type': 'text/plain' }))
  assert.equal(wrongType.status, 403)
  const pieceNoOrigin = await api.createPiece(new Request('http://local/api/studio/pieces', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...BODY, title: 'Work' }),
  }))
  assert.equal(pieceNoOrigin.status, 403)
})

test('presign answers the web editor shape and never leaks the service ok flag', async () => {
  const response = await http().presign(request('/api/studio/uploads/presign', BODY))
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(await response.json(), PRESIGNED)
})

test('presign failures map to 400 and the rate limit to 429 with retry-after', async () => {
  const rejected = await http({
    service: service({
      presignUpload: async () => {
        throw new FakeRejected('File is 30.0MB; the limit is 25MB')
      },
    }).service,
  }).presign(request('/api/studio/uploads/presign', BODY))
  assert.equal(rejected.status, 400)
  assert.deepEqual(await rejected.json(), { error: 'File is 30.0MB; the limit is 25MB' })

  const limited = await http({
    service: service({ hit: async () => ({ allowed: false, retryAfterSeconds: 42 }) }).service,
  }).presign(request('/api/studio/uploads/presign', BODY))
  assert.equal(limited.status, 429)
  assert.equal(limited.headers.get('retry-after'), '42')
  assert.deepEqual(await limited.json(), { error: 'Too many uploads for now. Try again a little later.' })
})

test('createPiece answers { ok, pieceId } and maps validation and registration errors', async () => {
  const created = await http().createPiece(request('/api/studio/pieces', { ...BODY, title: 'A new work' }))
  assert.equal(created.status, 200)
  assert.deepEqual(await created.json(), { ok: true, pieceId: 'piece-1' })

  const badTitle = await http().createPiece(request('/api/studio/pieces', { ...BODY, title: ' ' }))
  assert.equal(badTitle.status, 400)
  assert.deepEqual(await badTitle.json(), { error: 'Give the work a title' })
})

test('unparseable bodies are 400 and an over-cap body is 413', async () => {
  const api = http()
  const invalid = await api.presign(request('/api/studio/uploads/presign', '{'))
  assert.equal(invalid.status, 400)
  assert.deepEqual(await invalid.json(), { error: 'Invalid JSON' })

  const array = await api.presign(request('/api/studio/uploads/presign', [1, 2, 3]))
  assert.equal(array.status, 400)
  assert.deepEqual(await array.json(), { error: 'Send a JSON object' })

  const huge = await api.presign(new Request('http://local/api/studio/uploads/presign', {
    method: 'POST',
    headers: { origin: 'http://local', 'content-type': 'application/json', 'content-length': '999999' },
    body: JSON.stringify(BODY),
  }))
  assert.equal(huge.status, 413)
  assert.deepEqual(await huge.json(), { error: 'Request body is too large' })
})

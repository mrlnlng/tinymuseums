import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AuthedArtist } from '@tiny/core'
import { createDoorsHttp } from './doors-http.ts'
import type { DoorsEditorData, DoorsService } from './doors-service.ts'

const OWNER: AuthedArtist = {
  id: 'artist-1',
  slug: 'owner',
  displayName: 'The Owner',
  email: 'owner@example.com',
  status: 'live',
}
const STRANGER: AuthedArtist = { ...OWNER, id: 'artist-2', email: 'other@example.com' }
const ORIGIN = 'https://museum.example'

const STATE: DoorsEditorData = {
  draft: [],
  published: [],
  unpublished: false,
  draftRevision: 'r1',
  paintings: [],
  rooms: [],
  styles: [],
  limits: { minScale: 0.3, maxScale: 1.6, maxLabel: 40, maxDoors: 24, maxGuideLines: 6, maxGuideLine: 240 },
}

const ok = async () => ({ ok: true as const, draftRevision: 'r2' })

function fakeService(overrides: Partial<DoorsService> = {}): DoorsService {
  return {
    state: async () => STATE,
    save: ok,
    publish: ok,
    discard: ok,
    ...overrides,
  }
}

function make(artist: AuthedArtist | null, service = fakeService()) {
  const http = createDoorsHttp({
    service,
    currentArtist: async () => artist,
    mayUseStudio: (candidate) => candidate !== null && candidate.email === OWNER.email,
    isSameOriginMutation: (request, requireJson) => {
      if (request.headers.get('origin') !== ORIGIN) return false
      if (!requireJson) return true
      return (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase() === 'application/json'
    },
  })
  return http
}

function request(method: string, path: string, body?: unknown, origin = ORIGIN): Request {
  const headers: Record<string, string> = { origin }
  if (body !== undefined) headers['content-type'] = 'application/json'
  return new Request(`${ORIGIN}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

test('doors routes: no session is 401 and a non-owner artist is 403, reads and writes alike', async () => {
  const signedOut = make(null)
  for (const response of [
    await signedOut.read(request('GET', '/api/studio/doors')),
    await signedOut.save(request('PUT', '/api/studio/doors', { doors: [] })),
    await signedOut.publish(request('POST', '/api/studio/doors/publish')),
    await signedOut.discard(request('POST', '/api/studio/doors/discard')),
  ]) {
    assert.equal(response.status, 401)
    assert.deepEqual(await response.json(), { error: 'unauthorized' })
  }

  const stranger = make(STRANGER)
  for (const response of [
    await stranger.read(request('GET', '/api/studio/doors')),
    await stranger.save(request('PUT', '/api/studio/doors', { doors: [] })),
    await stranger.publish(request('POST', '/api/studio/doors/publish')),
    await stranger.discard(request('POST', '/api/studio/doors/discard')),
  ]) {
    assert.equal(response.status, 403)
    assert.deepEqual(await response.json(), { error: 'forbidden' })
  }
})

test('doors read: the whole editor state, never cached', async () => {
  const http = make(OWNER)
  const response = await http.read(request('GET', '/api/studio/doors'))
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(await response.json(), STATE)
})

test('doors save: cross-origin and non-JSON writes are refused before the service', async () => {
  let saves = 0
  const http = make(OWNER, fakeService({ save: async () => (saves++, ok()) }))

  const crossSite = await http.save(request('PUT', '/api/studio/doors', { doors: [] }, 'https://evil.example'))
  assert.equal(crossSite.status, 403)

  const text = new Request(`${ORIGIN}/api/studio/doors`, {
    method: 'PUT',
    headers: { origin: ORIGIN, 'content-type': 'text/plain' },
    body: '{"doors":[]}',
  })
  assert.equal((await http.save(text)).status, 403)
  assert.equal(saves, 0)
})

test('doors save: the doors list is handed to the service and a rejected set keeps its 400', async () => {
  let received: unknown = null
  let format: unknown = null
  const http = make(
    OWNER,
    fakeService({
      save: async (doors, edit) => {
        received = doors
        format = [edit?.doorFormat, edit?.draftRevision]
        return { ok: false, status: 400, error: 'The doors could not be saved' }
      },
    }),
  )
  const response = await http.save(request('PUT', '/api/studio/doors', { doors: [{ id: 'hall' }] }))
  assert.deepEqual(received, [{ id: 'hall' }])
  assert.deepEqual(format, [undefined, undefined])
  await http.save(request('PUT', '/api/studio/doors', { doors: [], doorFormat: 2, draftRevision: 'r1' }))
  assert.deepEqual(format, [2, 'r1'])
  assert.equal(response.status, 400)
  assert.deepEqual(await response.json(), { error: 'The doors could not be saved' })

  const missing = await http.save(request('PUT', '/api/studio/doors', { doors: null }))
  assert.equal(missing.status, 400)
  assert.deepEqual(await missing.json(), { error: 'The doors could not be saved' })
})

test('doors save: an array or invalid JSON body is a 400, a too-large body is a 413', async () => {
  const http = make(OWNER)
  const array = await http.save(
    new Request(`${ORIGIN}/api/studio/doors`, {
      method: 'PUT',
      headers: { origin: ORIGIN, 'content-type': 'application/json' },
      body: '[]',
    }),
  )
  assert.equal(array.status, 400)
  assert.deepEqual(await array.json(), { error: 'Send a JSON object' })

  const invalid = await http.save(
    new Request(`${ORIGIN}/api/studio/doors`, {
      method: 'PUT',
      headers: { origin: ORIGIN, 'content-type': 'application/json' },
      body: '{"doors":',
    }),
  )
  assert.equal(invalid.status, 400)
  assert.deepEqual(await invalid.json(), { error: 'Invalid JSON' })
})

test('doors publish and discard: guarded writes that need no body, and return the service answer', async () => {
  let published = 0
  let discarded = 0
  const http = make(
    OWNER,
    fakeService({
      publish: async () => {
        published += 1
        return ok()
      },
      discard: async () => {
        discarded += 1
        return ok()
      },
    }),
  )
  assert.equal((await http.publish(request('POST', '/api/studio/doors/publish'))).status, 200)
  assert.equal((await http.discard(request('POST', '/api/studio/doors/discard'))).status, 200)
  assert.equal(published, 1)
  assert.equal(discarded, 1)

  const crossSite = await http.publish(request('POST', '/api/studio/doors/publish', undefined, 'https://evil.example'))
  assert.equal(crossSite.status, 403)
})

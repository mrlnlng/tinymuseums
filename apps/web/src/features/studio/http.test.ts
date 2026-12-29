import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AuthedArtist } from '@tiny/core'
import { createStudioHttp, type StudioRouteContext } from './http.ts'
import type { StudioOverview, StudioService } from './service.ts'

const OWNER: AuthedArtist = {
  id: 'artist-1',
  slug: 'owner',
  displayName: 'The Owner',
  email: 'owner@example.com',
  status: 'live',
}
const STRANGER: AuthedArtist = { ...OWNER, id: 'artist-2', email: 'other@example.com' }
const ORIGIN = 'https://museum.example'

const OVERVIEW: StudioOverview = {
  artist: { id: OWNER.id, name: OWNER.displayName, slug: OWNER.slug, email: OWNER.email, status: OWNER.status },
  hidden: false,
  waiting: { total: 0, locations: [], doors: false },
  counts: { paintings: 0, hanging: 0, storage: 0, emptyFrames: 0, missingDetails: 0, wallViews: 0, openBugs: 0 },
  rooms: [],
  needsLook: { emptyFrames: [], paintings: [] },
  links: {
    overview: '/studio',
    upload: '/studio/paintings?id=new',
    hang: '/studio/hang',
    doors: '/studio/doors',
    paintings: '/studio/paintings',
    visits: '/studio/metrics?show=visitors',
    analytics: '/studio/metrics?show=art',
    guestboard: '/studio/guestboard',
    bugs: '/studio/bugs',
    performance: '/studio/metrics?show=community',
    museum: '/museum',
    webStudio: '/studio',
  },
}

const ok = async () => ({ ok: true as const })

function fakeService(overrides: Partial<StudioService> = {}): StudioService {
  const service: StudioService = {
    session: (artist) => ({ id: artist.id, name: artist.displayName, slug: artist.slug, email: artist.email, status: artist.status }),
    overview: async () => OVERVIEW,
    signIn: async () => ({ ok: true, token: 'token', expiresAt: new Date(), artist: OWNER }),
    signOut: async () => {},
    updatePiece: ok,
    deletePiece: ok,
    publish: async () => ({ ok: true, checks: [] }),
    unpublish: ok,
    createCode: async () => ({ ok: true, token: 'qr-token' }),
    deleteCode: ok,
    listGuestNotes: async () => ({ notes: [], nextCursor: null }),
    hideGuestNote: ok,
    setBugReportResolved: ok,
    placePainting: async () => ({ ok: true, label: 'The Hall' }),
    nudgeInRow: ok,
    publishLocation: async () => ({ ok: true, label: 'The Hall' }),
    discardLocation: ok,
    saveDoors: async () => ({ ok: true, draftRevision: 'r2' }),
    publishDoors: async () => ({ ok: true, draftRevision: 'r2' }),
    discardDoors: async () => ({ ok: true, draftRevision: 'r2' }),
    publishAll: ok,
  }
  return { ...service, ...overrides }
}

interface Harness {
  http: ReturnType<typeof createStudioHttp>
  cookies: string[]
  cleared: { value: number }
}

function make(artist: AuthedArtist | null, service = fakeService()): Harness {
  const cookies: string[] = []
  const cleared = { value: 0 }
  const http = createStudioHttp({
    service,
    currentArtist: async () => artist,
    mayUseStudio: (candidate) => candidate !== null && candidate.email === OWNER.email,
    isSameOriginMutation: (request, requireJson) => {
      if (request.headers.get('origin') !== ORIGIN) return false
      if (!requireJson) return true
      return (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase() === 'application/json'
    },
    clientIp: () => '1.2.3.4',
    setSessionCookie: async (token) => {
      cookies.push(token)
    },
    clearSessionCookie: async () => {
      cleared.value += 1
    },
    sessionToken: async () => 'old-token',
  })
  return { http, cookies, cleared }
}

function request(method: string, path: string, body?: unknown): Request {
  const headers: Record<string, string> = { origin: ORIGIN }
  if (body !== undefined) headers['content-type'] = 'application/json'
  return new Request(`${ORIGIN}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

function context(params: Record<string, string>): StudioRouteContext {
  return { params: Promise.resolve(params) }
}

/** Every protected route, called with a request that passes the origin/JSON guard. */
function protectedRoutes(h: Harness): Array<{ name: string; status?: number; call: () => Promise<Response> }> {
  return [
    { name: 'session', call: () => h.http.session(request('GET', '/api/studio/session')) },
    { name: 'overview', call: () => h.http.overview(request('GET', '/api/studio/overview')) },
    { name: 'updatePiece', call: () => h.http.updatePiece(request('PUT', '/api/studio/pieces/p1', { title: 'x' }), context({ id: 'p1' })) },
    { name: 'deletePiece', call: () => h.http.deletePiece(request('DELETE', '/api/studio/pieces/p1'), context({ id: 'p1' })) },
    { name: 'publish', call: () => h.http.publish(request('POST', '/api/studio/publish')) },
    { name: 'unpublish', call: () => h.http.unpublish(request('POST', '/api/studio/unpublish')) },
    { name: 'publishAll', call: () => h.http.publishAll(request('POST', '/api/studio/publish-all')) },
    { name: 'createCode', status: 201, call: () => h.http.createCode(request('POST', '/api/studio/codes', { placement: 'hall' })) },
    { name: 'deleteCode', call: () => h.http.deleteCode(request('DELETE', '/api/studio/codes/t1'), context({ token: 't1' })) },
    { name: 'listGuestNotes', call: () => h.http.listGuestNotes(request('GET', '/api/studio/guestboard?cursor=c1')) },
    { name: 'deleteGuestNote', call: () => h.http.deleteGuestNote(request('DELETE', '/api/studio/guestboard/n1'), context({ id: 'n1' })) },
    { name: 'setBugResolved', call: () => h.http.setBugResolved(request('POST', '/api/studio/bugs/b1/resolved', { resolved: true }), context({ id: 'b1' })) },
    { name: 'place', call: () => h.http.place(request('POST', '/api/studio/locations/place', { id: 'p1', target: 'hall|end' })) },
    { name: 'nudge', call: () => h.http.nudge(request('POST', '/api/studio/locations/nudge', { location: 'hall', id: 'p1', by: 'up' })) },
    { name: 'publishLocation', call: () => h.http.publishLocation(request('POST', '/api/studio/locations/publish', { location: 'hall' })) },
    { name: 'discardLocation', call: () => h.http.discardLocation(request('POST', '/api/studio/locations/discard', { location: 'hall' })) },
    { name: 'saveDoors', call: () => h.http.saveDoors(request('PUT', '/api/studio/doors', { doors: [] })) },
    { name: 'publishDoors', call: () => h.http.publishDoors(request('POST', '/api/studio/doors/publish')) },
    { name: 'discardDoors', call: () => h.http.discardDoors(request('POST', '/api/studio/doors/discard')) },
  ]
}

test('every protected Studio route answers 401 without a session', async () => {
  for (const route of protectedRoutes(make(null))) {
    const response = await route.call()
    assert.equal(response.status, 401, route.name)
    assert.deepEqual(await response.json(), { error: 'unauthorized' }, route.name)
  }
})

test('every protected Studio route answers 403 for a signed-in artist who is not the owner', async () => {
  for (const route of protectedRoutes(make(STRANGER))) {
    const response = await route.call()
    assert.equal(response.status, 403, route.name)
    assert.deepEqual(await response.json(), { error: 'forbidden' }, route.name)
  }
})

test('every protected Studio route works for the owner', async () => {
  const h = make(OWNER)
  for (const route of protectedRoutes(h)) {
    const response = await route.call()
    assert.equal(response.status, route.status ?? 200, `${route.name}: ${await response.clone().text()}`)
  }
})

test('GET /api/studio/session returns the artist, not the session token', async () => {
  const response = await make(OWNER).http.session(request('GET', '/api/studio/session'))
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), {
    artist: { id: 'artist-1', name: 'The Owner', slug: 'owner', email: 'owner@example.com', status: 'live' },
  })
})

test('GET /api/studio/overview returns the shared overview and its links', async () => {
  const response = await make(OWNER).http.overview(request('GET', '/api/studio/overview'))
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.artist.name, 'The Owner')
  assert.equal(body.counts.paintings, 0)
  assert.equal(body.links.upload, '/studio/paintings?id=new')
})

test('sign-in sets the session cookie and returns the artist', async () => {
  const h = make(null)
  const response = await h.http.signIn(request('POST', '/api/studio/sign-in', { email: 'owner@example.com', password: 'secret' }))
  assert.equal(response.status, 200)
  assert.deepEqual(h.cookies, ['token'])
  assert.equal((await response.json()).artist.id, 'artist-1')
})

test('sign-out destroys and clears the cookie without needing a live session', async () => {
  const h = make(null)
  const response = await h.http.signOut(request('POST', '/api/studio/sign-out'))
  assert.equal(response.status, 200)
  assert.equal(h.cleared.value, 1)
})

test('a service failure keeps its status and message', async () => {
  const service = fakeService({ updatePiece: async () => ({ ok: false, status: 404, error: 'That painting no longer exists' }) })
  const response = await make(OWNER, service).http.updatePiece(
    request('PUT', '/api/studio/pieces/gone', { title: 'x' }),
    context({ id: 'gone' }),
  )
  assert.equal(response.status, 404)
  assert.deepEqual(await response.json(), { error: 'That painting no longer exists' })
})

test('mutating routes refuse a cross-origin request and a non-JSON body', async () => {
  const h = make(OWNER)
  const crossSite = new Request(`${ORIGIN}/api/studio/publish-all`, { method: 'POST', headers: { origin: 'https://evil.example' } })
  assert.equal((await h.http.publishAll(crossSite)).status, 403)

  const textBody = new Request(`${ORIGIN}/api/studio/codes`, {
    method: 'POST',
    headers: { origin: ORIGIN, 'content-type': 'text/plain' },
    body: '{"placement":"hall"}',
  })
  assert.equal((await h.http.createCode(textBody)).status, 403)
})

test('a JSON route answers 400 for invalid JSON and for a missing required value', async () => {
  const h = make(OWNER)
  const broken = new Request(`${ORIGIN}/api/studio/codes`, {
    method: 'POST',
    headers: { origin: ORIGIN, 'content-type': 'application/json' },
    body: '{',
  })
  assert.equal((await h.http.createCode(broken)).status, 400)

  const service = fakeService({ createCode: async () => ({ ok: false, status: 400, error: 'Give the code a place' }) })
  const empty = await make(OWNER, service).http.createCode(request('POST', '/api/studio/codes', { placement: '' }))
  assert.equal(empty.status, 400)
})

test('a failed publish includes the checklist', async () => {
  const checks = [{ code: 'min_pieces', label: 'At least 3 works', ok: false, detail: '1 uploaded' }]
  const service = fakeService({ publish: async () => ({ ok: false, status: 400, error: 'Not quite ready — see the checklist', checks }) })
  const response = await make(OWNER, service).http.publish(request('POST', '/api/studio/publish'))
  assert.equal(response.status, 400)
  assert.deepEqual(await response.json(), { error: 'Not quite ready — see the checklist', checks })
})

test('the route context supplies the painting id and the bug resolved flag', async () => {
  const seen: Array<{ id: string; resolved?: boolean }> = []
  const service = fakeService({
    updatePiece: async (_artist, input) => {
      seen.push({ id: input.id })
      return { ok: true }
    },
    setBugReportResolved: async (id, resolved) => {
      seen.push({ id, resolved })
      return { ok: true }
    },
  })
  const h = make(OWNER, service)
  await h.http.updatePiece(request('PUT', '/api/studio/pieces/p1', { title: 'x' }), context({ id: 'p1' }))
  await h.http.setBugResolved(request('POST', '/api/studio/bugs/b1/resolved', { resolved: true }), context({ id: 'b1' }))
  assert.deepEqual(seen, [{ id: 'p1' }, { id: 'b1', resolved: true }])
})

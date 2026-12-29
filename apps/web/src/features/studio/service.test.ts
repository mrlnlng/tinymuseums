import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AuthedArtist } from '@tiny/core'
import { createStudioService } from './service.ts'

type Deps = Parameters<typeof createStudioService>[0]
type Core = Deps['core']

const OWNER: AuthedArtist = {
  id: 'artist-1',
  slug: 'owner',
  displayName: 'The Owner',
  email: 'owner@example.com',
  status: 'live',
}

const EXPIRES = new Date('2030-01-01T00:00:00Z')

function fakeCore(overrides: Partial<Record<keyof Core, unknown>> = {}): Core {
  const base = {
    hitForVisitor: async () => ({ allowed: true, retryAfterSeconds: 0 }),
    queryOne: async () => null,
    query: async () => [{ id: 'piece-1' }],
    verifyPassword: async () => true,
    createSession: async () => ({ token: 'new-token', expiresAt: EXPIRES }),
    destroySession: async () => {},
    deletePiece: async () => {},
    publishArtist: async () => ({ passed: true, checks: [] }),
    republishArtist: async () => {},
    unpublishArtist: async () => {},
    ensureQrToken: async () => 'qr-token',
    revokeQrToken: async () => {},
    hideGuestNote: async () => {},
    listGuestNotes: async () => ({ notes: [], nextCursor: null }),
    setBugReportResolved: async () => {},
    placePainting: async () => ({ ok: true }),
    locationStates: async () => [],
    nudgeInRow: async () => ({ ok: true }),
    publishLocation: async () => true,
    discardLocation: async () => ({ ok: true }),
    saveDoorsDraft: async () => ({ ok: true, draftRevision: 'r2' }),
    publishDoors: async () => 'r3',
    discardDoors: async () => 'r4',
    doorsState: async () => ({ draft: [], published: [], unpublished: false }),
    getGallery: async () => ({ arranged: [], storage: [] }),
    piecesById: async () => [],
    analyticsFor: async () => ({ displayViews: 0, pieceViews: 0, inquiries: 0, followers: 0, scansByPlacement: [], topPieces: [] }),
    countOpenBugReports: async () => 0,
  }
  return { ...base, ...overrides } as unknown as Core
}

function make(overrides: Partial<Record<keyof Core, unknown>> = {}, deps: Partial<Deps> = {}) {
  return createStudioService({
    core: fakeCore(overrides),
    isHttpUrl: (value) => /^https?:\/\//i.test(value),
    checkPasswordRateLimit: async () => false,
    hallOwnerEmail: 'owner@example.com',
    ...deps,
  })
}

const signInRow = {
  ...OWNER,
  password_hash: 'hash',
}

test('sign-in accepts the hall owner and never returns the password hash', async () => {
  const service = make({ queryOne: async () => signInRow })
  const result = await service.signIn({ email: ' Owner@Example.com ', password: 'secret', ip: '1.2.3.4' })
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.token, 'new-token')
  assert.deepEqual(result.artist, OWNER)
  assert.equal('password_hash' in result.artist, false)
})

test('the Studio guest-board read keeps the web page’s 50-per-page cursor query', async () => {
  let seen: { limit: number; cursor: string | null } | undefined
  const service = make({
    listGuestNotes: async (options: { limit: number; cursor: string | null }) => {
      seen = options
      return { notes: [], nextCursor: null }
    },
  })
  await service.listGuestNotes({ cursor: 'cursor-1' })
  assert.deepEqual(seen, { limit: 50, cursor: 'cursor-1' })
})

test('sign-in refuses a wrong password (401) and a non-owner artist (403)', async () => {
  const wrong = await make({ queryOne: async () => signInRow, verifyPassword: async () => false }).signIn({
    email: 'owner@example.com',
    password: 'nope',
    ip: null,
  })
  assert.equal(wrong.ok, false)
  if (!wrong.ok) assert.equal(wrong.status, 401)

  const stranger = await make({
    queryOne: async () => ({ ...signInRow, id: 'artist-2', email: 'someone@example.com' }),
  }).signIn({ email: 'someone@example.com', password: 'secret', ip: null })
  assert.equal(stranger.ok, false)
  if (!stranger.ok) assert.equal(stranger.status, 403)
})

test('sign-in is rate limited by IP and by email', async () => {
  const byIp = await make({ hitForVisitor: async () => ({ allowed: false, retryAfterSeconds: 60 }) }).signIn({
    email: 'owner@example.com',
    password: 'secret',
    ip: '1.2.3.4',
  })
  assert.equal(byIp.ok, false)
  if (!byIp.ok) assert.equal(byIp.status, 429)

  const byEmail = await make({}, { checkPasswordRateLimit: async () => true }).signIn({
    email: 'owner@example.com',
    password: 'secret',
    ip: '1.2.3.4',
  })
  assert.equal(byEmail.ok, false)
  if (!byEmail.ok) assert.equal(byEmail.status, 429)
})

test('updatePiece validates title and links before touching the database', async () => {
  const service = make({ query: async () => [{ id: 'piece-1' }] })

  const noTitle = await service.updatePiece(OWNER, {
    id: 'piece-1',
    title: '  ',
    description: '',
    shopUrl: null,
    wallpaperUrl: null,
  })
  assert.equal(noTitle.ok, false)
  if (!noTitle.ok) assert.equal(noTitle.status, 400)

  const badShop = await service.updatePiece(OWNER, {
    id: 'piece-1',
    title: 'A work',
    description: 'Description',
    shopUrl: 'javascript:alert(1)',
    wallpaperUrl: null,
  })
  assert.equal(badShop.ok, false)

  assert.deepEqual(
    await service.updatePiece(OWNER, {
      id: 'piece-1',
      title: ' A work ',
      description: ' Description ',
      shopUrl: 'https://shop.example/work',
      wallpaperUrl: '',
    }),
    { ok: true },
  )
})

test('updatePiece reports a painting that is gone as 404', async () => {
  const service = make({ query: async () => [] })
  const result = await service.updatePiece(OWNER, {
    id: 'piece-1',
    title: 'A work',
    description: '',
    shopUrl: null,
    wallpaperUrl: null,
  })
  assert.equal(result.ok, false)
  if (!result.ok) assert.equal(result.status, 404)
})

test('createCode rejects an empty and a duplicate placement, and returns a token otherwise', async () => {
  const service = make({ queryOne: async () => null })
  assert.deepEqual(await service.createCode(OWNER, ' '), { ok: false, status: 400, error: 'Give the code a place' })

  const duplicate = await make({ queryOne: async () => ({ token: 'old' }) }).createCode(OWNER, 'hall')
  assert.equal(duplicate.ok, false)
  if (!duplicate.ok) assert.equal(duplicate.status, 409)

  const created = await service.createCode(OWNER, 'hall')
  assert.deepEqual(created, { ok: true, token: 'qr-token' })
})

test('placePainting maps row and frame targets, and rejects an unknown location', async () => {
  const calls: unknown[] = []
  const states = [
    { id: 'hall', label: 'The Hall', kind: 'row' },
    { id: 'atelier', label: 'The Atelier', kind: 'spots' },
  ]
  const service = make({
    locationStates: async () => states,
    placePainting: async (_id: string, target: unknown) => {
      calls.push(target)
      return { ok: true }
    },
  })

  assert.deepEqual(await service.placePainting('piece-1', 'hall|end'), { ok: true, label: 'The Hall' })
  assert.deepEqual(calls.at(-1), { location: 'hall', after: null })

  assert.deepEqual(await service.placePainting('piece-1', 'hall|piece-2'), { ok: true, label: 'The Hall' })
  assert.deepEqual(calls.at(-1), { location: 'hall', after: 'piece-2' })

  assert.deepEqual(await service.placePainting('piece-1', 'atelier|bruce.left'), { ok: true, label: 'The Atelier' })
  assert.deepEqual(calls.at(-1), { location: 'atelier', spot: 'bruce.left' })

  assert.deepEqual(await service.placePainting('piece-1', 'nowhere|end'), {
    ok: false,
    status: 400,
    error: 'Choose where it should hang',
  })
})

test('publishAll publishes every waiting location, then the doors', async () => {
  const published: string[] = []
  let doorsPublished = false
  const service = make({
    locationStates: async () => [
      { id: 'hall', label: 'The Hall', unpublished: true },
      { id: 'atelier', label: 'The Atelier', unpublished: false },
    ],
    publishLocation: async (location: string) => {
      published.push(location)
      return true
    },
    doorsState: async () => ({ draft: [], published: [], unpublished: true }),
    publishDoors: async () => {
      doorsPublished = true
    },
  })

  assert.deepEqual(await service.publishAll(), { ok: true })
  assert.deepEqual(published, ['hall'])
  assert.equal(doorsPublished, true)
})

test('publishAll stops at the first location that will not publish', async () => {
  const service = make({
    locationStates: async () => [
      { id: 'hall', label: 'The Hall', unpublished: true },
      { id: 'atelier', label: 'The Atelier', unpublished: true },
    ],
    publishLocation: async (location: string) => location !== 'hall',
  })
  const result = await service.publishAll()
  assert.equal(result.ok, false)
  if (!result.ok) assert.equal(result.error, 'Could not publish The Hall')
})

test('a failed publish returns the checklist and does not republish', async () => {
  let republished = false
  const checks = [{ code: 'min_pieces', label: 'At least 3 works', ok: false, detail: '1 uploaded' }]
  const service = make({
    publishArtist: async () => ({ passed: false, checks }),
    republishArtist: async () => {
      republished = true
    },
  })
  const result = await service.publish(OWNER)
  assert.equal(result.ok, false)
  if (!result.ok) {
    assert.equal(result.status, 400)
    assert.deepEqual(result.checks, checks)
  }
  assert.equal(republished, false)
})

test('saveDoors refuses a non-list and passes a valid list through', async () => {
  assert.deepEqual(await make().saveDoors({ nope: true }), {
    ok: false,
    status: 400,
    error: 'Send the doors as a list',
  })
  assert.deepEqual(await make().saveDoors([]), { ok: true, draftRevision: 'r2' })
})

test('session returns the artist shape the Studio shell reads', () => {
  assert.deepEqual(make().session(OWNER), {
    id: 'artist-1',
    name: 'The Owner',
    slug: 'owner',
    email: 'owner@example.com',
    status: 'live',
  })
})

test('overview composes the web overview counts, drafts, status and links', async () => {
  const piece = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    title: id.toUpperCase(),
    description: 'A long enough description for the wall.',
    orderIndex: 1,
    shopUrl: 'https://shop.example/' + id,
    wallpaperUrl: null,
    status: 'ready',
    error: null,
    imageUrl: 'https://media.example/' + id + '.png',
    aspect: 0.75,
    framed: true,
    ...extra,
  })
  const service = make({
    getGallery: async () => ({
      arranged: [piece('p1'), piece('p2', { shopUrl: null, description: 'Too short' })],
      storage: [piece('p3')],
    }),
    locationStates: async () => [
      { id: 'hall', label: 'The hall', kind: 'row', spots: [], row: ['p1'], liveRow: [], unpublished: true },
      {
        id: 'atelier',
        label: 'The fashion area',
        kind: 'spots',
        spots: [
          { id: 'bruce.left', label: 'Bruce’s Chronicles · left frame', pieceId: 'p2', livePieceId: null },
          { id: 'bruce.right', label: 'Bruce’s Chronicles · right frame', pieceId: null, livePieceId: null },
        ],
        row: [],
        liveRow: [],
        unpublished: false,
      },
    ],
    doorsState: async () => ({
      draft: [{ room: 'hall' }, { room: 'pond' }],
      published: [],
      unpublished: true,
    }),
    analyticsFor: async () => ({ displayViews: 42, pieceViews: 7, inquiries: 1, followers: 2, scansByPlacement: [], topPieces: [] }),
    countOpenBugReports: async () => 3,
  })

  const overview = await service.overview(OWNER)
  assert.equal(overview.hidden, false)
  assert.deepEqual(overview.counts, {
    paintings: 3,
    hanging: 2,
    storage: 1,
    emptyFrames: 1,
    missingDetails: 1,
    wallViews: 42,
    openBugs: 3,
  })
  assert.equal(overview.waiting.total, 2)
  assert.deepEqual(overview.waiting.locations, [{ id: 'hall', label: 'The hall', href: '/studio/hang?room=hall' }])
  assert.equal(overview.waiting.doors, true)
  assert.deepEqual(overview.rooms.map((room) => [room.id, room.paintings, room.frames, room.emptyFrames, room.doors]), [
    ['hall', 1, 0, 0, 1],
    ['atelier', 1, 2, 1, 0],
    ['pond', 0, 0, 0, 1],
  ])
  assert.deepEqual(overview.rooms[0].preview.map((work) => work.id), ['p1'])
  assert.deepEqual(overview.rooms[1].preview.map((work) => work.spotId), ['bruce.left', 'bruce.right'])
  assert.equal(overview.rooms[1].preview[1].id, null)
  assert.deepEqual(overview.needsLook.emptyFrames.map((frame) => frame.spotId), ['bruce.right'])
  assert.deepEqual(overview.needsLook.paintings.map((work) => [work.id, work.problems]), [
    ['p2', ['no shop link', 'description too short']],
    ['p3', ['in storage']],
  ])
  assert.equal(overview.links.upload, '/studio/paintings?id=new')
  assert.equal(overview.links.analytics, '/studio/metrics?show=art')
})

test('overview hides the artist wall until the artist is live', async () => {
  const overview = await make().overview({ ...OWNER, status: 'draft' })
  assert.equal(overview.hidden, true)
  assert.equal(overview.counts.paintings, 0)
})

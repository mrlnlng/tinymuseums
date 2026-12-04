import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AuthedArtist, LocationState } from '@tiny/core'
import { createPaintingsHttp } from './paintings-http.ts'
import { createPaintingsService, paintingCounts } from './paintings-service.ts'

type Deps = Parameters<typeof createPaintingsService>[0]
type Core = Deps['core']

interface GalleryPiece {
  id: string
  title: string
  description: string
  orderIndex: number
  shopUrl: string | null
  wallpaperUrl: string | null
  status: string | null
  error: string | null
  imageUrl: string | null
  aspect: number | null
  framed: boolean
}

const OWNER: AuthedArtist = {
  id: 'artist-1',
  slug: 'owner',
  displayName: 'The Owner',
  email: 'owner@example.com',
  status: 'live',
}

function piece(over: Partial<GalleryPiece> & { id: string; title: string }): GalleryPiece {
  return {
    description: 'A long enough story about the work.',
    orderIndex: 0,
    shopUrl: 'https://shop.example/work',
    wallpaperUrl: null,
    status: 'ready',
    error: null,
    imageUrl: `/pieces/${over.id}.png`,
    aspect: 0.75,
    framed: true,
    ...over,
  }
}

const STATES: LocationState[] = [
  {
    id: 'hall',
    label: 'The hall',
    kind: 'row',
    spots: [],
    row: ['piece-hung'],
    liveRow: ['piece-hung'],
    unpublished: false,
  },
  {
    id: 'atelier',
    label: 'The fashion area',
    kind: 'spots',
    spots: [
      { id: 'bruce.left', label: 'Left frame', pieceId: null, livePieceId: null },
      { id: 'bruce.right', label: 'Right frame', pieceId: 'piece-a', livePieceId: null },
    ],
    row: [],
    liveRow: [],
    unpublished: true,
  },
]

/** The same wording the core's whereHung uses. */
function whereHung(states: readonly LocationState[], id: string): string | null {
  for (const state of states) {
    const spot = state.spots.find((candidate) => candidate.pieceId === id)
    if (spot) return `${state.label} · ${spot.label}`
    const at = state.row.indexOf(id)
    if (at >= 0) return `${state.label} · number ${at + 1} of ${state.row.length}`
  }
  return null
}

const WORKS: GalleryPiece[] = [
  piece({ id: 'piece-a', title: 'Alpha', orderIndex: 1, wallpaperUrl: 'https://wall.example/a' }),
  piece({ id: 'piece-hung', title: 'Hung', orderIndex: 2 }),
  piece({ id: 'piece-processing', title: 'Processing', orderIndex: 0, status: 'processing', imageUrl: null, aspect: null }),
  piece({ id: 'piece-failed', title: 'Failed', orderIndex: 0, status: 'failed', error: 'unreadable image' }),
  piece({ id: 'piece-noshop', title: 'No shop', orderIndex: 0, shopUrl: null }),
  piece({ id: 'piece-storage', title: 'Storage', orderIndex: 0 }),
]

function make(paintings: GalleryPiece[] = WORKS) {
  const calls: string[] = []
  const core = {
    getGallery: async (artistId: string) => {
      calls.push(`gallery:${artistId}`)
      return {
        arranged: paintings.filter((p) => p.orderIndex > 0),
        storage: paintings.filter((p) => p.orderIndex === 0),
      }
    },
    locationStates: async () => {
      calls.push('states')
      return STATES
    },
    whereHung,
  }
  const service = createPaintingsService({ core: core as unknown as Core })
  return { service, calls }
}

test('the library keeps the web order, tags, and placement text', async () => {
  const { service, calls } = make()
  const library = await service.library(OWNER)
  assert.deepEqual(calls.sort(), ['gallery:artist-1', 'states'])
  assert.deepEqual(library.paintings.map((p) => p.id), [
    'piece-a',
    'piece-hung',
    'piece-processing',
    'piece-failed',
    'piece-noshop',
    'piece-storage',
  ])
  const byId = new Map(library.paintings.map((p) => [p.id, p]))
  assert.equal(byId.get('piece-a')?.tag, 'fashion area')
  assert.equal(byId.get('piece-a')?.tagKind, 'live')
  assert.equal(byId.get('piece-a')?.placementTarget, 'atelier|bruce.right')
  assert.equal(byId.get('piece-hung')?.tag, 'hall')
  assert.equal(byId.get('piece-hung')?.placementTarget, 'hall|here')
  assert.equal(byId.get('piece-processing')?.tag, 'processing')
  assert.equal(byId.get('piece-processing')?.tagKind, 'new')
  assert.equal(byId.get('piece-failed')?.tag, 'rejected')
  assert.equal(byId.get('piece-noshop')?.tag, 'no shop link')
  assert.equal(byId.get('piece-storage')?.tag, 'storage')
  assert.equal(byId.get('piece-storage')?.placementTarget, 'none')
  assert.equal(library.titles.get('piece-a'), 'Alpha')
  assert.deepEqual(paintingCounts(library.paintings), {
    total: 6,
    ready: 4,
    processing: 1,
    failed: 1,
    hanging: 2,
    storage: 2,
  })
})

test('one painting carries every place it could hang, in the PlacePicker order', async () => {
  const { service } = make()
  const detail = await service.detail(OWNER, 'piece-storage')
  assert.ok(detail)
  assert.equal(detail.placement.current, 'none')
  assert.equal(detail.placement.where, null)
  assert.deepEqual(detail.placement.options.map((option) => option.target), [
    'none',
    'hall|end',
    'hall|piece-hung',
    'atelier|bruce.left',
    'atelier|bruce.right',
  ])
  assert.equal(detail.placement.options[0].current, true)
  assert.match(detail.placement.options[2].label, /after “Hung”/)
  assert.match(detail.placement.options[3].label, /empty/)
  assert.match(detail.placement.options[4].label, /replaces “Alpha”/)
})

test('a processing painting only offers "not hung", and a stranger gets no detail', async () => {
  const { service } = make()
  const detail = await service.detail(OWNER, 'piece-processing')
  assert.ok(detail)
  assert.deepEqual(detail.placement.options.map((option) => option.target), ['none'])
  assert.equal(await service.detail(OWNER, 'someone-elses'), null)
})

test('the read route gates on the artist session before returning the list or one painting', async () => {
  const { service } = make()
  const unauthenticated = createPaintingsHttp({
    service,
    currentArtist: async () => null,
    mayUseStudio: () => false,
  })
  const denied = createPaintingsHttp({
    service,
    currentArtist: async () => ({ ...OWNER, email: 'other@example.com' }),
    mayUseStudio: () => false,
  })
  const allowed = createPaintingsHttp({
    service,
    currentArtist: async () => OWNER,
    mayUseStudio: () => true,
  })

  assert.equal((await unauthenticated.list(new Request('http://local/api/studio/paintings'))).status, 401)
  assert.equal((await denied.list(new Request('http://local/api/studio/paintings'))).status, 403)

  const list = await allowed.list(new Request('http://local/api/studio/paintings'))
  assert.equal(list.status, 200)
  assert.equal(list.headers.get('cache-control'), 'private, no-store')
  const body = (await list.json()) as { paintings: unknown[] }
  assert.equal(body.paintings.length, 6)

  const one = await allowed.read(new Request('http://local/api/studio/paintings/piece-a'), {
    params: Promise.resolve({ id: 'piece-a' }),
  })
  assert.equal(one.status, 200)
  const detail = (await one.json()) as { painting: { id: string }; placement: { where: string } }
  assert.equal(detail.painting.id, 'piece-a')
  assert.equal(detail.placement.where, 'The fashion area · Right frame')

  const missing = await allowed.read(new Request('http://local/api/studio/paintings/nope'), {
    params: Promise.resolve({ id: 'nope' }),
  })
  assert.equal(missing.status, 404)
  assert.equal((await missing.json()).error, 'That painting no longer exists')
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AuthedArtist, LocationState } from '@tiny/core'
import { createHangHttp } from './hang-http.ts'
import { createHangService, roomFor, storageHint, type GalleryPiece } from './hang-service.ts'

type Deps = Parameters<typeof createHangService>[0]
type Core = Deps['core']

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
    row: ['piece-hung', 'piece-other'],
    liveRow: ['piece-hung'],
    unpublished: true,
  },
  {
    id: 'atelier',
    label: 'The fashion area',
    kind: 'spots',
    spots: [
      { id: 'bruce.left', label: "Bruce's Chronicles · left frame", pieceId: 'piece-processing-here', livePieceId: null },
      { id: 'bruce.right', label: "Bruce's Chronicles · right frame", pieceId: 'piece-a', livePieceId: 'piece-a' },
    ],
    row: [],
    liveRow: [],
    unpublished: false,
  },
]

const OWN: GalleryPiece[] = [
  piece({ id: 'piece-a', title: 'Alpha', orderIndex: 1 }),
  piece({ id: 'piece-hung', title: 'Hung', orderIndex: 2 }),
  piece({ id: 'piece-storage', title: 'Storage', orderIndex: 0 }),
  piece({ id: 'piece-noshop', title: 'No shop', orderIndex: 0, shopUrl: null }),
  piece({ id: 'piece-processing', title: 'Processing', orderIndex: 0, status: 'processing', imageUrl: null, aspect: null }),
]

/** Another artist's painting that already hangs in the hall: the board must still show its plaque. */
const OTHER: GalleryPiece[] = [
  piece({ id: 'piece-other', title: 'Other', orderIndex: 0 }),
  piece({ id: 'piece-processing-here', title: 'Processing here', orderIndex: 0, status: 'processing', imageUrl: null, aspect: null }),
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

function make(states: LocationState[] = STATES) {
  const calls: string[] = []
  const core = {
    getGallery: async (artistId: string) => {
      calls.push(`gallery:${artistId}`)
      return { arranged: OWN.filter((p) => p.orderIndex > 0), storage: OWN.filter((p) => p.orderIndex === 0) }
    },
    locationStates: async () => {
      calls.push('states')
      return states
    },
    piecesById: async (ids: string[]) => {
      calls.push(`pieces:${[...ids].sort().join(',')}`)
      return OTHER.filter((p) => ids.includes(p.id))
    },
    whereHung,
  }
  const service = createHangService({ core: core as unknown as Core })
  return { service, calls }
}

test('the hall board shows its row and the tray, storage before paintings hanging elsewhere', async () => {
  const { service } = make()
  const board = await service.board(OWNER, 'hall')
  assert.ok(board)
  assert.equal(board.state.id, 'hall')
  assert.deepEqual(board.states.map((state) => state.id), ['hall', 'atelier'])
  assert.deepEqual(Object.keys(board.works).sort(), [
    'piece-a',
    'piece-hung',
    'piece-noshop',
    'piece-other',
    'piece-storage',
  ])
  assert.equal(board.works['piece-a'].elsewhere, 'The fashion area')
  assert.equal(board.works['piece-storage'].elsewhere, null)
  assert.equal(board.works['piece-other'].elsewhere, null, 'on this wall, so not elsewhere')
  assert.equal(board.works['piece-a'].aspect, 0.75)
  assert.deepEqual(board.tray.map((work) => work.id), ['piece-storage', 'piece-noshop', 'piece-a'])
})

test('a spots room keeps its frames and shows a processing painting that already hangs here', async () => {
  const { service } = make()
  const board = await service.board(OWNER, 'atelier')
  assert.ok(board)
  assert.equal(board.state.kind, 'spots')
  assert.equal(board.state.spots[0].pieceId, 'piece-processing-here')
  assert.equal(board.works['piece-processing-here'].title, 'Processing here')
  assert.equal(board.works['piece-hung'].elsewhere, 'The hall')
  assert.deepEqual(board.tray.map((work) => work.id), ['piece-storage', 'piece-noshop', 'piece-hung', 'piece-other'])
  assert.equal(storageHint(board.state), 'Drag one onto a frame to swap it in.')
  assert.equal(
    storageHint({ kind: 'spots', spots: [{ id: 'bruce.left', label: 'Left', pieceId: null, livePieceId: null }] }),
    'Drag one onto a frame, or click it and choose a frame.',
  )
})

test('an unknown room opens the first location, as the page falls back, and no locations is null', async () => {
  const { service } = make()
  assert.equal((await service.board(OWNER, 'nowhere'))?.state.id, 'hall')
  assert.equal((await service.board(OWNER))?.state.id, 'hall')
  assert.equal(roomFor(STATES, 'atelier')?.id, 'atelier')
  assert.equal(await make([]).service.board(OWNER, 'hall'), null)
})

test('the read route gates on the artist session, then answers the requested room', async () => {
  const { service, calls } = make()
  const unauthenticated = createHangHttp({ service, currentArtist: async () => null, mayUseStudio: () => false })
  const denied = createHangHttp({
    service,
    currentArtist: async () => ({ ...OWNER, email: 'other@example.com' }),
    mayUseStudio: () => false,
  })
  const allowed = createHangHttp({ service, currentArtist: async () => OWNER, mayUseStudio: () => true })

  assert.equal((await unauthenticated.board(new Request('http://local/api/studio/hang'))).status, 401)
  assert.equal((await denied.board(new Request('http://local/api/studio/hang'))).status, 403)

  const response = await allowed.board(new Request('http://local/api/studio/hang?room=atelier'))
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  const body = (await response.json()) as { state: { id: string }; tray: unknown[] }
  assert.equal(body.state.id, 'atelier')
  assert.equal(body.tray.length, 4)
  assert.ok(calls.includes('gallery:artist-1'))
})

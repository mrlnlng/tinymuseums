import type { AuthedArtist, LocationState } from '@tiny/core'

/**
 * The painting library the game Studio reads (SA-06). It composes the same `getGallery`,
 * `locationStates` and `whereHung` the web page used to call in its server component, so the
 * web page and `GET /api/studio/paintings` show one list with one set of tags.
 *
 * The upload flow (SA-07) and QR codes (SA-08) are deliberately not here.
 */

type Core = typeof import('@tiny/core')
/** The gallery row shape; @tiny/core exports the function, not the interface. */
type GalleryPiece = Awaited<ReturnType<Core['getGallery']>>['arranged'][number]

export interface PaintingsServiceDeps {
  core: Core
}

export type PaintingTagKind = 'warn' | 'new' | 'live'

/** One painting as the library list shows it: the editor fields plus the tag and placement. */
export interface StudioPainting {
  id: string
  title: string
  description: string
  shopUrl: string | null
  wallpaperUrl: string | null
  imageUrl: string | null
  aspect: number | null
  status: string | null
  error: string | null
  /** The web's tag copy: "rejected", "processing", "no shop link", a room name, or "storage". */
  tag: string
  tagKind: PaintingTagKind
  /** Where the draft hangs it, e.g. "The hall · number 2 of 4", or null when it is in storage. */
  hungAt: string | null
  /** The target string the place route takes, or "none". */
  placementTarget: string
}

export interface PaintingsLibrary {
  paintings: StudioPainting[]
  states: LocationState[]
  /** Painting titles by id, for the placement picker's "after …" labels. */
  titles: Map<string, string>
}

export interface PlacementOption {
  target: string
  label: string
  current: boolean
}

export interface StudioPaintingDetail {
  painting: StudioPainting
  placement: {
    /** "none", "<location>|here" for the row, or "<location>|<spot>". */
    current: string
    where: string | null
    options: PlacementOption[]
  }
}

export interface PaintingsService {
  /** The web page and the REST list both read this. */
  library(artist: AuthedArtist): Promise<PaintingsLibrary>
  /** One painting plus every place it could hang; null when it is not this artist's. */
  detail(artist: AuthedArtist, id: string): Promise<StudioPaintingDetail | null>
}

export interface PaintingsCounts {
  total: number
  ready: number
  processing: number
  failed: number
  hanging: number
  storage: number
}

export function paintingCounts(paintings: readonly StudioPainting[]): PaintingsCounts {
  const ready = paintings.filter((painting) => painting.status === 'ready')
  return {
    total: paintings.length,
    ready: ready.length,
    processing: paintings.filter((painting) => painting.status !== 'ready' && painting.status !== 'failed').length,
    failed: paintings.filter((painting) => painting.status === 'failed').length,
    hanging: ready.filter((painting) => painting.hungAt !== null).length,
    storage: ready.filter((painting) => painting.hungAt === null).length,
  }
}

/** The target string a location state gives this painting (the same strings PlacePicker offers). */
function placementTarget(states: readonly LocationState[], pieceId: string): string {
  for (const state of states) {
    const spot = state.spots.find((candidate) => candidate.pieceId === pieceId)
    if (spot) return `${state.id}|${spot.id}`
    if (state.row.includes(pieceId)) return `${state.id}|here`
  }
  return 'none'
}

function tagFor(painting: GalleryPiece, where: string | null): { tag: string; kind: PaintingTagKind } {
  if (painting.status === 'failed') return { tag: 'rejected', kind: 'warn' }
  if (painting.status !== 'ready') return { tag: 'processing', kind: 'new' }
  if (!painting.shopUrl) return { tag: 'no shop link', kind: 'warn' }
  if (where) return { tag: where.split(' · ')[0].replace(/^The /, ''), kind: 'live' }
  return { tag: 'storage', kind: 'warn' }
}

function asStudioPainting(core: Core, states: readonly LocationState[], painting: GalleryPiece): StudioPainting {
  const where = core.whereHung(states, painting.id)
  const tagged = tagFor(painting, where)
  return {
    id: painting.id,
    title: painting.title,
    description: painting.description,
    shopUrl: painting.shopUrl,
    wallpaperUrl: painting.wallpaperUrl,
    imageUrl: painting.imageUrl,
    aspect: painting.aspect,
    status: painting.status,
    error: painting.error,
    tag: tagged.tag,
    tagKind: tagged.kind,
    hungAt: where,
    placementTarget: placementTarget(states, painting.id),
  }
}

/** Every place the painting could go, in the web PlacePicker's order. */
function placementOptions(states: readonly LocationState[], painting: StudioPainting, titles: Map<string, string>): PlacementOption[] {
  const current = painting.placementTarget
  const options: PlacementOption[] = [{ target: 'none', label: 'Not hung anywhere', current: current === 'none' }]
  if (painting.status !== 'ready') return options

  for (const state of states) {
    if (state.kind === 'row') {
      if (current === `${state.id}|here`) {
        options.push({ target: `${state.id}|here`, label: `${state.label} · here now`, current: true })
      }
      options.push({ target: `${state.id}|end`, label: `${state.label} · at the end of the row`, current: false })
      for (const id of state.row) {
        if (id === painting.id) continue
        options.push({
          target: `${state.id}|${id}`,
          label: `${state.label} · after “${titles.get(id) ?? 'untitled'}”`,
          current: false,
        })
      }
    } else {
      for (const spot of state.spots) {
        const holds = spot.pieceId && spot.pieceId !== painting.id
          ? ` — replaces “${titles.get(spot.pieceId) ?? 'untitled'}”`
          : spot.pieceId === painting.id ? ' — here now' : ' — empty'
        options.push({
          target: `${state.id}|${spot.id}`,
          label: `${state.label} · ${spot.label}${holds}`,
          current: current === `${state.id}|${spot.id}`,
        })
      }
    }
  }
  return options
}

export function createPaintingsService(deps: PaintingsServiceDeps): PaintingsService {
  const { core } = deps

  async function library(artist: AuthedArtist): Promise<PaintingsLibrary> {
    const [gallery, states] = await Promise.all([core.getGallery(artist.id), core.locationStates()])
    const works = [...gallery.arranged, ...gallery.storage]
    const paintings = works.map((work) => asStudioPainting(core, states, work))
    return {
      paintings,
      states,
      titles: new Map(works.map((work) => [work.id, work.title])),
    }
  }

  async function detail(artist: AuthedArtist, id: string): Promise<StudioPaintingDetail | null> {
    const { paintings, states, titles } = await library(artist)
    const painting = paintings.find((candidate) => candidate.id === id)
    if (!painting) return null
    return {
      painting,
      placement: {
        current: painting.placementTarget,
        where: painting.hungAt,
        options: placementOptions(states, painting, titles),
      },
    }
  }

  return { library, detail }
}

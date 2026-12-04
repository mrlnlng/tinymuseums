import type { AuthedArtist, LocationState } from '@tiny/core'

/**
 * The Hang board's read model (SA-04/05). The web `/studio/hang` page and
 * `GET /api/studio/hang` both read this one composition, so the room tabs, the wall, the
 * storage tray and the "hangs elsewhere" copy cannot drift between the site and the game.
 *
 * Placing, nudging, publishing and discarding are the SA-01 location routes' job: they call
 * the core functions, so the rules live in one place. This file only answers "what does the
 * board show now".
 */

type Core = typeof import('@tiny/core')
/** The gallery row shape @tiny/core exports a function for, not the interface. */
type GalleryPiece = Awaited<ReturnType<Core['getGallery']>>['arranged'][number]

export interface HangServiceDeps {
  core: Core
}

/** One painting as the Hang board shows it: a wall slot, a frame or a storage-tray row. */
export interface HangWork {
  id: string
  title: string
  imageUrl: string | null
  aspect: number | null
  /** Where it hangs now, when that is another room; null in this room or in storage. */
  elsewhere: string | null
}

/** Everything one room's board renders. */
export interface HangBoard {
  /** Every location, for the room tabs and their "changes waiting" dots. */
  states: LocationState[]
  /** The room the board opened: `?room=`, else the first location (the hall). */
  state: LocationState
  /** Every work the wall or the tray can show, by id. */
  works: Record<string, HangWork>
  /** Finished works not on this wall, storage first then ones hanging elsewhere. */
  tray: HangWork[]
}

export interface HangService {
  /** Null only when there are no locations at all (a museum with no rooms is not a real state). */
  board(artist: AuthedArtist, room?: string | null): Promise<HangBoard | null>
}

/** The room the board opens: the requested one when it exists, else the first. */
export function roomFor(states: readonly LocationState[], room?: string | null): LocationState | undefined {
  return states.find((state) => state.id === room) ?? states[0]
}

export function createHangService(deps: HangServiceDeps): HangService {
  const { core } = deps

  async function board(artist: AuthedArtist, room?: string | null): Promise<HangBoard | null> {
    const [gallery, states] = await Promise.all([core.getGallery(artist.id), core.locationStates()])
    const state = roomFor(states, room)
    if (!state) return null

    const own = [...gallery.arranged, ...gallery.storage]
    const here = new Set([
      ...state.row,
      ...state.spots.flatMap((spot) => (spot.pieceId ? [spot.pieceId] : [])),
    ])
    const hung = states.flatMap((candidate) => [
      ...candidate.row,
      ...candidate.spots.flatMap((spot) => (spot.pieceId ? [spot.pieceId] : [])),
    ])
    const others = await core.piecesById(hung.filter((id) => !own.some((work) => work.id === id)))

    // Whatever already hangs here is shown even without a finished image; only finished works
    // can be newly hung (the web's rule).
    const ready = [...own, ...others].filter((work) => work.status === 'ready' || here.has(work.id))

    const works: Record<string, HangWork> = {}
    for (const work of ready) {
      const where = core.whereHung(states, work.id)
      works[work.id] = {
        id: work.id,
        title: work.title,
        imageUrl: work.imageUrl,
        aspect: work.aspect,
        elsewhere: where && !here.has(work.id) ? where.split(' · ')[0] : null,
      }
    }

    // Storage first, then the ones hanging in other rooms, which would move here.
    const finished = new Set(ready.filter((work) => work.status === 'ready').map((work) => work.id))
    const tray = Object.values(works)
      .filter((work) => !here.has(work.id) && finished.has(work.id))
      .sort((a, b) => Number(!!a.elsewhere) - Number(!!b.elsewhere))

    return { states, state, works, tray }
  }

  return { board }
}

/** Exposed for the tray's copy, so the game and the page say the same thing. */
export function storageHint(state: Pick<LocationState, 'kind' | 'spots'>): string {
  if (state.kind === 'row') return 'Drag one onto the wall, or click it and hang it.'
  return state.spots.some((spot) => !spot.pieceId)
    ? 'Drag one onto a frame, or click it and choose a frame.'
    : 'Drag one onto a frame to swap it in.'
}

/** The gallery row, so a test can build fixtures without reaching into @tiny/core. */
export type { GalleryPiece }

import {
  anchorDoors,
  DOOR_ROOMS,
  DOOR_STYLES,
  MAX_DOORS,
  MAX_DOOR_SCALE,
  MAX_GUIDE_LINE,
  MAX_GUIDE_LINES,
  MIN_DOOR_SCALE,
  type DoorRoomSpec,
  type DoorsEdit,
  type DoorStyle,
  type MuseumDoor,
} from '@tiny/core'
import type { StudioFailure, StudioOk } from './service.ts'

/**
 * The Doors editor's data and writes. The web page and the game's routes read this same
 * composition, so the hall paintings the wall draws and the room/limit metadata the game
 * needs cannot drift from the web page.
 *
 * The page used to compose `doorsState` and `hallPaintings` itself; that read lives here now.
 */

type Core = Pick<
  typeof import('@tiny/core'),
  'doorsState' | 'saveDoorsDraft' | 'publishDoors' | 'discardDoors' | 'ensureEpoch' | 'getHallSlice'
>

export interface DoorsServiceDeps {
  core: Core
}

/** A painting in the hall as it is published: its picture and its canvas size before the hall's scale. */
export interface HallPainting {
  title: string
  imageUrl: string
  w: number
  h: number
}

export interface DoorLimits {
  minScale: number
  maxScale: number
  maxLabel: number
  maxDoors: number
  maxGuideLines: number
  maxGuideLine: number
}

/** Everything `/studio/doors` needs: the draft, the live copy, the hall's paintings and the editor's metadata. */
export interface DoorsEditorData {
  draft: MuseumDoor[]
  published: MuseumDoor[]
  unpublished: boolean
  /** Sent back with a save, so that a save made from an older draft is refused. */
  draftRevision: string
  paintings: HallPainting[]
  rooms: DoorRoomSpec[]
  styles: { id: DoorStyle; label: string }[]
  limits: DoorLimits
}

export interface DoorsService {
  state(): Promise<DoorsEditorData>
  save(doors: MuseumDoor[] | unknown, edit?: DoorsEdit): Promise<DoorsOk | StudioFailure>
  publish(): Promise<DoorsOk>
  discard(): Promise<DoorsOk>
}

type DoorsOk = StudioOk<{ draftRevision: string }>

const REFUSED: Record<string, string> = {
  bad_anchor: 'A door was put at a place the hall does not have',
  anchor_taken: 'Two doors were put in the same place',
  wrong_anchor: 'The main Atelier and Lily Pond doors only lead to their own rooms',
  unknown_format: 'This editor is not known to the server',
}

/** The hall as visitors walk it: every painting, in order, at the size it hangs. */
export async function hallPaintings(core: Core): Promise<HallPainting[]> {
  try {
    const epoch = await core.ensureEpoch()
    if (!epoch) return []
    const slice = await core.getHallSlice(epoch, 0, 1000)
    return slice.slots.map(({ display }) => ({
      title: display.title,
      imageUrl: display.image.url,
      w: display.canvas.w,
      h: display.canvas.h,
    }))
  } catch (error) {
    console.error('studio hall paintings', error)
    return []
  }
}

function failure(status: StudioFailure['status'], error: string): StudioFailure {
  return { ok: false, status, error }
}

export function createDoorsService(deps: DoorsServiceDeps): DoorsService {
  const { core } = deps

  return {
    async state(): Promise<DoorsEditorData> {
      const [{ draft, published, unpublished, draftRevision }, paintings] = await Promise.all([core.doorsState(), hallPaintings(core)])
      return {
        draft: anchorDoors(draft),
        published: anchorDoors(published),
        unpublished,
        draftRevision,
        paintings,
        rooms: DOOR_ROOMS.map((room) => ({ ...room })),
        styles: DOOR_STYLES.map((style) => ({ ...style })),
        limits: {
          minScale: MIN_DOOR_SCALE,
          maxScale: MAX_DOOR_SCALE,
          maxLabel: 40,
          maxDoors: MAX_DOORS,
          maxGuideLines: MAX_GUIDE_LINES,
          maxGuideLine: MAX_GUIDE_LINE,
        },
      }
    },

    async save(doors: MuseumDoor[] | unknown, edit: DoorsEdit = {}): Promise<DoorsOk | StudioFailure> {
      if (!Array.isArray(doors)) return failure(400, 'Send the doors as a list')
      const saved = await core.saveDoorsDraft(doors, { doorFormat: edit.doorFormat, draftRevision: edit.draftRevision })
      if (saved.ok) return saved
      if (saved.reason === 'stale') return failure(409, 'The doors were changed somewhere else. Reload to see them; nothing was overwritten.')
      return failure(400, REFUSED[saved.reason] ?? 'The doors could not be saved')
    },

    async publish(): Promise<DoorsOk> {
      return { ok: true, draftRevision: await core.publishDoors() }
    },

    async discard(): Promise<DoorsOk> {
      return { ok: true, draftRevision: await core.discardDoors() }
    },
  }
}

import {
  DOOR_ROOMS,
  DOOR_STYLES,
  MAX_DOORS,
  MAX_DOOR_SCALE,
  MAX_GUIDE_LINE,
  MAX_GUIDE_LINES,
  MIN_DOOR_SCALE,
  type DoorRoomSpec,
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
  paintings: HallPainting[]
  rooms: DoorRoomSpec[]
  styles: { id: DoorStyle; label: string }[]
  limits: DoorLimits
}

export interface DoorsService {
  state(): Promise<DoorsEditorData>
  save(doors: MuseumDoor[] | unknown): Promise<StudioOk | StudioFailure>
  publish(): Promise<StudioOk>
  discard(): Promise<StudioOk>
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
      const [{ draft, published, unpublished }, paintings] = await Promise.all([core.doorsState(), hallPaintings(core)])
      return {
        draft,
        published,
        unpublished,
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

    async save(doors: MuseumDoor[] | unknown): Promise<StudioOk | StudioFailure> {
      if (!Array.isArray(doors)) return failure(400, 'Send the doors as a list')
      return (await core.saveDoorsDraft(doors)) ? { ok: true } : failure(400, 'The doors could not be saved')
    },

    async publish(): Promise<StudioOk> {
      await core.publishDoors()
      return { ok: true }
    },

    async discard(): Promise<StudioOk> {
      await core.discardDoors()
      return { ok: true }
    },
  }
}

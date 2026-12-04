import { listGuestNotes } from '@tiny/core'
import type { GuestNotePageDto } from '@tiny/core'

/**
 * The Studio's guest-board moderation read. The web page and `GET /api/studio/guestboard` call this
 * one function, so both page the same notes (newest first, 50 at a time) with the same cursor rules.
 * Hiding a note already goes through `studioService.hideGuestNote` and the core's soft hide.
 */

/** The web page's page size: `listGuestNotes({ limit: 50, cursor })`. */
export const STUDIO_GUEST_NOTES_PAGE_SIZE = 50

export type GuestNotesLister = (options: { limit: number; cursor: string | null }) => Promise<GuestNotePageDto>

export interface StudioGuestNotesOptions {
  cursor?: string | null
}

/** The query shared by the page and the route: 50 notes, newest first; no cursor means page one. */
export function guestNotesQuery(options: StudioGuestNotesOptions = {}): { limit: number; cursor: string | null } {
  const cursor = typeof options.cursor === 'string' && options.cursor !== '' ? options.cursor : null
  return { limit: STUDIO_GUEST_NOTES_PAGE_SIZE, cursor }
}

/** Bind the Studio page size to a lister, so unit tests need no database and the service can pass core's. */
export function studioGuestNotes(list: GuestNotesLister) {
  return (options: StudioGuestNotesOptions = {}): Promise<GuestNotePageDto> => list(guestNotesQuery(options))
}

/** The real read, shared by the web page and the REST route. */
export const listStudioGuestNotes = studioGuestNotes(listGuestNotes)

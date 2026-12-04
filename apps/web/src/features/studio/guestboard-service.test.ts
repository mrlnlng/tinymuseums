import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  STUDIO_GUEST_NOTES_PAGE_SIZE,
  guestNotesQuery,
  studioGuestNotes,
} from './guestboard-service.ts'

const PAGE = {
  notes: [
    { id: 'n1', name: 'Ana', message: 'Loved the pond room!', color: 'pink' as const, createdAt: '2026-11-01T10:00:00.000Z' },
  ],
  nextCursor: 'cursor-2',
}

test('the Studio guest board is paged in fifties, newest first', async () => {
  let seen: { limit: number; cursor: string | null } | undefined
  const list = studioGuestNotes(async (options) => {
    seen = options
    return PAGE
  })

  const page = await list({ cursor: 'cursor-1' })
  assert.deepEqual(seen, { limit: STUDIO_GUEST_NOTES_PAGE_SIZE, cursor: 'cursor-1' })
  assert.equal(STUDIO_GUEST_NOTES_PAGE_SIZE, 50)
  assert.equal(page, PAGE)
})

test('a missing or empty cursor asks for the newest notes', async () => {
  const cursors: Array<string | null> = []
  const list = studioGuestNotes(async (options) => {
    cursors.push(options.cursor)
    return { notes: [], nextCursor: null }
  })

  await list()
  await list({})
  await list({ cursor: null })
  await list({ cursor: '' })
  assert.deepEqual(cursors, [null, null, null, null])
})

test('the page carries the notes and the next cursor through untouched', async () => {
  const list = studioGuestNotes(async () => PAGE)
  const page = await list()
  assert.equal(page.notes.length, 1)
  assert.equal(page.notes[0]?.name, 'Ana')
  assert.equal(page.nextCursor, 'cursor-2')
  assert.deepEqual(guestNotesQuery({ cursor: 'next' }), { limit: 50, cursor: 'next' })
})

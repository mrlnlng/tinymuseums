import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { MuseumDoor } from '@tiny/core'
import { createDoorsService } from './doors-service.ts'

type Deps = Parameters<typeof createDoorsService>[0]
type Core = Deps['core']

const DOOR: MuseumDoor = {
  id: 'atelier',
  room: 'hall',
  x: -9.1,
  label: 'Costume Atelier',
  style: 'gallery',
  scale: 1,
  to: 'atelier',
  toDoor: 'gallery',
  under: false,
  guide: null,
}

function fakeCore(overrides: Partial<Record<keyof Core, unknown>> = {}): Core {
  const base = {
    doorsState: async () => ({ draft: [DOOR], published: [DOOR], unpublished: false, draftRevision: 'r1' }),
    ensureEpoch: async () => ({ id: 'epoch-1' }),
    getHallSlice: async () => ({
      slots: [
        { display: { title: 'First', image: { url: '/api/media/pieces/p1/frame.png' }, canvas: { w: 2, h: 1 } } },
        { display: { title: 'Second', image: { url: '/api/media/pieces/p2/frame.png' }, canvas: { w: 1, h: 2 } } },
      ],
    }),
    saveDoorsDraft: async () => ({ ok: true, draftRevision: 'r2' }),
    publishDoors: async () => 'r3',
    discardDoors: async () => 'r4',
  }
  return { ...base, ...overrides } as unknown as Core
}

test('doors state: the draft, the live copy, the hall paintings and the editor metadata', async () => {
  const service = createDoorsService({ core: fakeCore() })
  const state = await service.state()
  assert.deepEqual(state.draft, [{ ...DOOR, anchorId: 'atelier' }])
  assert.deepEqual(state.published, [{ ...DOOR, anchorId: 'atelier' }])
  assert.equal(state.draftRevision, 'r1')
  assert.equal(state.unpublished, false)
  assert.deepEqual(state.paintings, [
    { title: 'First', imageUrl: '/api/media/pieces/p1/frame.png', w: 2, h: 1 },
    { title: 'Second', imageUrl: '/api/media/pieces/p2/frame.png', w: 1, h: 2 },
  ])
  assert.deepEqual(
    state.rooms.map((room) => room.id),
    ['hall', 'atelier', 'pond'],
  )
  assert.deepEqual(
    state.styles.map((style) => style.id),
    ['gallery', 'forest', 'front'],
  )
  assert.equal(state.limits.maxLabel, 40)
  assert.equal(state.limits.minScale, 0.3)
  assert.equal(state.limits.maxScale, 1.6)
  assert.equal(state.limits.maxGuideLines, 6)
  assert.equal(state.limits.maxGuideLine, 240)
  assert.equal(state.limits.maxDoors, 24)
})

test('doors state: a hall with no epoch, or a read that throws, still opens with its doors', async () => {
  const noEpoch = createDoorsService({ core: fakeCore({ ensureEpoch: async () => null }) })
  assert.deepEqual((await noEpoch.state()).paintings, [])

  const failed = createDoorsService({
    core: fakeCore({
      getHallSlice: async () => {
        throw new Error('database is down')
      },
    }),
  })
  assert.deepEqual((await failed.state()).paintings, [])
})

test('save doors: the whole set is checked by the core, and a non-list never reaches it', async () => {
  let saved: unknown = null
  let from: unknown = null
  const service = createDoorsService({
    core: fakeCore({
      saveDoorsDraft: async (doors: unknown, edit: unknown) => {
        saved = doors
        from = edit
        return { ok: true, draftRevision: 'r2' }
      },
    }),
  })
  assert.deepEqual(await service.save([DOOR]), { ok: true, draftRevision: 'r2' })
  assert.deepEqual(saved, [DOOR])
  assert.deepEqual(from, { doorFormat: undefined, draftRevision: undefined })
  await service.save([DOOR], { doorFormat: 2, draftRevision: 'r1' })
  assert.deepEqual(from, { doorFormat: 2, draftRevision: 'r1' })

  const bad = await service.save({ doors: [DOOR] })
  assert.equal(bad.ok, false)
  if (!bad.ok) {
    assert.equal(bad.status, 400)
    assert.equal(bad.error, 'Send the doors as a list')
  }
})

test('save doors: a set the core rejects comes back as the editor 400', async () => {
  const service = createDoorsService({ core: fakeCore({ saveDoorsDraft: async () => ({ ok: false, reason: 'too_close' }) }) })
  const result = await service.save([DOOR])
  assert.equal(result.ok, false)
  if (!result.ok) {
    assert.equal(result.status, 400)
    assert.equal(result.error, 'The doors could not be saved')
  }
})

test('save doors: a stale editor gets a 409 that asks it to reload, a bad anchor a 400 that says so', async () => {
  const stale = await createDoorsService({ core: fakeCore({ saveDoorsDraft: async () => ({ ok: false, reason: 'stale' }) }) }).save([DOOR])
  assert.ok(!stale.ok && stale.status === 409 && /Reload/.test(stale.error))
  const taken = await createDoorsService({ core: fakeCore({ saveDoorsDraft: async () => ({ ok: false, reason: 'anchor_taken' }) }) }).save([DOOR])
  assert.ok(!taken.ok && taken.status === 400 && /same place/.test(taken.error))
})

test('publish and discard call the core copy', async () => {
  let published = 0
  let discarded = 0
  const service = createDoorsService({
    core: fakeCore({
      publishDoors: async () => {
        published += 1
        return 'r3'
      },
      discardDoors: async () => {
        discarded += 1
        return 'r4'
      },
    }),
  })
  assert.deepEqual(await service.publish(), { ok: true, draftRevision: 'r3' })
  assert.deepEqual(await service.discard(), { ok: true, draftRevision: 'r4' })
  assert.equal(published, 1)
  assert.equal(discarded, 1)
})

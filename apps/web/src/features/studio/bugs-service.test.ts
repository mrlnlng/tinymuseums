import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { BugReportDto } from '@tiny/core'
import { createBugsService, type BugsServiceDeps } from './bugs-service.ts'

const OPEN: BugReportDto = {
  id: 'bug-1',
  message: 'The pond door does not open',
  contact: 'visitor@example.com',
  page: '/museum/pond',
  context: { viewport: '390x844', dpr: 2, touch: true },
  createdAt: '2026-11-28T10:00:00.000Z',
  resolvedAt: null,
}

const FIXED: BugReportDto = {
  ...OPEN,
  id: 'bug-2',
  message: 'A painting looked blurry',
  resolvedAt: '2026-11-29T09:00:00.000Z',
}

function fakeCore(calls: boolean[] = []): BugsServiceDeps['core'] {
  return {
    listBugReports: async ({ resolved }) => {
      calls.push(resolved)
      return resolved ? [FIXED] : [OPEN]
    },
    countOpenBugReports: async () => 1,
  }
}

test('the open tab lists unresolved reports and carries the open count', async () => {
  const calls: boolean[] = []
  const view = await createBugsService({ core: fakeCore(calls) }).list(false)
  assert.deepEqual(calls, [false])
  assert.equal(view.resolved, false)
  assert.deepEqual(view.reports, [OPEN])
  assert.equal(view.open, 1)
})

test('the fixed tab asks the core for resolved reports', async () => {
  const calls: boolean[] = []
  const view = await createBugsService({ core: fakeCore(calls) }).list(true)
  assert.deepEqual(calls, [true])
  assert.equal(view.resolved, true)
  assert.deepEqual(view.reports, [FIXED])
  assert.equal(view.open, 1)
})

test('the list passes through an empty answer rather than inventing rows', async () => {
  const view = await createBugsService({
    core: { listBugReports: async () => [], countOpenBugReports: async () => 0 },
  }).list(false)
  assert.deepEqual(view, { resolved: false, reports: [], open: 0 })
})

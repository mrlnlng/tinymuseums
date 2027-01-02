import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AuthedArtist } from '@tiny/core'
import { createVisitsHttp } from './visits-http.ts'
import { REPORT_DAYS, reportDays } from './report-days.ts'
import { createVisitsService, type AnalyticsSummary, type VisitsSummary } from './visits-service.ts'

const OWNER: AuthedArtist = {
  id: 'artist-1',
  slug: 'owner',
  displayName: 'The Owner',
  email: 'owner@example.com',
  status: 'live',
}

const VISITS: VisitsSummary = {
  visitors: 3,
  visits: 4,
  medianDurationMs: 20_000,
  averageDurationMs: null,
  medianInteractions: 2,
  averageInteractions: 2.5,
  averagePaintings: 1.5,
  byDay: [{ day: '2026-01-02', visitors: 2, visits: 3 }],
  byLanding: [{ page: '/', visits: 4 }],
  reach: [{ landmark: 'entrance', visits: 4 }],
  paintings: [{ paintings: 1, visits: 3 }],
  features: [{ feature: 'painting', uses: 5, visits: 2 }],
}
const ANALYTICS: AnalyticsSummary = {
  displayViews: 10,
  pieceViews: 5,
  inquiries: 1,
  followers: 2,
  scansByPlacement: [{ placement: 'hall', scans: 3 }],
  topPieces: [{ pieceId: 'piece-1', title: 'First', views: 5 }],
}

function fakeCore(calls: Array<{ what: string; value: unknown }>) {
  return {
    summarizeVisits: async (days: number) => {
      calls.push({ what: 'visits', value: days })
      return VISITS
    },
    analyticsFor: async (artistId: string) => {
      calls.push({ what: 'analytics', value: artistId })
      return ANALYTICS
    },
  }
}

test('reportDays accepts the three report ranges and defaults everything else to 7', () => {
  assert.deepEqual(REPORT_DAYS, [1, 7, 30])
  assert.equal(reportDays('1'), 1)
  assert.equal(reportDays(' 7 '), 7)
  assert.equal(reportDays('30'), 30)
  assert.equal(reportDays(30), 30)
  for (const value of [undefined, null, '', '0', '2', '14', 'abc', '7.5', {}, []]) {
    assert.equal(reportDays(value), 7, `expected the 7-day default for ${JSON.stringify(value)}`)
  }
})

test('the service applies the range rule before calling core, and scopes analytics to the artist', async () => {
  const calls: Array<{ what: string; value: unknown }> = []
  const service = createVisitsService({ core: fakeCore(calls) })
  assert.deepEqual(await service.visits('30'), VISITS)
  assert.deepEqual(await service.visits('nope'), VISITS)
  assert.deepEqual(await service.analytics('artist-1'), ANALYTICS)
  assert.deepEqual(calls, [
    { what: 'visits', value: 30 },
    { what: 'visits', value: 7 },
    { what: 'analytics', value: 'artist-1' },
  ])
})

function http(calls: Array<{ what: string; value: unknown }>, artist: AuthedArtist | null, owner = true) {
  return createVisitsHttp({
    service: createVisitsService({ core: fakeCore(calls) }),
    currentArtist: async () => artist,
    mayUseStudio: () => owner,
  })
}

test('GET visits answers 401 without a session and 403 for an artist who is not the owner', async () => {
  const calls: Array<{ what: string; value: unknown }> = []
  const anon = await http(calls, null).visits(new Request('http://x/api/studio/visits?days=1'))
  assert.equal(anon.status, 401)
  assert.deepEqual(await anon.json(), { error: 'unauthorized' })

  const other = await http(calls, OWNER, false).visits(new Request('http://x/api/studio/visits?days=1'))
  assert.equal(other.status, 403)
  assert.deepEqual(await other.json(), { error: 'forbidden' })
  assert.deepEqual(calls, [])
})

test('GET visits reads ?days, defaults to 7, and is private/no-store', async () => {
  const calls: Array<{ what: string; value: unknown }> = []
  const api = http(calls, OWNER)
  const one = await api.visits(new Request('http://x/api/studio/visits?days=1'))
  assert.equal(one.status, 200)
  assert.equal(one.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(await one.json(), VISITS)
  await api.visits(new Request('http://x/api/studio/visits?days=14'))
  assert.deepEqual(calls, [
    { what: 'visits', value: 1 },
    { what: 'visits', value: 7 },
  ])
})

test('GET analytics reads the signed-in owner, not an id from the request', async () => {
  const calls: Array<{ what: string; value: unknown }> = []
  const response = await http(calls, OWNER).analytics()
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), ANALYTICS)
  assert.deepEqual(calls, [{ what: 'analytics', value: 'artist-1' }])
})

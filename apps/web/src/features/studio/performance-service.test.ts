import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AuthedArtist } from '@tiny/core'
import { createPerformanceHttp } from './performance-http.ts'
import {
  createPerformanceService,
  formatVital,
  gradeVital,
  PERFORMANCE_RANGES,
  performanceDays,
  VITAL_METRICS,
  VITAL_PAGES,
  type PerformanceSummary,
} from './performance-service.ts'

const OWNER: AuthedArtist = {
  id: 'artist-1',
  slug: 'owner',
  displayName: 'The Owner',
  email: 'owner@example.com',
  status: 'live',
}

const SUMMARY: PerformanceSummary = [
  { page: '/', metric: 'LCP', device: 'mobile', samples: 12, p50: 2100, p75: 3200, goodShare: 0.75 },
  { page: '/', metric: 'CLS', device: 'desktop', samples: 4, p50: 0.05, p75: 0.3, goodShare: null },
  { page: '/museum', metric: 'TTFB', device: 'desktop', samples: 3, p50: 600, p75: 2400, goodShare: 1 },
]

test('performanceDays accepts the three web ranges and defaults everything else to 7', () => {
  assert.deepEqual(PERFORMANCE_RANGES.map((range) => range.days), [1, 7, 30])
  assert.equal(performanceDays('1'), 1)
  assert.equal(performanceDays(' 7 '), 7)
  assert.equal(performanceDays('30'), 30)
  assert.equal(performanceDays(30), 30)
  for (const value of [undefined, null, '', '0', '2', '14', 'abc', '7.5', {}, []]) {
    assert.equal(performanceDays(value), 7, `expected the 7-day default for ${JSON.stringify(value)}`)
  }
})

test('the web report labels and metrics stay in their published order', () => {
  assert.deepEqual(VITAL_METRICS.map((metric) => metric.name), ['first_painting', 'LCP', 'FCP', 'INP', 'CLS', 'TTFB'])
  assert.equal(VITAL_METRICS[1].label, 'Largest paint')
  assert.equal(VITAL_METRICS[1].short, 'LCP')
  assert.equal(VITAL_PAGES['/a/[slug]'], 'Artist walls')
  assert.equal(VITAL_PAGES.other, 'Other')
})

test('formatVital is the web report format: ms under a second, seconds above, CLS to 3 places', () => {
  assert.equal(formatVital('TTFB', 600), '600 ms')
  assert.equal(formatVital('LCP', 999.6), '1000 ms')
  assert.equal(formatVital('LCP', 2499.6), '2.50 s')
  assert.equal(formatVital('LCP', 1000), '1.00 s')
  assert.equal(formatVital('LCP', 3200), '3.20 s')
  assert.equal(formatVital('CLS', 0.05), '0.050')
  assert.equal(formatVital('CLS', 0.3), '0.300')
})

test('gradeVital uses Google good/poor boundaries and leaves first_painting ungraded', () => {
  assert.equal(gradeVital('LCP', 2500), 'vital-good')
  assert.equal(gradeVital('LCP', 3000), 'vital-fair')
  assert.equal(gradeVital('LCP', 4001), 'vital-poor')
  assert.equal(gradeVital('CLS', 0.1), 'vital-good')
  assert.equal(gradeVital('CLS', 0.2), 'vital-fair')
  assert.equal(gradeVital('CLS', 0.26), 'vital-poor')
  assert.equal(gradeVital('first_painting', 5000), undefined)
  assert.equal(gradeVital('unknown', 1), undefined)
})

test('the service applies the range rule before calling core', async () => {
  const calls: unknown[] = []
  const service = createPerformanceService({
    core: {
      summarizeVitals: async (days: number) => {
        calls.push(days)
        return SUMMARY
      },
    },
  })
  assert.deepEqual(await service.summary('30'), SUMMARY)
  assert.deepEqual(await service.summary('nope'), SUMMARY)
  assert.deepEqual(calls, [30, 7])
})

function http(artist: AuthedArtist | null, owner = true, summary: PerformanceSummary = SUMMARY) {
  return createPerformanceHttp({
    service: {
      summary: async (days) => {
        assert.ok(days === 7 || days === 1 || days === 30, `range rule not applied: ${String(days)}`)
        return summary
      },
    },
    currentArtist: async () => artist,
    mayUseStudio: () => owner,
  })
}

test('GET performance answers 401 without a session and 403 for an artist who is not the owner', async () => {
  const anon = await http(null).summary(new Request('http://x/api/studio/performance?days=1'))
  assert.equal(anon.status, 401)
  assert.deepEqual(await anon.json(), { error: 'unauthorized' })

  const other = await http(OWNER, false).summary(new Request('http://x/api/studio/performance?days=1'))
  assert.equal(other.status, 403)
  assert.deepEqual(await other.json(), { error: 'forbidden' })
})

test('GET performance reads ?days, defaults to 7, and is private/no-store', async () => {
  const response = await http(OWNER).summary(new Request('http://x/api/studio/performance?days=30'))
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(await response.json(), SUMMARY)

  const fallback = await http(OWNER).summary(new Request('http://x/api/studio/performance?days=14'))
  assert.equal(fallback.status, 200)
  assert.deepEqual(await fallback.json(), SUMMARY)
})

test('an empty period is an empty array, not an invented row', async () => {
  const response = await http(OWNER, true, []).summary(new Request('http://x/api/studio/performance'))
  assert.deepEqual(await response.json(), [])
})

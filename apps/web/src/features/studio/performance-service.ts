import * as core from '@tiny/core'

/**
 * The Core Web Vitals report (`/studio/performance`). The web page and
 * `GET /api/studio/performance` read through this file, so the range rule, the metric labels,
 * the formatting and the grades cannot drift. The game's `lua/studio_performance.lua` carries
 * a copy of the presentation strings (it cannot import TypeScript); the rules it tests are the
 * same ones here.
 */

type Core = Pick<typeof import('@tiny/core'), 'summarizeVitals'>

export interface PerformanceRange {
  days: 1 | 7 | 30
  label: string
}

/** The web page's three range links, in document order. */
export const PERFORMANCE_RANGES: readonly PerformanceRange[] = [
  { days: 1, label: '24 hours' },
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
]

export type PerformanceDays = PerformanceRange['days']

/** `?days=` as the web page reads it: one of the three ranges, otherwise the 7-day default. */
export function performanceDays(value: unknown): PerformanceDays {
  const raw = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.trim()) : NaN
  const found = PERFORMANCE_RANGES.find((range) => range.days === raw)
  return found ? found.days : 7
}

/** The web report's page labels (`PAGES` in the old server component). */
export const VITAL_PAGES: Readonly<Record<string, string>> = {
  '/': 'Landing',
  '/museum': 'Museum',
  '/a/[slug]': 'Artist walls',
  '/studio': 'Studio',
  other: 'Other',
}

export interface VitalMetric {
  name: string
  label: string
  short?: string
  good?: number
  poor?: number
}

/** Google's published good / poor boundaries for each Core Web Vital, in the web's order. */
export const VITAL_METRICS: readonly VitalMetric[] = [
  { name: 'first_painting', label: 'First painting' },
  { name: 'LCP', label: 'Largest paint', short: 'LCP', good: 2500, poor: 4000 },
  { name: 'FCP', label: 'First paint', short: 'FCP', good: 1800, poor: 3000 },
  { name: 'INP', label: 'Tap response', short: 'INP', good: 200, poor: 500 },
  { name: 'CLS', label: 'Layout shift', short: 'CLS', good: 0.1, poor: 0.25 },
  { name: 'TTFB', label: 'Server response', short: 'TTFB', good: 800, poor: 1800 },
]

function metric(name: string): VitalMetric | undefined {
  return VITAL_METRICS.find((candidate) => candidate.name === name)
}

/** The web's `format()`: CLS to three places, milliseconds under a second, seconds above. */
export function formatVital(name: string, value: number): string {
  if (name === 'CLS') return value.toFixed(3)
  return value < 1000 ? `${Math.round(value)} ms` : `${(value / 1000).toFixed(2)} s`
}

/** The web's `grade()` CSS suffix, or undefined when the metric has no published boundary. */
export function gradeVital(name: string, value: number): 'vital-good' | 'vital-fair' | 'vital-poor' | undefined {
  const found = metric(name)
  if (!found || found.good === undefined || found.poor === undefined) return undefined
  if (value <= found.good) return 'vital-good'
  return value > found.poor ? 'vital-poor' : 'vital-fair'
}

export type PerformanceSummary = Awaited<ReturnType<Core['summarizeVitals']>>

export interface PerformanceService {
  /** `summarizeVitals` after the range rule, so both callers request the same period. */
  summary: (days: unknown) => Promise<PerformanceSummary>
}

export function createPerformanceService(deps: { core: Core }): PerformanceService {
  return {
    summary: (days) => deps.core.summarizeVitals(performanceDays(days)),
  }
}

/** The production instance: the same core function the web page used to call itself. */
export const performanceService = createPerformanceService({ core })

import * as core from '@tiny/core'

/**
 * The reports the owner reads (`/studio/visits` and `/studio/analytics`). Both the web pages and
 * the REST routes read through this file, so the range rule and the core calls cannot drift.
 */

type Core = Pick<typeof import('@tiny/core'), 'summarizeVisits' | 'analyticsFor'>

export interface VisitRange {
  days: 1 | 7 | 30
  label: string
}

/** The web page's three range links, in document order. */
export const VISIT_RANGES: readonly VisitRange[] = [
  { days: 1, label: '24 hours' },
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
]

export type VisitDays = VisitRange['days']

/** `?days=` as the web page reads it: one of the three ranges, otherwise the 7-day default. */
export function visitDays(value: unknown): VisitDays {
  const raw = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.trim()) : NaN
  const found = VISIT_RANGES.find((range) => range.days === raw)
  return found ? found.days : 7
}

export type VisitsSummary = Awaited<ReturnType<Core['summarizeVisits']>>
export type AnalyticsSummary = Awaited<ReturnType<Core['analyticsFor']>>

export interface VisitsService {
  /** `summarizeVisits` after the range rule, so both callers request the same period. */
  visits: (days: unknown) => Promise<VisitsSummary>
  /** The signed-in artist's audience report. */
  analytics: (artistId: string) => Promise<AnalyticsSummary>
}

export function createVisitsService(deps: { core: Core }): VisitsService {
  return {
    visits: (days) => deps.core.summarizeVisits(visitDays(days)),
    analytics: (artistId) => deps.core.analyticsFor(artistId),
  }
}

/** The production instance: the same core functions the two web pages used to call themselves. */
export const visitsService = createVisitsService({ core })

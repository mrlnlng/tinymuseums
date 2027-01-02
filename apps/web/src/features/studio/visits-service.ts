import * as core from '@tiny/core'
import { reportDays } from './report-days.ts'

/**
 * The visits and "who came by" reports. The Studio's Metrics page and
 * the REST routes read through this file, so the core calls cannot drift.
 */

type Core = Pick<typeof import('@tiny/core'), 'summarizeVisits' | 'analyticsFor'>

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
    visits: (days) => deps.core.summarizeVisits(reportDays(days)),
    analytics: (artistId) => deps.core.analyticsFor(artistId),
  }
}

/** The production instance: the real core functions. */
export const visitsService = createVisitsService({ core })

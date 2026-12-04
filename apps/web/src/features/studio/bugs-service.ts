import * as core from '@tiny/core'
import type { BugReportDto } from '@tiny/core'

/**
 * Bug-report moderation (SA-13): the open/fixed list and the counts the tabs need.
 *
 * The web page and `GET /api/studio/bugs` read this one function, so the filter (open means
 * `resolved_at is null`) cannot drift between them. Resolving a report is the existing
 * `POST /api/studio/bugs/[id]/resolved` route, which calls the shared Studio service.
 */

type Core = typeof import('@tiny/core')

export interface BugsServiceDeps {
  core: Pick<Core, 'listBugReports' | 'countOpenBugReports'>
}

export interface BugReportsView {
  /** The tab this list belongs to: false = open, true = fixed. */
  resolved: boolean
  /** Newest first, at most the core's 200-row limit. */
  reports: BugReportDto[]
  /** Open reports in total, so the open tab's badge is right on either tab. */
  open: number
}

export interface BugsService {
  list(resolved: boolean): Promise<BugReportsView>
}

export function createBugsService(deps: BugsServiceDeps): BugsService {
  return {
    async list(resolved: boolean): Promise<BugReportsView> {
      const [reports, open] = await Promise.all([
        deps.core.listBugReports({ resolved }),
        deps.core.countOpenBugReports(),
      ])
      return { resolved, reports, open }
    },
  }
}

/** The production service the web page and the Studio route both read. */
export const bugsService = createBugsService({ core })

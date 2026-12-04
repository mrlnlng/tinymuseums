import Link from 'next/link'
import type { VitalSummary } from '@tiny/core'
import {
  formatVital,
  gradeVital,
  PERFORMANCE_RANGES,
  performanceDays,
  performanceService,
  VITAL_METRICS,
  VITAL_PAGES,
} from '@/features/studio/performance-service'
import { requireHallOwner } from '@/shared/lib/session'

export const dynamic = 'force-dynamic'

export default async function PerformancePage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>
}) {
  await requireHallOwner()
  const { days: daysParam } = await searchParams
  const days = performanceDays(daysParam)
  const rows = await performanceService.summary(days)

  const byPage = new Map<string, VitalSummary[]>()
  for (const row of rows) byPage.set(row.page, [...(byPage.get(row.page) ?? []), row])

  return (
    <>
      <h1 className="script page-title">Performance</h1>
      <p className="muted lead">
        Measured on real visits, one in four sampled. p75 is the figure Google grades pages on.
      </p>

      <p className="small">
        {PERFORMANCE_RANGES.map((range, i) => (
          <span key={range.days}>
            {i > 0 ? ' · ' : null}
            {range.days === days ? (
              <strong>{range.label}</strong>
            ) : (
              <Link href={`/studio/performance?days=${range.days}`}>{range.label}</Link>
            )}
          </span>
        ))}
      </p>

      {byPage.size === 0 ? <p className="muted">No visits measured in this period yet.</p> : null}

      {[...byPage].map(([page, pageRows]) => (
        <section key={page}>
          <h2 className="stat-section">{VITAL_PAGES[page] ?? page}</h2>
          <table className="data vitals">
            <thead>
              <tr>
                <th>Metric</th>
                <th>Device</th>
                <th>p50</th>
                <th>p75</th>
                <th>Good</th>
                <th>Visits</th>
              </tr>
            </thead>
            <tbody>
              {VITAL_METRICS.flatMap((metric) => {
                const metricRows = pageRows.filter((row) => row.metric === metric.name)
                return metricRows.map((row, i) => (
                  <tr key={`${row.metric}-${row.device}`}>
                    {i === 0 ? (
                      <td rowSpan={metricRows.length}>
                        {metric.label}
                        {metric.short ? <span className="vitals-short">{metric.short}</span> : null}
                      </td>
                    ) : null}
                    <td>{row.device === 'mobile' ? 'Phone' : 'Desktop'}</td>
                    <td className={`num ${gradeVital(metric.name, row.p50) ?? ''}`}>{formatVital(row.metric, row.p50)}</td>
                    <td className={`num ${gradeVital(metric.name, row.p75) ?? ''}`}>{formatVital(row.metric, row.p75)}</td>
                    <td className="num">
                      {row.goodShare === null ? '—' : `${Math.round(row.goodShare * 100)}%`}
                    </td>
                    <td className="num">{row.samples}</td>
                  </tr>
                ))
              })}
            </tbody>
          </table>
        </section>
      ))}
    </>
  )
}

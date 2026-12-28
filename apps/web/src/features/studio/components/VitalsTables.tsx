import type { VitalSummary } from '@tiny/core'
import { formatVital, gradeVital, VITAL_METRICS, VITAL_PAGES } from '../performance-service'

/** How fast the pages load, one table a page. */
export default function VitalsTables({ rows }: { rows: VitalSummary[] }) {
  const byPage = new Map<string, VitalSummary[]>()
  for (const row of rows) byPage.set(row.page, [...(byPage.get(row.page) ?? []), row])

  return (
    <section className="st-group">
      <h2>Site speed</h2>
      <p className="st-small st-muted">Measured on real visits, one in four sampled. p75 is the figure Google grades pages on. These records are kept for 30 days, so a longer period shows no more.</p>
      {byPage.size === 0 ? <p className="st-muted">No visits measured in this period yet.</p> : null}
      <div className="st-tables st-wide">
        {[...byPage].map(([page, pageRows]) => (
          <section key={page} className="st-card">
            <h2>{VITAL_PAGES[page] ?? page}</h2>
            <div className="st-scroll">
              <table className="data vitals" aria-label={VITAL_PAGES[page] ?? page}>
                <thead><tr><th>Metric</th><th>Device</th><th>p50</th><th>p75</th><th>Good</th><th>Visits</th></tr></thead>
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
                        <td className="num">{row.goodShare === null ? '—' : `${Math.round(row.goodShare * 100)}%`}</td>
                        <td className="num">{row.samples}</td>
                      </tr>
                    ))
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      </div>
    </section>
  )
}

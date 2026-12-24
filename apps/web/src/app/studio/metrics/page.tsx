import Link from 'next/link'
import { METRIC_SECTIONS, museumMetrics, type MetricDays, type MetricTable } from '@tiny/core'
import { METRIC_RANGES, metricRange, metricSection, metricValue } from '@/features/studio/metrics-service'
import { requireHallOwner } from '@/shared/lib/session'

export const dynamic = 'force-dynamic'

const dayName = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })

function DayChart({ chart }: { chart: MetricDays }) {
  const most = Math.max(...chart.days.map((day) => day.value))
  const total = chart.days.reduce((sum, day) => sum + day.value, 0)
  return (
    <section className="st-card">
      <div className="st-card-head">
        <h2>{chart.title}</h2>
        <span className="st-small st-muted">last {chart.days.length} days · {metricValue(total)} {chart.unit} · busiest day {metricValue(most)}</span>
      </div>
      <div className="st-days" role="img" aria-label={`${chart.title}: ${metricValue(total)} ${chart.unit} in ${chart.days.length} days. The numbers are in the table below.`}>
        {chart.days.map((day) => (
          <div key={day.day} className="st-day">
            <i style={{ height: `${most ? (day.value / most) * 100 : 0}%` }} />
            <span className="st-tip">{dayName(day.day)}<b>{metricValue(day.value)}</b></span>
          </div>
        ))}
      </div>
      <div className="st-days-ends st-small st-muted"><span>{dayName(chart.days[0].day)}</span><span>{dayName(chart.days[chart.days.length - 1].day)}</span></div>
      <details className="st-small">
        <summary>Show the numbers</summary>
        <DataTable table={{ title: chart.title, columns: ['Day (UTC)', chart.unit], rows: chart.days.map((day) => [dayName(day.day), day.value]).reverse() }} />
      </details>
    </section>
  )
}

function DataTable({ table }: { table: MetricTable }) {
  return (
    <div className="st-scroll">
      <table className="data" aria-label={table.title}>
        <thead><tr>{table.columns.map((column) => <th key={column}>{column}</th>)}</tr></thead>
        <tbody>
          {table.rows.map((row, i) => (
            <tr key={i}>{row.map((value, j) => <td key={j} className={j ? 'num' : undefined}>{typeof value === 'number' ? metricValue(value, Number.isInteger(value) ? undefined : 'decimal') : value}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default async function MetricsPage({ searchParams }: { searchParams: Promise<{ show?: string; days?: string }> }) {
  await requireHallOwner()
  const params = await searchParams
  const id = metricSection(params.show, METRIC_SECTIONS)
  const range = metricRange(params.days)
  const section = await museumMetrics(id, range.days)

  return (
    <>
      <div className="st-top">
        <div>
          <h1>Metrics</h1>
          <p>{section.about}</p>
        </div>
        {id === 'members' ? (
          <div className="st-actions">
            <a className="st-btn primary" href="/api/studio/members" download>Download all emails</a>
          </div>
        ) : null}
      </div>

      <nav className="st-tabs" aria-label="Metrics">
        {METRIC_SECTIONS.map((tab) => (
          <Link key={tab.id} className="st-tab" href={`/studio/metrics?show=${tab.id}&days=${range.key}`} aria-current={tab.id === id ? 'page' : undefined}>{tab.label}</Link>
        ))}
      </nav>
      <p className="st-small st-ranges">
        {METRIC_RANGES.map((other) => other === range
          ? <strong key={other.key}>{other.label}</strong>
          : <Link key={other.key} href={`/studio/metrics?show=${id}&days=${other.key}`}>{other.label}</Link>)}
      </p>

      {id === 'members' ? (
        <p className="st-small st-muted">
          The download is a spreadsheet of every member’s email, name, join date, whether they confirmed it, and whether they asked for
          museum news. Only send news to the people marked “yes” there: the others never agreed to it.
        </p>
      ) : null}

      <div className="st-stats">
        {section.stats.map((stat) => (
          <div key={stat.label} className="st-stat">
            <div className="st-small st-muted">{stat.label}</div>
            <div className="st-n">{metricValue(stat.value, stat.as)}</div>
            {stat.note ? <div className="st-small st-muted">{stat.note}</div> : null}
          </div>
        ))}
      </div>

      {section.charts.map((chart) => <DayChart key={chart.title} chart={chart} />)}

      <div className="st-tables">
        {section.tables.map((table) => (
          <section key={table.title} className="st-card">
            <h2>{table.title}</h2>
            {table.rows.length ? <DataTable table={table} /> : <p className="st-muted">Nothing yet.</p>}
          </section>
        ))}
      </div>
      {id === 'visitors' ? <p className="st-small"><Link href="/studio/visits">How far visitors got</Link> · <Link href="/studio/performance">How fast the pages load</Link></p> : null}
    </>
  )
}

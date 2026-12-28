import type { MetricDays, MetricStat, MetricTable } from '@tiny/core'
import { metricValue } from '../metrics-service'

const dayName = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })

export function DayChart({ chart }: { chart: MetricDays }) {
  const most = Math.max(...chart.days.map((day) => day.value))
  const total = chart.days.reduce((sum, day) => sum + day.value, 0)
  return (
    <section className="st-card">
      <div className="st-card-head">
        <h2>{chart.title}</h2>
        <span className="st-small st-muted">today and the {chart.days.length - 1} days before · {metricValue(total)} {chart.unit} · busiest day {metricValue(most)}</span>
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

export function DataTable({ table }: { table: MetricTable }) {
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

export function Stats({ stats }: { stats: MetricStat[] }) {
  return (
    <div className="st-stats">
      {stats.map((stat) => {
        const value = metricValue(stat.value, stat.as)
        return (
          <div key={stat.label} className="st-stat">
            <div className="st-small st-muted">{stat.label}</div>
            <div className={value.length > 8 ? 'st-n st-long' : 'st-n'}>{value}</div>
            {stat.note ? <div className="st-small st-muted">{stat.note}</div> : null}
          </div>
        )
      })}
    </div>
  )
}

export function Tables({ tables }: { tables: MetricTable[] }) {
  return (
    <div className="st-tables">
      {tables.map((table) => (
        <section key={table.title} className="st-card">
          <h2>{table.title}</h2>
          {table.rows.length ? <DataTable table={table} /> : <p className="st-muted">Nothing yet.</p>}
        </section>
      ))}
    </div>
  )
}

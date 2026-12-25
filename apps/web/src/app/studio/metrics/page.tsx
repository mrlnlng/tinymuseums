import Link from 'next/link'
import { METRIC_SECTIONS, museumMetrics } from '@tiny/core'
import { DayChart, Stats, Tables } from '@/features/studio/components/MetricBlocks'
import MetricTabs from '@/features/studio/components/MetricTabs'
import { METRIC_RANGES, metricRange, metricSection } from '@/features/studio/metrics-service'
import { requireHallOwner } from '@/shared/lib/session'

export const dynamic = 'force-dynamic'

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
            <Link className="st-btn" href="/studio/metrics/people">See every member</Link>
            <a className="st-btn primary" href="/api/studio/members" download>Download all emails</a>
          </div>
        ) : null}
      </div>

      <MetricTabs current={id} days={range.key} />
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

      <Stats stats={section.stats} />

      {section.charts.map((chart) => <DayChart key={chart.title} chart={chart} />)}

      <Tables tables={section.tables} />
      {id === 'visitors' ? <p className="st-small"><Link href="/studio/visits">How far visitors got</Link> · <Link href="/studio/performance">How fast the pages load</Link></p> : null}
    </>
  )
}

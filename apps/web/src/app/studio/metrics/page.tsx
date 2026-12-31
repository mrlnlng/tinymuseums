import { Suspense } from 'react'
import Link from 'next/link'
import { METRIC_SECTIONS, metricsTop, museumMetrics, summarizeVitals, type MetricPart, type MetricSectionId } from '@tiny/core'
import { DayChart, Stats, Tables } from '@/features/studio/components/MetricBlocks'
import VitalsTables from '@/features/studio/components/VitalsTables'
import { METRIC_RANGES, metricRange, metricSection, metricValue } from '@/features/studio/metrics-service'
import { visitsService } from '@/features/studio/visits-service'
import { requireHallOwner } from '@/shared/lib/session'

export const dynamic = 'force-dynamic'

function Part({ part }: { part: MetricPart }) {
  return (
    <section className="st-group">
      <h2>{part.title}</h2>
      <p className="st-small st-muted">{part.about}</p>
      {part.stats.length ? <Stats stats={part.stats} /> : null}
      {part.charts.map((chart) => <DayChart key={chart.title} chart={chart} />)}
      <Tables tables={part.tables} />
    </section>
  )
}

async function SectionBody({ id, days, artistId }: { id: MetricSectionId; days: number | null; artistId: string }) {
  const hall = id === 'visitors' || id === 'art' ? visitsService.analytics(artistId) : null
  const [parts, wall, vitals] = await Promise.all([
    museumMetrics(id, days),
    hall,
    // The speed records are kept for a while and then deleted, so a century is all of them.
    id === 'community' ? summarizeVitals(days ?? 36_500) : null,
  ])
  return (
    <>
      {parts.map((part) => <Part key={part.title} part={part} />)}
      {wall && id === 'visitors' ? (
        <Part part={{
          title: 'Code scans', about: 'Scans of your QR codes since the museum opened, whatever period is chosen above.', stats: [], charts: [],
          tables: [{ title: 'Scans by placement', columns: ['Placement', 'Scans'], rows: wall.scansByPlacement.map((row) => [row.placement, row.scans]) }],
        }} />
      ) : null}
      {wall && id === 'art' ? (
        <Part part={{
          title: 'Your paintings', about: 'Counted since the museum opened, whatever period is chosen above.', charts: [],
          stats: [{ label: 'Wall views', value: wall.displayViews }, { label: 'Works looked at', value: wall.pieceViews },
            { label: 'Enquiries about them', value: wall.inquiries }, { label: 'Your followers', value: wall.followers }],
          tables: [{ title: 'Most looked at', columns: ['Painting', 'Views'], rows: wall.topPieces.map((row) => [row.title, row.views]) }],
        }} />
      ) : null}
      {id === 'members' ? (
        <section className="st-card">
          <div className="st-card-head">
            <h2>Email download</h2>
            <a className="st-btn primary" href="/api/studio/members" download>Download all emails</a>
          </div>
          <p className="st-small st-muted">
            A spreadsheet of every member’s email, name, join date, whether they confirmed it, and whether they asked for museum news.
            Only send news to the people marked “yes” there: the others never agreed to it.{' '}
            <Link href="/studio/metrics/people">Filter members and download only some</Link>
          </p>
        </section>
      ) : null}
      {vitals ? <VitalsTables rows={vitals} /> : null}
    </>
  )
}

export default async function MetricsPage({ searchParams }: { searchParams: Promise<{ show?: string; days?: string }> }) {
  const artist = await requireHallOwner()
  const params = await searchParams
  const open = metricSection(params.show)
  const range = metricRange(params.days)
  const top = await metricsTop(range.days)
  const link = (show: string | null, days = range.key) => `/studio/metrics?${show ? `show=${show}&` : ''}days=${days}`

  return (
    <>
      <div className="st-top">
        <div>
          <h1>Metrics</h1>
          <p>The museum in numbers. Open a section for more.</p>
        </div>
      </div>

      <nav className="st-tabs" aria-label="Period">
        {METRIC_RANGES.map((other) => (
          <Link key={other.key} className="st-tab" href={link(open, other.key)} scroll={false} aria-current={other === range ? 'page' : undefined}>{other.label}</Link>
        ))}
      </nav>

      <div className="st-headline"><Stats stats={top.stats} /></div>
      <DayChart chart={top.chart} />

      {METRIC_SECTIONS.map(({ id, label }) => {
        const key = top.keys[id]
        const isOpen = id === open
        return (
          <div key={id} id={id} className="st-fold">
            <Link className="st-fold-head" href={link(isOpen ? null : id)} scroll={false} prefetch={false} aria-expanded={isOpen}>
              <span className="st-fold-name">{label}</span>
              <span className="st-fold-key"><b>{metricValue(key.value, key.as)}</b> {key.label}</span>
            </Link>
            {isOpen ? (
              <Suspense key={`${id}-${range.key}`} fallback={<p className="st-muted" role="status">Adding up the numbers…</p>}>
                <SectionBody id={id} days={range.days} artistId={artist.id} />
              </Suspense>
            ) : null}
          </div>
        )
      })}
    </>
  )
}

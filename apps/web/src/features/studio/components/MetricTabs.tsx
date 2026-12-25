import Link from 'next/link'
import { METRIC_SECTIONS } from '@tiny/core'

export default function MetricTabs({ current, days = '7' }: { current: string; days?: string }) {
  return (
    <nav className="st-tabs" aria-label="Metrics">
      {METRIC_SECTIONS.map((tab) => (
        <Link key={tab.id} className="st-tab" href={`/studio/metrics?show=${tab.id}&days=${days}`} aria-current={tab.id === current ? 'page' : undefined}>{tab.label}</Link>
      ))}
      <Link className="st-tab" href="/studio/metrics/people" aria-current={current === 'people' ? 'page' : undefined}>Every member</Link>
    </nav>
  )
}

import { redirect } from 'next/navigation'
import { metricRange } from '@/features/studio/metrics-service'

export default async function MovedPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  redirect(`/studio/metrics?show=community&days=${metricRange((await searchParams).days).key}#community`)
}

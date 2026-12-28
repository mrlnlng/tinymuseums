import { performanceHttp } from '@/features/studio/performance-instance'

export const dynamic = 'force-dynamic'

/** The page speed report: `?days=1|7|30`, 7 by default. */
export async function GET(request: Request) {
  return performanceHttp.summary(request)
}

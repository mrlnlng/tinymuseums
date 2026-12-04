import { visitsHttp } from '@/features/studio/visits-instance'

export const dynamic = 'force-dynamic'

/** The web `/studio/visits` report: `?days=1|7|30`, 7 by default. */
export async function GET(request: Request) {
  return visitsHttp.visits(request)
}

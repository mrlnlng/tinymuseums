import { visitsHttp } from '@/features/studio/visits-instance'

export const dynamic = 'force-dynamic'

/** The web `/studio/analytics` report ("Who came by") for the signed-in hall owner. */
export async function GET() {
  return visitsHttp.analytics()
}

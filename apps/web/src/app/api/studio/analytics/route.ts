import { visitsHttp } from '@/features/studio/visits-instance'

export const dynamic = 'force-dynamic'

/** The "who came by" report for the signed-in hall owner. */
export async function GET() {
  return visitsHttp.analytics()
}

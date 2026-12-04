import { paintingsHttp } from '@/features/studio/paintings-service-instance'

export const dynamic = 'force-dynamic'

/** The owner's whole painting library, including processing/failed pieces the room route omits. */
export async function GET(request: Request) {
  return paintingsHttp.list(request)
}

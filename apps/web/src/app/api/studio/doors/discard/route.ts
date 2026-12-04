import { doorsHttp } from '@/features/studio/doors-service-instance'

export const dynamic = 'force-dynamic'

/** Throw the draft away and go back to the live doors. */
export async function POST(request: Request) {
  return doorsHttp.discard(request)
}

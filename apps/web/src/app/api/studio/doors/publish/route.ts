import { doorsHttp } from '@/features/studio/doors-service-instance'

export const dynamic = 'force-dynamic'

/** Make the draft the doors visitors walk through. */
export async function POST(request: Request) {
  return doorsHttp.publish(request)
}

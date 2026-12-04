import { paintingsHttp } from '@/features/studio/paintings-service-instance'

export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ id: string }> }

/** One painting plus its placement text and every target it could hang at. */
export async function GET(request: Request, context: Context) {
  return paintingsHttp.read(request, context)
}

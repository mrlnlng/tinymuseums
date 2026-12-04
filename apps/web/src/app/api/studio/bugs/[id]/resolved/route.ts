import { studioHttp } from '../../../_lib/studio'

export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ id: string }> }

export async function POST(request: Request, context: Context) {
  return studioHttp.setBugResolved(request, context)
}

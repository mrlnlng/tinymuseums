import { studioHttp } from '../../_lib/studio'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  return studioHttp.discardLocation(request)
}

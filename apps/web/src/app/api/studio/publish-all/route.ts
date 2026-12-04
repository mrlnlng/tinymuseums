import { studioHttp } from '../_lib/studio'

export const dynamic = 'force-dynamic'

/** Every waiting location, then the doors. Partial failures are reported, as on the web. */
export async function POST(request: Request) {
  return studioHttp.publishAll(request)
}

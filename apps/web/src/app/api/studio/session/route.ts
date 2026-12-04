import { studioHttp } from '../_lib/studio'

export const dynamic = 'force-dynamic'

/** Who the Defold Studio is signed in as, so it can decide whether to open. */
export async function GET(request: Request) {
  return studioHttp.session(request)
}

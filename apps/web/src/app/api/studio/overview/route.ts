import { studioHttp } from '../_lib/studio'

export const dynamic = 'force-dynamic'

/** What the web Studio's overview shows: counts, artist status, drafts and links. */
export async function GET(request: Request) {
  return studioHttp.overview(request)
}

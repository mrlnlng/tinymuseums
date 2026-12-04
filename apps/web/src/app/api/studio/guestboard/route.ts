import { studioHttp } from '../_lib/studio'

export const dynamic = 'force-dynamic'

/** The moderation list: the same 50-per-page, cursor-paged notes the web Studio page renders. */
export async function GET(request: Request) {
  return studioHttp.listGuestNotes(request)
}

import { studioHttp } from '../_lib/studio'

export const dynamic = 'force-dynamic'

/** The owner's own wall: publish the artist, then clear the suppression. */
export async function POST(request: Request) {
  return studioHttp.publish(request)
}

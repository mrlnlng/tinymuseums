import { studioHttp } from '../_lib/studio'

export const dynamic = 'force-dynamic'

/** Body: `{ "doors": MuseumDoor[] }`, the same whole-set draft save the editor calls. */
export async function PUT(request: Request) {
  return studioHttp.saveDoors(request)
}

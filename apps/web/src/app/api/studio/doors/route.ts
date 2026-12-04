import { doorsHttp } from '@/features/studio/doors-service-instance'

export const dynamic = 'force-dynamic'

/** The whole editor state: draft, published copy, hall paintings and the editor's metadata. */
export async function GET(request: Request) {
  return doorsHttp.read(request)
}

/** Body: `{ "doors": MuseumDoor[] }`, the same whole-set draft save the editor calls. */
export async function PUT(request: Request) {
  return doorsHttp.save(request)
}

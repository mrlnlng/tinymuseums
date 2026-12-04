import { studioHttp } from '../../_lib/studio'

export const dynamic = 'force-dynamic'

/** `target` is `none`, `<location>|end`, or `<location>|<spot>`, as the Hang board sends it. */
export async function POST(request: Request) {
  return studioHttp.place(request)
}

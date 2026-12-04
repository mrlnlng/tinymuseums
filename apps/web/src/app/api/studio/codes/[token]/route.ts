import { studioHttp } from '../../_lib/studio'

export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ token: string }> }

export async function DELETE(request: Request, context: Context) {
  return studioHttp.deleteCode(request, context)
}

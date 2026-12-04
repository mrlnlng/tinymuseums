import { studioHttp } from '../../_lib/studio'

export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ id: string }> }

export async function PUT(request: Request, context: Context) {
  return studioHttp.updatePiece(request, context)
}

export async function DELETE(request: Request, context: Context) {
  return studioHttp.deletePiece(request, context)
}

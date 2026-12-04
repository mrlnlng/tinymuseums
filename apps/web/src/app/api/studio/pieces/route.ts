import { uploadHttp } from '@/features/studio/upload-instance'

export const dynamic = 'force-dynamic'

/** Step 3 of the painting upload: register the asset and insert the piece. */
export async function POST(request: Request) {
  return uploadHttp.createPiece(request)
}

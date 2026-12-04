import { uploadHttp } from '@/features/studio/upload-instance'

export const dynamic = 'force-dynamic'

/** Step 1 of the painting upload: validate and presign. */
export async function POST(request: Request) {
  return uploadHttp.presign(request)
}

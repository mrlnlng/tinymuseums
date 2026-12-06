import { defoldFile } from '@/shared/lib/defold-bundle'

export const dynamic = 'force-dynamic'

// %5F makes this folder the public /__defold (a plain leading underscore would hide it from routing).
// /__defold/api/** is rewritten to /api/** in next.config.ts before it reaches here.
export async function GET(request: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  return defoldFile(request, (await params).path)
}

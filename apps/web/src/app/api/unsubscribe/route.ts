import { unsubscribeNews } from '@tiny/core'
import { empty } from '@/shared/lib/member-route'
import { readJsonBody } from '@/shared/lib/read-json-body'

const MAX_BODY_BYTES = 4096

// One-click posts arrive without a browser Origin, so this route cannot use the member mutation guard.
export async function POST(request: Request) {
  const url = new URL(request.url)
  let token = url.searchParams.get('token') ?? ''

  const type = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
  if (!token && type === 'application/json') {
    const body = await readJsonBody(request, MAX_BODY_BYTES)
    if (body.ok && body.body && typeof body.body === 'object') {
      const value = (body.body as { token?: unknown }).token
      if (typeof value === 'string') token = value
    }
  }

  await unsubscribeNews(token)
  // Same answer for an unknown token: a link holder learns nothing about addresses.
  return empty(204)
}

import { handleSesEvent } from '@tiny/core'
import { empty } from '@/shared/lib/member-route'
import { readJsonBody } from '@/shared/lib/read-json-body'

const MAX_BODY_BYTES = 512 * 1024

// SNS retries any non-2xx answer, so a message we cannot verify is acknowledged and dropped.
export async function POST(request: Request) {
  const body = await readJsonBody(request, MAX_BODY_BYTES)
  if (body.ok) await handleSesEvent(body.body)
  return empty(204)
}

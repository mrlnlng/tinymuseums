import type { MemberInfo } from '@/shared/lib/slots'

export type EmailCodePurpose = 'sign_in' | 'sign_up' | 'delete'

/** A failure the code screen knows how to explain. */
export type CodeError =
  | { kind: 'wrong_code'; attemptsLeft: number | null }
  | { kind: 'expired' }
  | { kind: 'limited'; retryAfterSeconds: number }
  | { kind: 'failed' }

export type RequestCodeResult =
  | { ok: true; resendAfterSeconds: number }
  | { ok: false; error: 'invalid' | 'age' | 'limited' | 'failed'; retryAfterSeconds: number }

export type VerifyCodeResult =
  | { ok: true; member: MemberInfo; created: boolean }
  | { ok: false; error: CodeError }

export type DeleteCodeResult = { ok: true } | { ok: false; error: CodeError }

export interface RequestCodeInput {
  email: string
  purpose: EmailCodePurpose
  adult?: boolean
  news?: boolean
}

const DEFAULT_RESEND_SECONDS = 30

export function looksLikeEmail(value: string): boolean {
  return value.length > 0 && value.length <= 254 && value.includes('@')
}

/** The code field may receive spaces or a pasted "123 456"; only the six digits matter. */
export function normalizeCode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 6)
}

export function isCompleteCode(raw: string): boolean {
  return normalizeCode(raw).length === 6
}

function seconds(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.ceil(value)
    : fallback
}

function retryAfter(response: Response, body: Record<string, unknown> | null): number {
  const fromBody = body?.retryAfterSeconds
  if (typeof fromBody === 'number' && Number.isFinite(fromBody) && fromBody > 0) {
    return Math.ceil(fromBody)
  }
  const fromHeader = Number(response.headers.get('retry-after'))
  return Number.isFinite(fromHeader) && fromHeader > 0 ? Math.ceil(fromHeader) : DEFAULT_RESEND_SECONDS
}

async function readJson(response: Response): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await response.json()
    return body !== null && typeof body === 'object' ? (body as Record<string, unknown>) : null
  } catch {
    return null
  }
}

function memberFrom(body: Record<string, unknown> | null): MemberInfo | null {
  if (typeof body?.id !== 'string') return null
  return {
    id: body.id,
    email: typeof body.email === 'string' ? body.email : '',
    emailVerified: body.emailVerified === true,
    news: body.news === true,
    memberSince: typeof body.memberSince === 'string' ? body.memberSince : '',
  }
}

function attemptsFrom(body: Record<string, unknown> | null): number | null {
  return typeof body?.attemptsLeft === 'number' && Number.isFinite(body.attemptsLeft)
    ? Math.max(0, Math.floor(body.attemptsLeft))
    : null
}

export async function requestEmailCode(
  input: RequestCodeInput,
  fetchFn: typeof fetch = fetch,
): Promise<RequestCodeResult> {
  try {
    const response = await fetchFn('/api/me/code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: input.email,
        purpose: input.purpose,
        ...(input.adult === undefined ? {} : { adult: input.adult }),
        ...(input.news === undefined ? {} : { news: input.news }),
      }),
    })
    const body = await readJson(response)

    if (response.ok) {
      return { ok: true, resendAfterSeconds: seconds(body?.resendAfterSeconds, DEFAULT_RESEND_SECONDS) }
    }
    if (response.status === 429) {
      return { ok: false, error: 'limited', retryAfterSeconds: retryAfter(response, body) }
    }
    if (response.status === 400) {
      return {
        ok: false,
        error: body?.error === 'age' ? 'age' : 'invalid',
        retryAfterSeconds: DEFAULT_RESEND_SECONDS,
      }
    }
    return { ok: false, error: 'failed', retryAfterSeconds: DEFAULT_RESEND_SECONDS }
  } catch {
    return { ok: false, error: 'failed', retryAfterSeconds: DEFAULT_RESEND_SECONDS }
  }
}

export async function verifyEmailCode(
  email: string,
  code: string,
  fetchFn: typeof fetch = fetch,
): Promise<VerifyCodeResult> {
  try {
    const response = await fetchFn('/api/me/code/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, code: normalizeCode(code) }),
    })
    const body = await readJson(response)

    if (response.ok) {
      const member = memberFrom(body)
      if (member === null) return { ok: false, error: { kind: 'failed' } }
      return { ok: true, member, created: body?.created === true }
    }
    if (response.status === 429) {
      return {
        ok: false,
        error: { kind: 'limited', retryAfterSeconds: retryAfter(response, body) },
      }
    }
    if (response.status === 400) {
      if (body?.error === 'wrong_code') {
        return { ok: false, error: { kind: 'wrong_code', attemptsLeft: attemptsFrom(body) } }
      }
      if (body?.error === 'expired') return { ok: false, error: { kind: 'expired' } }
    }
    return { ok: false, error: { kind: 'failed' } }
  } catch {
    return { ok: false, error: { kind: 'failed' } }
  }
}

export async function deleteAccountWithCode(
  memberId: string,
  code: string,
  fetchFn: typeof fetch = fetch,
): Promise<DeleteCodeResult> {
  try {
    const response = await fetchFn('/api/me/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-TM-Member': memberId },
      body: JSON.stringify({ code: normalizeCode(code) }),
    })
    if (response.status === 204) return { ok: true }

    const body = await readJson(response)
    if (response.status === 429) {
      return {
        ok: false,
        error: { kind: 'limited', retryAfterSeconds: retryAfter(response, body) },
      }
    }
    if (body?.error === 'wrong_code' || body?.error === 'bad_credentials') {
      return { ok: false, error: { kind: 'wrong_code', attemptsLeft: attemptsFrom(body) } }
    }
    if (body?.error === 'expired') return { ok: false, error: { kind: 'expired' } }
    return { ok: false, error: { kind: 'failed' } }
  } catch {
    return { ok: false, error: { kind: 'failed' } }
  }
}

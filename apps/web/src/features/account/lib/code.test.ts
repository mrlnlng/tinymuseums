import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  deleteAccountWithCode,
  normalizeCode,
  requestEmailCode,
  verifyEmailCode,
} from './code.ts'

function respond(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  })
}

function capture(response: Response) {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = []
  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init })
    return response
  }) as typeof fetch
  return { calls, fetchFn }
}

test('codes keep only the first six digits, however they are pasted', () => {
  assert.equal(normalizeCode('123456'), '123456')
  assert.equal(normalizeCode('123 456'), '123456')
  assert.equal(normalizeCode(' 12-34-56 '), '123456')
  assert.equal(normalizeCode('1234567'), '123456')
  assert.equal(normalizeCode('abc'), '')
})

test('requesting a sign-in code asks for sign_in and keeps the server countdown', async () => {
  const { calls, fetchFn } = capture(respond({ sent: true, resendAfterSeconds: 45 }))
  const result = await requestEmailCode({ email: 'you@example.com', purpose: 'sign_in' }, fetchFn)

  assert.deepEqual(result, { ok: true, resendAfterSeconds: 45 })
  assert.equal(calls[0]?.url, '/api/me/code')
  assert.equal(calls[0]?.init?.method, 'POST')
  assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), {
    email: 'you@example.com',
    purpose: 'sign_in',
  })
})

test('a sign-up request carries the news choice and the adult flag', async () => {
  const { calls, fetchFn } = capture(respond({ sent: true, resendAfterSeconds: 30 }))
  await requestEmailCode(
    { email: 'you@example.com', purpose: 'sign_up', adult: true, news: true },
    fetchFn,
  )

  assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), {
    email: 'you@example.com',
    purpose: 'sign_up',
    adult: true,
    news: true,
  })
})

test('a limited request reports the retry-after header when the body has no countdown', async () => {
  const { fetchFn } = capture(respond({ error: 'limited' }, 429, { 'retry-after': '90' }))
  const result = await requestEmailCode({ email: 'you@example.com', purpose: 'sign_in' }, fetchFn)

  assert.deepEqual(result, { ok: false, error: 'limited', retryAfterSeconds: 90 })
})

test('a good code returns the member and whether this call made the account', async () => {
  const { calls, fetchFn } = capture(
    respond({
      id: 'm1',
      email: 'you@example.com',
      emailVerified: true,
      news: false,
      memberSince: '2026-12-09T00:00:00.000Z',
      created: true,
    }),
  )
  const result = await verifyEmailCode('you@example.com', '12 34 56', fetchFn)

  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.member.id, 'm1')
  assert.equal(result.member.emailVerified, true)
  assert.equal(result.created, true)
  assert.equal(calls[0]?.url, '/api/me/code/verify')
  assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), {
    email: 'you@example.com',
    code: '123456',
  })
})

test('a wrong code says how many tries are left', async () => {
  const { fetchFn } = capture(respond({ error: 'wrong_code', attemptsLeft: 3 }, 400))
  const result = await verifyEmailCode('you@example.com', '000000', fetchFn)

  assert.deepEqual(result, { ok: false, error: { kind: 'wrong_code', attemptsLeft: 3 } })
})

test('an expired code is reported as expired', async () => {
  const { fetchFn } = capture(respond({ error: 'expired' }, 400))
  const result = await verifyEmailCode('you@example.com', '123456', fetchFn)

  assert.deepEqual(result, { ok: false, error: { kind: 'expired' } })
})

test('deleting an account sends a code, not a password', async () => {
  const { calls, fetchFn } = capture(new Response(null, { status: 204 }))
  const result = await deleteAccountWithCode('m1', '123456', fetchFn)

  assert.deepEqual(result, { ok: true })
  assert.equal(calls[0]?.url, '/api/me/delete')
  assert.equal(calls[0]?.init?.headers && (calls[0].init.headers as Record<string, string>)['X-TM-Member'], 'm1')
  assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), { code: '123456' })
})

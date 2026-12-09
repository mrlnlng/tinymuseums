import { createHash } from 'node:crypto'

const COMMON_PASSWORDS = new Set([
  'password',
  'password1',
  'passw0rd',
  '123456',
  '1234567',
  '12345678',
  '123456789',
  '1234567890',
  '111111',
  '000000',
  'qwerty',
  'qwerty123',
  'abc123',
  'letmein',
  'welcome',
  'admin',
  'login',
  'monkey',
  'dragon',
  'iloveyou',
  'starwars',
  'football',
  'baseball',
  'sunshine',
  'princess',
  'master',
  'shadow',
  'superman',
  'michael',
  'trustno1',
  'whatever',
])

const HIBP_RANGE = 'https://api.pwnedpasswords.com/range/'
const HIBP_TIMEOUT_MS = 2000

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>

export function isCommonPassword(password: string): boolean {
  return COMMON_PASSWORDS.has(password.toLowerCase())
}

// k-anonymity: only the first five hex characters of the sha1 leave the server.
export async function isBreachedPassword(
  password: string,
  { fetchFn = fetch, timeoutMs = HIBP_TIMEOUT_MS }: { fetchFn?: FetchLike; timeoutMs?: number } = {},
): Promise<boolean> {
  if (process.env.PASSWORD_BREACH_CHECK === 'off') return false

  const hash = createHash('sha1').update(password).digest('hex').toUpperCase()
  const prefix = hash.slice(0, 5)
  const suffix = hash.slice(5)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetchFn(`${HIBP_RANGE}${prefix}`, {
      signal: controller.signal,
      headers: { 'Add-Padding': 'true' },
    })
    if (!response.ok) return false
    const text = await response.text()
    for (const line of text.split('\n')) {
      if (line.split(':')[0]?.trim().toUpperCase() === suffix) return true
    }
    return false
  } catch {
    // A slow or unavailable range API must not block account creation.
    return false
  } finally {
    clearTimeout(timer)
  }
}

export async function isWeakPassword(password: string): Promise<boolean> {
  return isCommonPassword(password) || (await isBreachedPassword(password))
}

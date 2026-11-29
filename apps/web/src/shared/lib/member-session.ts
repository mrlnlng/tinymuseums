import { cookies, headers } from 'next/headers'
import { memberForSession, type Member } from '@tiny/core'
import { bearerToken } from './bearer'

export const MEMBER_COOKIE = 'tm_member'

// The §5 session result plus the raw token, so a handler seeing `renewed`
// can slide the browser cookie with the DB row.
export interface MemberSession {
  member: Member
  token: string
  expiresAt: Date
  renewed: boolean
  /** An installed app's session (a bearer token), not the browser's cookie. */
  native: boolean
}

// An Authorization header means an installed app: only a native session counts, and the cookie is not
// consulted, so a request is never one member by header and another by cookie. Without one, the cookie
// names a web session as before.
export async function currentMember(): Promise<MemberSession | null> {
  const authorization = (await headers()).get('authorization')
  if (authorization !== null) {
    const token = bearerToken(authorization)
    const session = token ? await memberForSession(token, 'native') : null
    // renewed: false, as there is no cookie to slide; the row's expiry slid in memberForSession.
    return session && token ? { ...session, token, renewed: false, native: true } : null
  }
  const store = await cookies()
  const token = store.get(MEMBER_COOKIE)?.value
  if (!token) return null
  const session = await memberForSession(token, 'web')
  if (!session) return null
  return { ...session, token, native: false }
}

export async function setMemberCookie(token: string, expiresAt: Date): Promise<void> {
  const store = await cookies()
  store.set(MEMBER_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
    secure: process.env.NODE_ENV === 'production',
  })
}

export async function clearMemberCookie(): Promise<void> {
  const store = await cookies()
  store.delete(MEMBER_COOKIE)
}

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { artistForSession, destroySession, env, type AuthedArtist } from '@tiny/core'

export const SESSION_COOKIE = 'tm_session'

export async function currentArtist(): Promise<AuthedArtist | null> {
  const store = await cookies()
  return artistForSession(store.get(SESSION_COOKIE)?.value)
}

/** The studio is the hall owner's admin page; any other artist session is sent to sign in. */
export async function requireArtist(): Promise<AuthedArtist> {
  const artist = await currentArtist()
  if (!mayUseStudio(artist)) redirect('/studio/sign-in')
  return artist
}

/** The non-redirecting form of the Studio check: the REST routes use it to answer 401/403. */
export function mayUseStudio(artist: AuthedArtist | null): artist is AuthedArtist {
  return artist !== null && isHallOwner(artist)
}

export function isHallOwner(artist: AuthedArtist): boolean {
  const owner = env.hallOwnerEmail.trim().toLowerCase()
  return owner !== '' && artist.email.toLowerCase() === owner
}

export const requireHallOwner = requireArtist

export async function setSessionCookie(token: string, expiresAt: Date): Promise<void> {
  const store = await cookies()
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
    secure: process.env.NODE_ENV === 'production',
  })
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies()
  store.delete(SESSION_COOKIE)
}

/** Signs this browser out of the Studio, if it was signed in. */
export async function endStudioSession(): Promise<void> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value
  if (!token) return
  await destroySession(token)
  await clearSessionCookie()
}

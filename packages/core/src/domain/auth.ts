import { createHash, randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { query, queryOne } from '../infra/db.ts'

const SESSION_DAYS = 30

export interface AuthedArtist {
  id: string
  slug: string
  displayName: string
  email: string
  status: string
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 11)
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash)
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function newToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url')
}

export async function createSession(artistId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = newToken()
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000)
  await query(`delete from sessions where expires_at <= now()`)
  // Only the hash is stored, so a database leak does not hand out live sessions.
  await query(`insert into sessions (token, artist_id, expires_at) values ($1, $2, $3)`, [
    hashToken(token),
    artistId,
    expiresAt,
  ])
  return { token, expiresAt }
}

export async function artistForSession(token: string | undefined): Promise<AuthedArtist | null> {
  if (!token) return null
  return queryOne<AuthedArtist>(
    `select a.id, a.slug, a.display_name as "displayName", a.email, a.status
       from sessions s
       join artists a on a.id = s.artist_id
      where s.token = $1 and s.expires_at > now()`,
    [hashToken(token)],
  )
}

export async function destroySession(token: string): Promise<void> {
  await query(`delete from sessions where token = $1`, [hashToken(token)])
}

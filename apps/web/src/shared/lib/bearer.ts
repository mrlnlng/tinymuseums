/** The token of an `Authorization: Bearer <token>` header (an installed app's session), or null. */
export function bearerToken(authorization: string | null): string | null {
  const match = /^Bearer ([A-Za-z0-9_-]{16,128})$/.exec(authorization ?? '')
  return match ? match[1] : null
}

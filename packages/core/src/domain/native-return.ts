/** The installed app's own address: a reverse-domain scheme (RFC 8252 7.1), the app id on iOS and Android. */
export const APP_RETURN = 'com.inspiratiq.tinymuseums://auth'

const LOOPBACK = /^http:\/\/127\.0\.0\.1:(\d{1,5})\/auth$/

/**
 * Where GET /native/sign-in may hand the one-use code (plan 4.2): the app's own scheme on phones, or a
 * port on this device's loopback for the desktop app (RFC 8252 7.3), never anywhere else. The code is
 * bound to the app's PKCE challenge, so a code that reaches another program on the device is useless.
 */
export function nativeReturn(raw: string | null | undefined): string | null {
  if (raw === undefined || raw === null || raw === '' || raw === APP_RETURN) return APP_RETURN
  const loopback = LOOPBACK.exec(raw)
  if (!loopback) return null
  const port = Number(loopback[1])
  return port >= 1024 && port <= 65535 ? raw : null
}

/** The form /native/sign-in opens on: the app's Create account sends `mode=create`; anything else signs in. */
export function nativeSignInMode(raw: string | null | undefined): 'sign-in' | 'create' {
  return raw === 'create' ? 'create' : 'sign-in'
}

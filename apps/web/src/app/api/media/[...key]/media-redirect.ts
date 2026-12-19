// Where a public media key redirects to, or null to stream the bytes from storage instead.
// Only an absolute http(s) origin is used. A relative value (for example a per-branch "api/media") would make
// the browser resolve the Location against /api/media/<key dir>/, which matches this route again with a
// longer path on every hop until the server answers 414.
export function mediaRedirect(origin: string | undefined, storageKey: string): string | null {
  if (!origin) return null
  let base: URL
  try {
    base = new URL(origin)
  } catch {
    return null
  }
  if (base.protocol !== 'https:' && base.protocol !== 'http:') return null
  return `${base.href.replace(/\/$/, '')}/${storageKey}`
}

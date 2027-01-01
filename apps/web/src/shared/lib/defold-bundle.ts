import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'
import { BRAND } from '@tiny/core'
import { SITE_DESCRIPTION } from './site-meta.ts'

// Relative to apps/web, where next runs.
const ROOT = resolve(process.env.DEFOLD_BUNDLE_DIR || '../visitor-defold/dist/html5/TinyMuseums')

// public/og/preview.jpg: 1050x600, the owner's art at its own size. Amplify serves public/ as static files; amplify.yml uploads only
// audio/ and immutable/ to the CDN and removes them, so this stays at /og/preview.jpg.
export const SHARE_IMAGE_PATH = '/og/preview.jpg'
export const SHARE_IMAGE_WIDTH = 1050
export const SHARE_IMAGE_HEIGHT = 600
export const SHARE_IMAGE_ALT = 'A black cat as the Mona Lisa in a gold frame on the red museum wall, beside a curtained doorway, a flower arch and a rule book on a pillar.'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.zip': 'application/zip',
  '.png': 'image/png',
  '.ogg': 'audio/ogg',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
}

const escapeHtml = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')

/**
 * The site origin for absolute URLs: PUBLIC_BASE_URL when set, else the request's own origin as the
 * proxy in front of Next reports it (Amplify sets x-forwarded-proto and x-forwarded-host).
 */
export function requestOrigin(request: Request): string {
  const configured = process.env.PUBLIC_BASE_URL?.trim()
  if (configured) return configured.replace(/\/+$/, '')
  const url = new URL(request.url)
  const proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || url.protocol.replace(/:$/, '')
  const host = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || request.headers.get('host') || url.host
  return `${proto}://${host}`.replace(/\/+$/, '')
}

/** The page's own absolute URL (origin + path + query). */
export function requestPageUrl(request: Request): string {
  const url = new URL(request.url)
  return `${requestOrigin(request)}${url.pathname}${url.search}`
}

export type ShareHeadOptions = {
  /** The page's own absolute URL. */
  url: string
  /** The preview image's absolute URL. */
  image: string
  title?: string
  description?: string
}

/** Social/link-preview tags for the game's HTML head. Every value is escaped. */
export function shareHeadTags({ url, image, title = BRAND, description = SITE_DESCRIPTION }: ShareHeadOptions): string {
  const tags: Array<[string, string, string]> = [
    ['name', 'description', description],
    ['property', 'og:type', 'website'],
    ['property', 'og:site_name', BRAND],
    ['property', 'og:title', title],
    ['property', 'og:description', description],
    ['property', 'og:url', url],
    ['property', 'og:image', image],
    ['property', 'og:image:width', String(SHARE_IMAGE_WIDTH)],
    ['property', 'og:image:height', String(SHARE_IMAGE_HEIGHT)],
    ['property', 'og:image:alt', SHARE_IMAGE_ALT],
    ['name', 'twitter:card', 'summary_large_image'],
    ['name', 'twitter:title', title],
    ['name', 'twitter:description', description],
    ['name', 'twitter:image', image],
  ]
  return [
    `<title>${escapeHtml(title)}</title>`,
    ...tags.map(([key, name, content]) => `<meta ${key}="${name}" content="${escapeHtml(content)}">`),
  ].join('\n\t')
}

// Anything in the engine template that would otherwise duplicate or contradict the injected tags.
const REPLACED = [
  /<title\b[^>]*>[\s\S]*?<\/title>/gi,
  /<meta\b[^>]*(?:property|name)\s*=\s*["'](?:description|og:[^"']+|twitter:[^"']+)["'][^>]*>/gi,
]

/**
 * Put the share tags (and the bundle's <base>) in the served page's <head>. The engine template's own
 * <title> is removed first, so the page has exactly one. Runs server-side: crawlers do not run JS.
 */
export function injectShareHead(html: string, options: ShareHeadOptions & { baseHref?: string }): string {
  const tags = [
    options.baseHref ? `<base href="${escapeHtml(options.baseHref)}">` : '',
    shareHeadTags(options),
  ].filter(Boolean).join('\n\t')
  const cleaned = REPLACED.reduce((page, re) => page.replace(re, ''), html)
  const head = /<head\b[^>]*>/i.exec(cleaned)
  if (!head) return `${tags}\n${cleaned}`
  const at = head.index + head[0].length
  return `${cleaned.slice(0, at)}\n\t${tags}${cleaned.slice(at)}`
}

/** Whether If-None-Match names this page. A CDN that compressed it marks our tag weak (W/), which is still a match here. */
function sameTag(header: string | null, tag: string): boolean {
  if (!header) return false
  return header.split(',').some((value) => value.trim() === '*' || value.trim().replace(/^W\//, '') === tag)
}

// The links a game shares (visitor-defold lua/share.lua): their previews name the game.
const GAME_LINKS: Record<string, { title: string; description: string }> = {
  '/museum?odyssey': {
    title: `Play The Odyssey Dash at ${BRAND}`,
    description: 'Sail as far as you can, catch the treasure and dodge the rocks.',
  },
  '/museum/pond?fishing': {
    title: `Go fishing at ${BRAND}`,
    description: 'Cast a line in the moonlit pond and see what bites.',
  },
}

export function gameLink(request: Request): { title: string; description: string } | undefined {
  const url = new URL(request.url)
  const key = `${url.pathname.replace(/\/+$/, '')}?${url.searchParams.get('play')}`
  return Object.hasOwn(GAME_LINKS, key) ? GAME_LINKS[key] : undefined
}

/** The game's page for a visitor address. Its <base> keeps assets and the API under /__defold at any depth. */
export async function defoldPage(request: Request): Promise<Response> {
  try {
    const html = await readFile(join(ROOT, 'index.html'), 'utf8')
    const origin = requestOrigin(request)
    const page = injectShareHead(html, {
      baseHref: '/__defold/',
      url: requestPageUrl(request),
      image: `${origin}${SHARE_IMAGE_PATH}`,
      ...gameLink(request),
    })
    // Of the finished page: its address and share tags are in it, so each address has its own.
    const etag = `"${createHash('sha256').update(page).digest('base64url').slice(0, 27)}"`
    const headers = { etag, 'cache-control': 'no-cache' }
    if (sameTag(request.headers.get('if-none-match'), etag)) return new Response(null, { status: 304, headers })
    return new Response(page, { headers: { ...headers, 'content-type': TYPES['.html'] } })
  } catch {
    return new Response('The museum is not available right now.', { status: 503 })
  }
}

export async function defoldFile(request: Request, segments: string[] = []): Promise<Response> {
  // Next drops the trailing slash of /__defold/, so the bare page needs the <base> too.
  if (!segments.length) return defoldPage(request)
  const file = resolve(ROOT, segments.join('/'))
  if (!file.startsWith(ROOT + sep)) return new Response(null, { status: 404 })
  try {
    return new Response(new Uint8Array(await readFile(file)), {
      headers: { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' },
    })
  } catch {
    return new Response(null, { status: 404 })
  }
}

import { readFile } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'

// Relative to apps/web, where next runs.
const ROOT = resolve(process.env.DEFOLD_BUNDLE_DIR || '../visitor-defold/dist/html5/TinyMuseums')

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

/** The game's page for a visitor address. Its <base> keeps assets and the API under /__defold at any depth. */
export async function defoldPage(): Promise<Response> {
  try {
    const html = await readFile(join(ROOT, 'index.html'), 'utf8')
    return new Response(html.replace('<head>', '<head>\n\t<base href="/__defold/">'), {
      headers: { 'content-type': TYPES['.html'], 'cache-control': 'no-cache' },
    })
  } catch {
    return new Response('The museum is not available right now.', { status: 503 })
  }
}

export async function defoldFile(segments: string[] = []): Promise<Response> {
  // Next drops the trailing slash of /__defold/, so the bare page needs the <base> too.
  if (!segments.length) return defoldPage()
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

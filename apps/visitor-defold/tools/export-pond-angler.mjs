// Bakes the web rig's standing fishing pose for each character kind into a flat transparent PNG
// (assets/pond/angler-<kind>.png), for the fishing view's angler. The GUI cannot draw a live rig, so the
// web's own rig code (apps/web/src/features/hall/scene/rig.ts) is rendered once here at rest: the same
// frame, chest bow, floor shadow and paw the web's Angler.tsx uses. It needs no dev server or services.
// Run from anywhere: node apps/visitor-defold/tools/export-pond-angler.mjs
import { build } from 'esbuild'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(app, '../..')
const web = join(repo, 'apps/web')
const out = join(app, 'assets/pond')
const tmp = join(app, 'out/tmp/angler')
mkdirSync(tmp, { recursive: true })
mkdirSync(out, { recursive: true })

// One page that exposes the rig: kind + height -> PNG data URL, drawn at rest exactly as Angler.tsx does.
const entry = join(tmp, 'entry.ts')
writeFileSync(entry, `
import { loadRig } from '@/features/hall/scene/rig'
import { createRigState } from '@/features/hall/scene/rig-motion'
window.__bake = async (kind, px) => {
  const canvas = document.createElement('canvas')
  document.body.append(canvas)
  const rig = await loadRig(canvas, kind)
  // The visitor's own body, undressed as the pond hat is drawn as a separate GUI sprite.
  rig.setCostume(null, null, null)
  const state = createRigState('right')
  rig.render(state, 0.016, px, 2)
  const url = canvas.toDataURL('image/png')
  canvas.remove()
  return url
}
`)
await build({ entryPoints: [entry], bundle: true, format: 'esm', outfile: join(tmp, 'bundle.js'),
  alias: { '@': join(web, 'src') }, define: { 'process.env.NEXT_PUBLIC_STATIC_BASE_URL': '""' }, logLevel: 'warning' })

const types = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.png': 'image/png',
  '.webp': 'image/webp', '.json': 'application/json', '.bin': 'application/octet-stream' }
const server = createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  try {
    if (p === '/') {
      res.writeHead(200, { 'content-type': 'text/html' })
      return res.end('<!doctype html><body><script type="module" src="/bundle.js"></script></body>')
    }
    const file = p === '/bundle.js' ? join(tmp, 'bundle.js') : join(web, 'public', p)
    res.writeHead(200, { 'content-type': types[extname(p)] ?? 'application/octet-stream' })
    res.end(await readFile(file))
  } catch { res.writeHead(404); res.end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] })
try {
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.log('page error', e.message))
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForTimeout(500)
  for (const kind of ['bunny', 'cat', 'otter', 'bruce', 'cheese']) {
    const data = await page.evaluate((thisKind) => window.__bake(thisKind, 600), kind)
    if (!data) throw new Error(`no image for ${kind}`)
    const raw = Buffer.from(data.split(',')[1], 'base64')
    // Half the baked 823x1200 is plenty for the ~260 px the angler is drawn at.
    await sharp(raw).resize({ height: 600 }).png().toFile(join(out, `angler-${kind}.png`))
    console.log(`angler-${kind}.png`)
  }
} finally {
  await browser.close()
  server.close()
}
